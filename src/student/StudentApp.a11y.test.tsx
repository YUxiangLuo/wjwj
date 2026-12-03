import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { installDomGlobals } from "@/test-utils/dom";
import { StudentApp } from "./StudentApp";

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
