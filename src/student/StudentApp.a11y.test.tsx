import { afterEach, expect, mock, test } from "bun:test";
import { MemoryRouter } from "react-router-dom";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrap = installDomGlobals();
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { StudentApp } = await import("./StudentApp");
bootstrap.restore();

const originalFetch = globalThis.fetch;
let dom: ReturnType<typeof installDomGlobals> | null = null;

afterEach(async () => {
    await act(async () => cleanup());
    await Bun.sleep(0);
    globalThis.fetch = originalFetch;
    dom?.restore();
    dom = null;
});

test("StudentApp PasswordChangeDialog restores focus to the account menu trigger on Escape and Cancel instead of document.body", async () => {
    dom = installDomGlobals("http://localhost/student");
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/student/me")) {
            return Response.json({
                success: true,
                data: {
                    id: 101,
                    studentId: "S2601",
                    name: "李安然",
                    classId: 1,
                    className: "2026级商务统计1班",
                },
            });
        }
        return Response.json({ success: true, data: [] });
    }) as unknown as typeof fetch;

    const view = render(
        <MemoryRouter initialEntries={["/"]}>
            <StudentApp />
        </MemoryRouter>,
    );

    const accountTrigger = await view.findByRole("button", { name: "打开账户菜单" });

    // Close via Escape
    accountTrigger.focus();
    fireEvent.click(accountTrigger);
    const openPasswordItem1 = await view.findByRole("button", { name: "修改密码" });
    openPasswordItem1.focus();
    fireEvent.click(openPasswordItem1);

    const dialog1 = await view.findByRole("dialog");
    expect(dialog1.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === accountTrigger).toBe(true));

    // Close via Cancel
    fireEvent.click(accountTrigger);
    const openPasswordItem2 = await view.findByRole("button", { name: "修改密码" });
    openPasswordItem2.focus();
    fireEvent.click(openPasswordItem2);

    const dialog2 = await view.findByRole("dialog");
    expect(dialog2.contains(document.activeElement)).toBe(true);
    fireEvent.click(view.getByRole("button", { name: "取消" }));

    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === accountTrigger).toBe(true));
});

test("StudentApp aligns 个人信息 nav label, evaluates studentId password rule live, resets on close, and guards logout against double-click", async () => {
    dom = installDomGlobals("http://localhost/student");
    let logoutCalls = 0;
    const pendingLogout = Promise.withResolvers<Response>();
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/student/me")) {
            return Response.json({
                success: true,
                data: {
                    id: 101,
                    studentId: "S2601",
                    name: "李安然",
                    classId: 1,
                    className: "2026级商务统计1班",
                },
            });
        }
        if (url.endsWith("/api/student/logout")) {
            logoutCalls += 1;
            return pendingLogout.promise;
        }
        return Response.json({ success: true, data: [] });
    }) as unknown as typeof fetch;

    const view = render(
        <MemoryRouter initialEntries={["/"]}>
            <StudentApp />
        </MemoryRouter>,
    );

    const accountTrigger = await view.findByRole("button", { name: "打开账户菜单" });
    expect(view.getByRole("link", { name: "个人信息" }).getAttribute("href")).toBe("/profile");
    expect(view.queryByRole("link", { name: "账号资料" })).toBeNull();

    // Password policy parity: live forbidden studentId rule + reset on close
    fireEvent.click(accountTrigger);
    fireEvent.click(await view.findByRole("button", { name: "修改密码" }));
    const dialog = await view.findByRole("dialog");
    expect(dialog.textContent).toContain("至少8个字符");
    expect(dialog.textContent).toContain("不包含学号");

    fireEvent.change(view.getByLabelText("新密码"), { target: { value: "S2601!abc" } });
    expect(dialog.textContent).toContain("✗ 不包含学号");
    expect(dialog.textContent).not.toContain("✓ 不包含学号");

    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());

    fireEvent.click(accountTrigger);
    fireEvent.click(await view.findByRole("button", { name: "修改密码" }));
    await view.findByRole("dialog");
    expect((view.getByLabelText("新密码") as HTMLInputElement).value).toBe("");
    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());

    // Logout double-click guard
    fireEvent.click(accountTrigger);
    fireEvent.click(await view.findByRole("button", { name: "退出登录" }));
    await view.findByRole("alertdialog");
    const confirmLogout = view.getByRole("button", { name: "退出" }) as HTMLButtonElement;
    fireEvent.click(confirmLogout);
    fireEvent.click(confirmLogout);
    expect(logoutCalls).toBe(1);
    await waitFor(() => expect(confirmLogout.disabled).toBe(true));

    await act(async () => {
        pendingLogout.resolve(Response.json({ success: false, error: { message: "网络中断" } }));
    });
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
});
