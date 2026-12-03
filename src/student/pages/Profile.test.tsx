import { afterEach, beforeEach, expect, test } from "bun:test";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { installDomGlobals } from "@/test-utils/dom";
import { StudentProvider } from "../contexts/StudentContext";

const bootstrapDom = installDomGlobals("http://localhost/student/profile");
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { Profile } = await import("./Profile");
bootstrapDom.restore();

const originalFetch = globalThis.fetch;
let dom: ReturnType<typeof installDomGlobals>;
beforeEach(() => {
    dom = installDomGlobals("http://localhost/student/profile");
    globalThis.fetch = (async () => Response.json({ success: true, data: {
        id: 6, studentId: "S2606", name: "测试学生", classId: 1, className: "测试班级",
    } })) as unknown as typeof fetch;
});
afterEach(async () => {
    await act(async () => cleanup());
    globalThis.fetch = originalFetch;
    dom.restore();
});

function showProfile(url: string) {
    const router = createMemoryRouter([{ path: "/student/profile", element: <StudentProvider><Profile /></StudentProvider> }], { initialEntries: [url] });
    const view = render(<StrictMode><RouterProvider router={router} /></StrictMode>);
    return { router, view };
}

test("password success survives the new document, consumes its marker, and is not replayed", async () => {
    const { router, view } = showProfile("/student/profile?keep=value&passwordChanged=1#security");
    await waitFor(() => expect(view.getByRole("status").textContent).toContain("密码已更新"));
    await waitFor(() => expect(router.state.location.search).toBe("?keep=value"));
    expect(router.state.location.hash).toBe("#security");
    expect(String(router.state.historyAction)).toBe("REPLACE");
    expect(view.container.querySelectorAll("input[type=password]")).toHaveLength(3);
    for (const input of view.container.querySelectorAll<HTMLInputElement>("input[type=password]")) expect(input.value).toBe("");
    const cleanUrl = router.state.location.pathname + router.state.location.search + router.state.location.hash;
    await act(async () => view.unmount());
    router.dispose();
    const refreshed = showProfile(cleanUrl);
    await waitFor(() => expect(refreshed.view.getByTestId("student-profile-id").textContent).toBe("S2606"));
    expect(refreshed.view.queryByText("密码已更新")).toBeNull();
    refreshed.router.dispose();
});

test("an unrecognized password marker does not display success", async () => {
    const { view, router } = showProfile("/student/profile?passwordChanged=0");
    await waitFor(() => expect(view.getByTestId("student-profile-id").textContent).toBe("S2606"));
    expect(view.queryByText("密码已更新")).toBeNull();
    router.dispose();
});

test("UX-24: blank password form shows neutral pending state, supports visibility toggle & Caps Lock hint, and removes duplicate back nav", async () => {
    const { view, router } = showProfile("/student/profile");
    await waitFor(() => expect(view.getByTestId("student-profile-id").textContent).toBe("S2606"));

    // Page heading aligned and duplicate "返回首页" back button removed
    expect(view.getByRole("heading", { level: 1 }).textContent).toBe("个人信息");
    expect(view.queryByRole("button", { name: /返回首页/ })).toBeNull();

    // Blank password form must NOT show red "弱" or green "✓ 不包含学号"
    const strengthEl = view.getByTestId("student-profile-password-strength");
    expect(strengthEl.textContent).toBe("待输入");
    expect(strengthEl.className).toContain("text-muted-foreground");
    expect(strengthEl.className).not.toContain("text-destructive");

    const noIdRule = view.getByTestId("student-profile-rule-no-student-id");
    expect(noIdRule.textContent).toBe("· 不包含学号");
    expect(noIdRule.className).toContain("text-muted-foreground");
    expect(noIdRule.className).not.toContain("text-success");

    // Typing password containing studentId shows destructive feedback
    const newInput = view.getByTestId("student-profile-password-new") as HTMLInputElement;
    fireEvent.change(newInput, { target: { value: "S2606!a" } });
    expect(noIdRule.textContent).toBe("✗ 不包含学号");
    expect(noIdRule.className).toContain("text-destructive");

    // Typing strong password without studentId updates to green ✓ & 强
    fireEvent.change(newInput, { target: { value: "ValidPass!99" } });
    expect(noIdRule.textContent).toBe("✓ 不包含学号");
    expect(noIdRule.className).toContain("text-success");
    expect(strengthEl.textContent).toBe("强");
    expect(strengthEl.className).toContain("text-success");

    // Show/hide password toggle switches all 3 inputs between password & text
    const toggleBtn = view.getByTestId("student-profile-password-toggle");
    expect(toggleBtn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute("aria-pressed")).toBe("true");
    expect(toggleBtn.textContent).toContain("隐藏密码");
    expect(view.container.querySelectorAll("input[type=text]")).toHaveLength(3);
    fireEvent.click(toggleBtn);
    expect(view.container.querySelectorAll("input[type=password]")).toHaveLength(3);

    // Caps Lock detection shows status warning and hides on blur
    expect(view.queryByTestId("student-profile-capslock-warning")).toBeNull();
    const capsEvent = new window.KeyboardEvent("keydown", { key: "A", bubbles: true });
    Object.defineProperty(capsEvent, "getModifierState", {
        value: (modifier: string) => modifier === "CapsLock",
    });
    fireEvent(newInput, capsEvent);
    expect(view.getByTestId("student-profile-capslock-warning").textContent).toContain("Caps Lock");
    fireEvent.blur(newInput);
    expect(view.queryByTestId("student-profile-capslock-warning")).toBeNull();

    // Phase P2: MD3 card hierarchy — filled read-only identity pane vs elevated password-change card
    expect(view.getByTestId("student-profile-info-card").getAttribute("data-variant")).toBe("filled");
    expect(view.getByTestId("student-profile-password-card").getAttribute("data-variant")).toBe("elevated");

    router.dispose();
});
