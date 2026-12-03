import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";
import { toast } from "sonner";

const bootstrapDom = installDomGlobals();
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
bootstrapDom.restore();

mock.module("@/components/RichTextEditor", () => ({
    RichTextEditor: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) => (
        <textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} />
    ),
}));

const originalFetch = globalThis.fetch;
let dom: ReturnType<typeof installDomGlobals>;

test("title-only stale edit omits the body and preserves fields after a failed save", async () => {
    dom = installDomGlobals();
    let payload: unknown;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") {
            payload = JSON.parse(String(init.body));
            return Response.json({ success: false, error: { message: "保存失败" } });
        }
        return Response.json({ success: true, data: [{ id: 7, title: "旧标题", content: "旧正文", targetScope: "all", status: 0 }] });
    }) as unknown as typeof fetch;
    const { AnnouncementManagement } = await import("./AnnouncementManagement");
    const view = render(<AnnouncementManagement />);
    fireEvent.click(await view.findByRole("button", { name: "编辑" }));
    fireEvent.change(view.getByLabelText("标题"), { target: { value: "新标题" } });
    fireEvent.click(view.getByRole("button", { name: "保存草稿" }));
    await waitFor(() => expect(payload).toEqual({ title: "新标题", status: 0 }));
    expect((view.getByLabelText("内容") as HTMLTextAreaElement).value).toBe("旧正文");
    expect((view.getByLabelText("标题") as HTMLInputElement).value).toBe("新标题");
});

test.each(["<p>   </p>", "<p><br></p>", "<p>&nbsp;</p>"])("blank rich body %s cannot be saved", async content => {
    dom = installDomGlobals();
    globalThis.fetch = (async () => Response.json({ success: true, data: [] })) as unknown as typeof fetch;
    const { AnnouncementManagement } = await import("./AnnouncementManagement");
    const view = render(<AnnouncementManagement />);
    await waitFor(() => expect(view.getByText("暂无公告")).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "新建公告" }));
    fireEvent.change(view.getByLabelText("标题"), { target: { value: "标题" } });
    fireEvent.change(view.getByLabelText("内容"), { target: { value: content } });
    expect((view.getByRole("button", { name: "保存草稿" }) as HTMLButtonElement).disabled).toBe(true);
    expect((view.getByRole("button", { name: "发布" }) as HTMLButtonElement).disabled).toBe(true);
});

test.each([0, 1])("list status %s reports failure, prevents duplicates and permits retry", async status => {
    dom = installDomGlobals();
    const errors = spyOn(toast, "error");
    let writes = 0;
    let resolveWrite!: (response: Response) => void;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") {
            writes++;
            return await new Promise<Response>(resolve => { resolveWrite = resolve; });
        }
        return Response.json({ success: true, data: [{ id: 7, title: "公告", content: "正文", targetScope: "all", status }] });
    }) as unknown as typeof fetch;
    try {
        const { AnnouncementManagement } = await import("./AnnouncementManagement");
        const view = render(<AnnouncementManagement />);
        const button = await view.findByRole("button", { name: status ? "撤下" : "发布" }) as HTMLButtonElement;
        fireEvent.click(button);
        fireEvent.click(button);
        expect(writes).toBe(1);
        expect(button.disabled).toBe(true);
        await act(async () => resolveWrite(Response.json({ success: false, error: { message: "状态修改失败" } })));
        expect(errors).toHaveBeenCalledWith("状态修改失败");
        expect(button.disabled).toBe(false);
        fireEvent.click(button);
        expect(writes).toBe(2);
        await act(async () => resolveWrite(Response.json({ success: true, data: { success: true } })));
        await waitFor(() => expect(button.disabled).toBe(false));
    } finally {
        errors.mockRestore();
    }
});

afterEach(async () => {
    await act(async () => cleanup());
    await new Promise(resolve => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    dom?.restore();
});

test("announcement publishing starts once and keeps the editor locked until completion", async () => {
    dom = installDomGlobals();
    let writes = 0;
    let resolveWrite!: (response: Response) => void;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
            writes += 1;
            return await new Promise<Response>(resolve => { resolveWrite = resolve; });
        }
        return Response.json({ success: true, data: [] });
    }) as unknown as typeof fetch;

    const { AnnouncementManagement } = await import("./AnnouncementManagement");
    const view = render(<AnnouncementManagement />);
    await waitFor(() => expect(view.getByRole("button", { name: "新建公告" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "新建公告" }));
    await act(async () => {
        fireEvent.change(view.getByLabelText("标题"), { target: { value: "测试公告" } });
        fireEvent.change(view.getByLabelText("内容"), { target: { value: "公告正文" } });
    });

    const publish = view.getByRole("button", { name: "发布" }) as HTMLButtonElement;
    await waitFor(() => expect(publish.disabled).toBe(false));
    fireEvent.click(publish);
    await waitFor(() => expect(publish.disabled).toBe(true));
    fireEvent.click(publish);
    expect(writes).toBe(1);
    expect((view.getByRole("button", { name: "取消" }) as HTMLButtonElement).disabled).toBe(true);
    expect(view.getByRole("dialog")).toBeTruthy();

    await act(async () => resolveWrite(Response.json({ success: true, data: { id: 12 } })));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
});

