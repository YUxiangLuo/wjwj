import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { TeacherUser } from "./api-client";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrapDom = installDomGlobals();
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { MemoryRouter } = await import("react-router-dom");

const retry = mock(() => {});
const logoutMock = mock(async () => ({ success: true }));
let authState: { user: TeacherUser | null; checking: boolean; error: string | null } = {
    user: null,
    checking: false,
    error: null,
};

mock.module("@/hooks/useWorkspaceAuth", () => ({
    useWorkspaceAuth: () => ({ ...authState, retry }),
}));
mock.module("./api-client", () => ({
    authApi: {
        me: async () => ({ success: false }),
        logout: () => logoutMock(),
        changePassword: async () => ({ success: true }),
    },
}));
mock.module("./pages/Login", () => ({ Login: () => <div>教师登录页</div> }));
mock.module("./pages/Dashboard", () => ({ Dashboard: () => <div>教学概览页</div> }));

const { TeacherApp } = await import("./TeacherApp");
bootstrapDom.restore();

const teacher: TeacherUser = { id: 9, type: "teacher", name: "张岚", employeeId: "T001" };

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/teacher").restore;
    authState = { user: null, checking: false, error: null };
    retry.mockClear();
    logoutMock.mockReset();
    logoutMock.mockImplementation(async () => ({ success: true }));
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

function renderAt(path: string) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <TeacherApp />
        </MemoryRouter>,
    );
}

test("shows the verification placeholder while the session is being checked", () => {
    authState = { user: null, checking: true, error: null };
    const view = renderAt("/");

    expect(view.getByText("正在验证教师登录状态")).toBeTruthy();
});

test("a failed session check offers a retry instead of the login form", async () => {
    authState = { user: null, checking: false, error: "会话校验失败" };
    const view = renderAt("/");

    expect(view.getByRole("alert").textContent).toContain("会话校验失败");
    fireEvent.click(view.getByRole("button", { name: "重试加载" }));
    expect(retry).toHaveBeenCalledTimes(1);
});

test("an unauthenticated teacher is redirected to the login page", async () => {
    const view = renderAt("/topic");

    await waitFor(() => expect(view.getByText("教师登录页")).toBeTruthy());
});

test("an authenticated teacher visiting /login is redirected into the workspace", async () => {
    authState = { user: teacher, checking: false, error: null };
    const view = renderAt("/login");

    await waitFor(() => expect(view.getByText("教师工作台")).toBeTruthy());
});

test("the workspace renders the shell, the teacher identity and the landing page", async () => {
    authState = { user: teacher, checking: false, error: null };
    const view = renderAt("/");

    expect(view.getByText("教师工作台")).toBeTruthy();
    expect(view.getByText("张岚")).toBeTruthy();
    expect(view.getByText("T001")).toBeTruthy();
    await waitFor(() => expect(view.getByText("教学概览页")).toBeTruthy());
});

test("PasswordChangeDialog restores focus to the header password button on Escape and Cancel", async () => {
    authState = { user: teacher, checking: false, error: null };
    const view = renderAt("/");
    await waitFor(() => expect(view.getByText("教学概览页")).toBeTruthy());

    const passwordTrigger = view.getByRole("button", { name: "修改密码" });

    // Open without prior element focus (simulates click while activeElement is document.body) -> Escape restores trigger
    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.click(passwordTrigger);
    const dialog1 = await view.findByRole("dialog");
    expect(dialog1.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === passwordTrigger).toBe(true));

    // Close via Cancel restores trigger
    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.click(passwordTrigger);
    await view.findByRole("dialog");
    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === passwordTrigger).toBe(true));
});

test("PasswordChangeDialog evaluates teacher employeeId forbidden rule live and resets fields on close", async () => {
    authState = { user: teacher, checking: false, error: null };
    const view = renderAt("/");
    await waitFor(() => expect(view.getByText("教学概览页")).toBeTruthy());

    const passwordTrigger = view.getByRole("button", { name: "修改密码" });
    expect(passwordTrigger.textContent).toContain("修改密码");
    fireEvent.click(passwordTrigger);

    const dialog = await view.findByRole("dialog");
    expect(dialog.textContent).toContain("至少8个字符");
    expect(dialog.textContent).toContain("不包含工号");

    fireEvent.change(view.getByLabelText("新密码"), { target: { value: "T001!abcd" } });
    expect(dialog.textContent).toContain("✗ 不包含工号");
    expect(dialog.textContent).not.toContain("✓ 不包含工号");

    fireEvent.change(view.getByLabelText("新密码"), { target: { value: "SafePass!9" } });
    expect(dialog.textContent).toContain("✓ 不包含工号");

    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());

    fireEvent.click(passwordTrigger);
    await view.findByRole("dialog");
    expect((view.getByLabelText("新密码") as HTMLInputElement).value).toBe("");
});

test("TeacherApp confirms logout via AlertDialog, restores focus on Cancel/Escape, and prevents duplicate logout calls", async () => {
    authState = { user: teacher, checking: false, error: null };
    const pendingLogout = Promise.withResolvers<{ success: boolean }>();
    logoutMock.mockImplementation(() => pendingLogout.promise);

    const view = renderAt("/");
    await waitFor(() => expect(view.getByText("教学概览页")).toBeTruthy());

    const banner = view.getByRole("banner");
    const main = view.getByRole("main");
    expect(main.contains(banner)).toBe(false);

    const logoutTrigger = view.getByRole("button", { name: "退出登录" });
    expect(logoutTrigger.textContent).toContain("退出登录");

    // Cancel restores focus to trigger without calling logout
    logoutTrigger.focus();
    fireEvent.click(logoutTrigger);
    const alertDialog1 = await view.findByRole("alertdialog");
    expect(alertDialog1.textContent).toContain("确认退出登录");
    expect(logoutMock).toHaveBeenCalledTimes(0);

    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === logoutTrigger).toBe(true));

    // Escape restores focus to trigger without calling logout
    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.click(logoutTrigger);
    await view.findByRole("alertdialog");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === logoutTrigger).toBe(true));

    // Confirm triggers logout once and ignores double clicks while pending
    fireEvent.click(logoutTrigger);
    await view.findByRole("alertdialog");
    const confirmBtn = view.getByRole("button", { name: "退出" }) as HTMLButtonElement;
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(logoutMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(confirmBtn.disabled).toBe(true));

    await act(async () => {
        pendingLogout.resolve({ success: true });
    });
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
});