test("announcement deletion identifies the exact object before the destructive request", async () => {
    dom = installDomGlobals();
    let deletes = 0;
    const announcement = {
        id: 7,
        title: "课堂安排变更",
        content: "正文",
        targetScope: "teacher",
        status: 1,
        createdAt: "2026-09-22T00:00:00.000Z",
        updatedAt: "2026-09-22T00:00:00.000Z",
    };
    let rows = [announcement];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "DELETE") {
            deletes += 1;
            rows = [];
            return Response.json({ success: true, data: { success: true } });
        }
        return Response.json({ success: true, data: rows });
    }) as unknown as typeof fetch;

    const { AnnouncementManagement } = await import("./AnnouncementManagement");
    const view = render(<AnnouncementManagement />);
    const deleteButton = await view.findByRole("button", { name: "删除公告：课堂安排变更" });
    expect(deleteButton.textContent).toContain("删除");
    const teacherScopeBadges = Array.from(view.getByTestId("announcement-item-7").querySelectorAll<HTMLElement>('[data-slot="badge"]'));
    expect(teacherScopeBadges.map((badge) => [badge.textContent?.trim(), badge.getAttribute("data-intent")])).toEqual([
        ["已发布", "success"],
        ["仅教师", "tertiary"],
    ]);
    deleteButton.focus();
    fireEvent.click(deleteButton);

    expect(view.getByRole("alertdialog").textContent).toContain("课堂安排变更");
    expect(view.getByRole("alertdialog").textContent).toContain("已发布");
    expect(view.getByRole("alertdialog").textContent).toContain("不可恢复");
    expect(deletes).toBe(0);

    fireEvent.click(view.getByRole("button", { name: "永久删除" }));
    await waitFor(() => expect(deletes).toBe(1));
    await waitFor(() => expect(view.queryByRole("alertdialog") === null).toBe(true));
    const createAnnouncementBtn = view.getByRole("button", { name: "新建公告" });
    await waitFor(() => expect(document.activeElement === createAnnouncementBtn).toBe(true));
});

test.each(["取消", "关闭", "Escape"])("announcement %s opens MD3 AlertDialog instead of window.confirm to protect unsaved fields", async (action) => {
    dom = installDomGlobals();
    globalThis.fetch = (async () => Response.json({ success: true, data: [] })) as unknown as typeof fetch;
    const { AnnouncementManagement } = await import("./AnnouncementManagement");
    const view = render(<AnnouncementManagement />);
    const createBtn = view.getByRole("button", { name: "新建公告" });
    createBtn.focus();
    fireEvent.click(createBtn);
    fireEvent.change(view.getByLabelText("标题"), { target: { value: "未保存标题" } });
    fireEvent.change(view.getByLabelText("内容"), { target: { value: "未保存正文" } });
    const nativeConfirm = mock(() => true);
    window.confirm = nativeConfirm;
    const dismiss = () => action === "Escape"
        ? fireEvent.keyDown(view.getByRole("dialog"), { key: "Escape", code: "Escape" })
        : fireEvent.click(view.getByRole("button", { name: action }));
    dismiss();
    expect(nativeConfirm).not.toHaveBeenCalled();
    const alertDialog = await view.findByRole("alertdialog");
    expect(alertDialog.textContent).toContain("放弃未保存的修改");

    // Cancel discard keeps editor open and preserves unsaved fields
    fireEvent.click(view.getByRole("button", { name: "继续编辑" }));
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
    expect((view.getByLabelText("标题") as HTMLInputElement).value).toBe("未保存标题");
    expect((view.getByLabelText("内容") as HTMLTextAreaElement).value).toBe("未保存正文");

    // Confirm discard closes both dialogs and resets form on reopen
    dismiss();
    await view.findByRole("alertdialog");
    fireEvent.click(view.getByRole("button", { name: "放弃修改" }));
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === createBtn).toBe(true));

    fireEvent.click(createBtn);
    expect((view.getByLabelText("标题") as HTMLInputElement).value).toBe("");
});

test("unchanged announcement closes silently, editing body uses AlertDialog, and clicking content label focuses editor", async () => {
    dom = installDomGlobals();
    globalThis.fetch = (async () => Response.json({ success: true, data: [{ id: 7, title: "原公告", content: "原正文", targetScope: "all", status: 0 }] })) as unknown as typeof fetch;
    const { AnnouncementManagement } = await import("./AnnouncementManagement");
    const view = render(<AnnouncementManagement />);
    fireEvent.click(await view.findByRole("button", { name: "编辑" }));
    const nativeConfirm = mock(() => false);
    window.confirm = nativeConfirm;
    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(view.queryByRole("alertdialog")).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "编辑" }));
    const contentLabel = view.getByText("内容");
    fireEvent.click(contentLabel);
    expect(document.activeElement === document.getElementById("announcement-content")).toBe(true);

    fireEvent.change(view.getByLabelText("内容"), { target: { value: "改后的正文" } });
    fireEvent.click(view.getByRole("button", { name: "关闭" }));
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(await view.findByRole("alertdialog")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "继续编辑" }));
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
    expect((view.getByLabelText("内容") as HTMLTextAreaElement).value).toBe("改后的正文");
});

test("announcement list and editor dialog enforce MD3 single primary Filled CTA hierarchy", async () => {
    dom = installDomGlobals();
    globalThis.fetch = (async () => Response.json({
        success: true,
        data: [
            { id: 1, title: "草稿公告", content: "<p>草稿正文</p>", targetScope: "all", status: 0, createdAt: "2026-09-20T00:00:00.000Z" },
            { id: 2, title: "已发布公告", content: "<p>正式正文</p>", targetScope: "student", status: 1, createdAt: "2026-09-21T00:00:00.000Z" },
        ],
    })) as unknown as typeof fetch;

    const { AnnouncementManagement } = await import("./AnnouncementManagement");
    const view = render(<AnnouncementManagement />);
    await view.findByText("草稿公告");

    const summaryCard = view.getByLabelText("公告概览").closest('[data-slot="card"]');
    const listCard = view.getByRole("heading", { level: 2, name: "公告列表" }).closest('[data-slot="card"]');
    expect(summaryCard?.getAttribute("data-variant")).toBe("filled");
    expect(listCard?.getAttribute("data-variant")).toBe("elevated");
    expect(summaryCard).not.toBe(listCard);

    const draftArticle = view.getByTestId("announcement-item-1");
    expect(draftArticle.getAttribute("data-status")).toBe("draft");
    expect(draftArticle.className).toContain("bg-surface-container-low");
    const draftBadges = Array.from(draftArticle.querySelectorAll<HTMLElement>('[data-slot="badge"]'));
    expect(draftBadges.map((badge) => [badge.textContent?.trim(), badge.getAttribute("data-intent")])).toEqual([
        ["草稿", "warning"],
        ["全部用户", "primary"],
    ]);
    expect(draftBadges[0]?.querySelector('[data-slot="status-badge-dot"]')).not.toBeNull();

    const publishedArticle = view.getByTestId("announcement-item-2");
    expect(publishedArticle.getAttribute("data-status")).toBe("published");
    const publishedBadges = Array.from(publishedArticle.querySelectorAll<HTMLElement>('[data-slot="badge"]'));
    expect(publishedBadges.map((badge) => [badge.textContent?.trim(), badge.getAttribute("data-intent")])).toEqual([
        ["已发布", "success"],
        ["仅学生", "info"],
    ]);
    expect(publishedBadges[0]?.querySelector('[data-slot="status-badge-dot"]')).not.toBeNull();

    const pageDefaultBtns = view.container.querySelectorAll('[data-slot="button"][data-variant="default"]');
    expect(pageDefaultBtns).toHaveLength(1);
    expect(pageDefaultBtns[0]).toBe(view.getByRole("button", { name: "新建公告" }));
    expect(view.getByRole("button", { name: "发布" }).getAttribute("data-variant")).toBe("secondary");
    expect(view.getByRole("button", { name: "撤下" }).getAttribute("data-variant")).toBe("ghost");

    fireEvent.click(view.getByRole("button", { name: "新建公告" }));
    const dialog = await view.findByRole("dialog");
    const dialogDefaultBtns = dialog.querySelectorAll('[data-slot="button"][data-variant="default"]');
    expect(dialogDefaultBtns).toHaveLength(1);
    expect(dialogDefaultBtns[0]?.textContent).toBe("发布");
    expect(view.getByRole("button", { name: "保存草稿" }).getAttribute("data-variant")).toBe("secondary");
    expect(view.getByRole("button", { name: "取消" }).getAttribute("data-variant")).toBe("outline");
});
