import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { Task, Topic, DeletionImpact } from "../api-client";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrapDom = installDomGlobals();
const { act, cleanup, fireEvent, render, waitFor, within } = await import("@testing-library/react");
const { MemoryRouter, Routes, Route } = await import("react-router-dom");

const toastError = mock(() => undefined);
const toastSuccess = mock(() => undefined);
mock.module("sonner", () => ({ toast: { error: toastError, success: toastSuccess } }));

const getTasks = mock(async () => ({ success: true, data: [] as Task[] }));
const getTopics = mock(async () => ({ success: true, data: [] as Topic[] }));
const getClasses = mock(async () => ({ success: true, data: [] }));
const createTask = mock(async (_body: unknown) => ({ success: true }));
const deleteTask = mock(async (_id: number, _options?: { confirm?: boolean; expectedImpact?: DeletionImpact }) => ({ success: true }));
const getTaskDeletionImpact = mock(async (_id: number) => ({
    success: true,
    data: { impact: { experiments: 2, submitted: 1, graded: 1 }, requiresConfirmation: true },
}));
const extendTaskDeadline = mock(async (_id: number, _deadline: string) => ({ success: true }));

const realClient = await import("../api-client");
mock.module("../api-client", () => ({
    ...realClient,
    teacherApi: {
        ...realClient.teacherApi,
        getTasks,
        getTaskProgress: async () => ({ success: true, data: { task: { topicName: "咖啡馆调查", className: "统计一班", deadline: null }, counts: {}, students: [] } }),
        createTask,
        deleteTask,
        getTaskDeletionImpact,
        extendTaskDeadline,
        getTopics,
        getClasses,
    },
}));

const { TaskManagement } = await import("./TaskManagement");
const { TaskProgressDetail, TASK_PROGRESS_STATUS_CONFIG } = await import("./TaskProgressDetail");
bootstrapDom.restore();

const day = 86_400_000;
const openTask: Task = { id: 1, topicId: 1, classId: 1, topic: "咖啡馆调查", className: "统计一班", publishedAt: new Date(Date.now() - day).toISOString(), deadline: new Date(Date.now() + day).toISOString(), total: 9, completed: 3, pending: 2 };
const upcomingTask: Task = { id: 2, topicId: 1, classId: 2, topic: "阅读时长", className: "统计二班", publishedAt: new Date(Date.now() + day).toISOString(), deadline: null, total: 6, completed: 0, pending: 0 };
const expiredTask: Task = { id: 3, topicId: 2, classId: 1, topic: "毕业生就业", className: "统计一班", publishedAt: new Date(Date.now() - 3 * day).toISOString(), deadline: new Date(Date.now() - day).toISOString(), total: 9, completed: 9, pending: 0 };

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/teacher").restore;
    getTasks.mockClear();
    createTask.mockClear();
    deleteTask.mockClear();
    getTaskDeletionImpact.mockClear();
    extendTaskDeadline.mockClear();
    toastError.mockClear();
    toastSuccess.mockClear();
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

function renderPage(path = "/task") {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <TaskManagement />
        </MemoryRouter>,
    );
}

test("assignment links preselect only an available published template and never submit", async () => {
    getTasks.mockResolvedValue({ success: true, data: [] });
    getTopics.mockResolvedValueOnce({ success: true, data: [{ id: 42, name: "刚发布的模板", description: null, status: 1, dataRows: 80, createdAt: "" }] });
    const view = renderPage("/task?topicId=42");
    await waitFor(() => expect(view.getByRole("dialog").textContent).toContain("刚发布的模板"));
    expect(createTask).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
});

test("a draft template in an assignment link is not preselected", async () => {
    getTasks.mockResolvedValue({ success: true, data: [] });
    getTopics.mockResolvedValueOnce({ success: true, data: [{ id: 42, name: "不可分配的草稿", description: null, status: 0, dataRows: 80, createdAt: "" }] });
    const view = renderPage("/task?topicId=42");
    await waitFor(() => expect(view.getByTestId("teacher-task-topic-select").textContent).toBe("请选择实验模板"));
    expect(view.getByRole("dialog").textContent).not.toContain("不可分配的草稿");
    expect(createTask).not.toHaveBeenCalled();
});

for (const failedResource of ["templates", "classes", "tasks"] as const) test(`assignment ${failedResource} failure is retryable without losing the linked template`, async () => {
    getTasks.mockResolvedValue({ success: true, data: [] });
    if (failedResource === "tasks") getTasks
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: false, error: { message: "任务暂不可用" } } as never);
    const published = { id: 42, name: "刚发布的模板", description: null, status: 1, dataRows: 80, createdAt: "" };
    getTopics.mockResolvedValueOnce(failedResource === "templates"
        ? { success: false, error: { message: "模板暂不可用" } } as never
        : { success: true, data: [published] });
    getClasses.mockResolvedValueOnce(failedResource === "classes"
        ? { success: false, error: { message: "班级暂不可用" } } as never
        : { success: true, data: [] });
    const view = renderPage("/task?topicId=42");
    const dialog = within(view.getByRole("dialog"));
    await waitFor(() => expect(dialog.getByRole("alert").textContent).toContain(failedResource === "tasks" ? "已有任务加载失败" : "暂不可用"));
    expect(dialog.queryByText("无班级")).toBeNull();
    await waitFor(() => expect(document.activeElement === dialog.getByRole("button", { name: "重试加载" })).toBe(true));
    expect((dialog.getByTestId("teacher-task-publish-submit") as HTMLButtonElement).disabled).toBe(true);
    expect(createTask).not.toHaveBeenCalled();
    getTopics.mockResolvedValueOnce({ success: true, data: [published] });
    fireEvent.click(dialog.getByRole("button", { name: "重试加载" }));
    await waitFor(() => expect(dialog.getByTestId("teacher-task-topic-select").textContent).toBe("刚发布的模板"));
    await waitFor(() => expect(document.activeElement === dialog.getByTestId("teacher-task-topic-select")).toBe(true));
    expect(dialog.queryByRole("alert")).toBeNull();
});

test("a failed load shows the error and retry refetches", async () => {
    getTasks
        .mockResolvedValueOnce({ success: false, error: { message: "任务列表加载失败" } } as never)
        .mockResolvedValue({ success: true, data: [openTask] });

    const view = renderPage();
    await waitFor(() => expect(view.getByRole("alert").textContent).toContain("任务列表加载失败"));

    fireEvent.click(view.getByRole("button", { name: "重试加载" }));
    await waitFor(() => expect(view.getByTestId("teacher-task-row-1")).toBeTruthy());
});

test("summarises tasks and renders per-row status", async () => {
    getTasks.mockResolvedValue({ success: true, data: [openTask, upcomingTask, expiredTask] });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-row-1")).toBeTruthy());

    const openRow = within(view.getByTestId("teacher-task-row-1"));
    expect(openRow.getByText("3/9")).toBeTruthy();
    expect(openRow.getByRole("link", { name: /进度/ }).getAttribute("href")).toBe("/task/1/progress");
    expect(openRow.getByText("2")).toBeTruthy();
    expect(within(view.getByTestId("teacher-task-row-2")).getByText("尚未开放")).toBeTruthy();
    expect(within(view.getByTestId("teacher-task-row-3")).getByText("已截止")).toBeTruthy();

    const actionHeader = view.getByRole("columnheader", { name: "操作" });
    expect(actionHeader.className).toContain("sticky");
    expect(actionHeader.className).toContain("before:bg-border");
    expect(actionHeader.className).not.toContain("shadow-[");
    const actionCell = view.getByTestId("teacher-task-row-1").querySelectorAll("td")[4]!;
    expect(actionCell.className).toContain("sticky");
    expect(actionCell.className).toContain("before:bg-border");
    expect(actionCell.className).not.toContain("shadow-[");

    expect(view.getAllByRole("columnheader").map((header) => header.textContent?.trim())).toEqual([
        "实验模板 / 班级",
        "截止时间 (UTC+8)",
        "完成进度",
        "待批改",
        "操作",
    ]);
    expect(openRow.getByText("统计一班")).toBeTruthy();
    expect(openRow.getByText(/开放 /)).toBeTruthy();
});

test("search filters tasks and shows an explicit empty state", async () => {
    getTasks.mockResolvedValue({ success: true, data: [openTask, upcomingTask, expiredTask] });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-row-1")).toBeTruthy());

    fireEvent.change(view.getByTestId("teacher-task-search"), { target: { value: "阅读" } });
    expect(view.queryByTestId("teacher-task-row-1")).toBeNull();
    expect(view.getByTestId("teacher-task-row-2")).toBeTruthy();

    fireEvent.change(view.getByTestId("teacher-task-search"), { target: { value: "不存在" } });
    expect(view.getByText("暂无符合条件的数据")).toBeTruthy();
});

test("deleting a task requires irreversible confirmation then reloads", async () => {
    getTasks.mockResolvedValue({ success: true, data: [openTask] });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-delete-open-1")).toBeTruthy());

    fireEvent.click(view.getByTestId("teacher-task-delete-open-1"));
    expect(view.getByText(/此操作不可恢复；再次发布会创建全新的空任务。/)).toBeTruthy();
    // The dialog lists the cascade before the teacher confirms it.
    await waitFor(() => expect(view.getByTestId("teacher-task-delete-impact").textContent).toContain("2 条学生实验"));
    expect(view.getByTestId("teacher-task-delete-impact").textContent).toContain("已批改 1 条");

    fireEvent.click(view.getByTestId("teacher-task-delete-confirm"));
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith(1, { confirm: true, expectedImpact: { experiments: 2, submitted: 1, graded: 1 } }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("任务已删除"));
});

test("deleting a task without hand-in work needs no extra confirmation flag", async () => {
    getTaskDeletionImpact.mockResolvedValueOnce({
        success: true,
        data: { impact: { experiments: 0, submitted: 0, graded: 0 }, requiresConfirmation: false },
    });
    getTasks.mockResolvedValue({ success: true, data: [openTask] });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-delete-open-1")).toBeTruthy());

    fireEvent.click(view.getByTestId("teacher-task-delete-open-1"));
    await waitFor(() => expect(view.getByTestId("teacher-task-delete-impact").textContent).toContain("还没有学生实验记录"));

    fireEvent.click(view.getByTestId("teacher-task-delete-confirm"));
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith(1, { confirm: false, expectedImpact: { experiments: 0, submitted: 0, graded: 0 } }));
});

test("stale deletion refreshes the displayed impact and waits for renewed consent", async () => {
    getTasks.mockResolvedValue({ success: true, data: [openTask] });
    deleteTask.mockResolvedValueOnce({ success: false, error: { code: "DELETION_IMPACT_CHANGED", message: "删除范围已变化" } } as never);
    getTaskDeletionImpact.mockResolvedValueOnce({ success: true, data: { impact: { experiments: 2, submitted: 1, graded: 1 }, requiresConfirmation: true } })
        .mockResolvedValueOnce({ success: true, data: { impact: { experiments: 3, submitted: 2, graded: 1 }, requiresConfirmation: true } });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-delete-open-1")).toBeTruthy());
    fireEvent.click(view.getByTestId("teacher-task-delete-open-1"));
    await waitFor(() => expect(view.getByTestId("teacher-task-delete-impact").textContent).toContain("2 条学生实验"));
    fireEvent.click(view.getByTestId("teacher-task-delete-confirm"));
    await waitFor(() => expect(view.getByTestId("teacher-task-delete-impact").textContent).toContain("3 条学生实验"));
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(view.getByRole("alertdialog")).toBeTruthy();
    fireEvent.click(view.getByTestId("teacher-task-delete-confirm"));
    await waitFor(() => expect(deleteTask).toHaveBeenLastCalledWith(1, { confirm: true, expectedImpact: { experiments: 3, submitted: 2, graded: 1 } }));
    await waitFor(() => expect(view.queryByRole("alertdialog")).toBeNull());
});

test("task class and search filters survive progress navigation and return", async () => {
    getTasks.mockResolvedValue({ success: true, data: [openTask, upcomingTask, expiredTask] });
    const view = render(<MemoryRouter initialEntries={["/task?className=统计一班&keyword=咖啡"]}>
        <Routes><Route path="/task" element={<TaskManagement />} /><Route path="/task/:taskId/progress" element={<TaskProgressDetail />} /></Routes>
    </MemoryRouter>);
    await waitFor(() => expect(view.getByTestId("teacher-task-row-1")).toBeTruthy());
    expect(view.queryByTestId("teacher-task-row-2")).toBeNull();
    expect(view.queryByTestId("teacher-task-row-3")).toBeNull();
    fireEvent.click(view.getByRole("link", { name: /进度/ }));
    await waitFor(() => expect(view.getByRole("button", { name: /返回列表/ })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: /返回列表/ }));
    await waitFor(() => expect(view.getByTestId("teacher-task-row-1")).toBeTruthy());
    expect((view.getByTestId("teacher-task-search") as HTMLInputElement).value).toBe("咖啡");
    expect(view.getByTestId("teacher-task-class-filter").textContent).toBe("统计一班");
    expect(view.queryByTestId("teacher-task-row-2")).toBeNull();
    expect(view.queryByTestId("teacher-task-row-3")).toBeNull();
});

test("publishing without a template or class is rejected before the API call", async () => {
    getTasks.mockResolvedValue({ success: true, data: [] });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-publish-open")).toBeTruthy());

    fireEvent.click(view.getByTestId("teacher-task-publish-open"));
    await waitFor(() => expect(view.getByTestId("teacher-task-publish-submit")).toBeTruthy());

    fireEvent.click(view.getByTestId("teacher-task-publish-submit"));
    expect(toastError).toHaveBeenCalledWith("请选择实验模板和班级");
    expect(createTask).not.toHaveBeenCalled();
});

test("class search preserves hidden choices; publishing locks input and failed requests can retry", async () => {
    getTasks.mockResolvedValue({ success: true, data: [] });
    getTopics.mockResolvedValueOnce({ success: true, data: [{ id: 42, name: "发布模板", description: null, status: 1, dataRows: 80, createdAt: "" }] });
    getClasses.mockResolvedValueOnce({ success: true, data: [{ id: 1, name: "统计一班" }, { id: 2, name: "管理二班" }] } as never);
    let finish!: (value: { success: boolean; error?: { message: string } }) => void;
    createTask.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce({ success: true });
    const view = renderPage("/task?topicId=42");
    await waitFor(() => expect(view.getByTestId("teacher-task-class-check-1")).toBeTruthy());
    fireEvent.click(view.getByTestId("teacher-task-class-check-1"));
    fireEvent.change(view.getByLabelText("搜索班级"), { target: { value: "二班" } });
    expect(view.queryByTestId("teacher-task-class-check-1")).toBeNull();
    fireEvent.click(view.getByTestId("teacher-task-class-check-2"));
    expect(view.getByText(/已选 2 个班级/)).toBeTruthy();
    fireEvent.click(view.getByTestId("teacher-task-publish-submit"));
    fireEvent.click(view.getByTestId("teacher-task-publish-submit"));
    expect(createTask).toHaveBeenCalledTimes(1);
    expect(createTask).toHaveBeenCalledWith({ topicId: 42, classIds: [1, 2], deadline: undefined });
    expect((view.getByLabelText("搜索班级") as HTMLInputElement).disabled).toBe(true);
    expect((view.getByTestId("teacher-task-class-check-2") as HTMLInputElement).disabled).toBe(true);
    expect((view.getByRole("button", { name: "取消" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(view.getByRole("dialog"), { key: "Escape" });
    expect(view.getByRole("dialog")).toBeTruthy();
    await act(async () => finish({ success: false, error: { message: "暂时无法发布" } }));
    expect(view.getByRole("alert").textContent).toBe("暂时无法发布");
    expect(document.activeElement === view.getByRole("alert")).toBe(true);
    expect(view.getByText(/已选 2 个班级/)).toBeTruthy();
    fireEvent.change(view.getByLabelText("搜索班级"), { target: { value: "" } });
    expect((view.getByTestId("teacher-task-class-check-1") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(view.getByTestId("teacher-task-publish-submit"));
    await waitFor(() => expect(Boolean(view.queryByRole("dialog"))).toBe(false));
    expect(createTask).toHaveBeenCalledTimes(2);
});

test("extending a task requires a strictly later date and cancelling resets the selection", async () => {
    getTasks.mockResolvedValue({ success: true, data: [openTask] });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-extend-open-1")).toBeTruthy());

    fireEvent.click(view.getByTestId("teacher-task-extend-open-1"));

    expect(view.getByRole("heading", { name: "延长截止时间" })).toBeTruthy();
    expect(view.getByTestId("teacher-task-extend-deadline")).toBeTruthy();
    expect((view.getByTestId("teacher-task-extend-submit") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(view.getByTestId("teacher-task-extend-deadline"));
    // Selecting today's hour is earlier than openTask's tomorrow deadline -> submit stays disabled
    fireEvent.click(await view.findByRole("combobox", { name: "时（24 小时）" }));
    fireEvent.click(within(await view.findByRole("listbox")).getByRole("option", { name: "15" }));
    expect((view.getByTestId("teacher-task-extend-submit") as HTMLButtonElement).disabled).toBe(true);

    // Selecting a day in the next month is strictly later -> submit enables
    const pickerDialog = view.getByRole("dialog", { name: "日期与时间选择器" });
    fireEvent.click(within(pickerDialog).getByRole("button", { name: "前往下个月" }));
    const nextMonthDays = pickerDialog.querySelectorAll("button.rdp-day_button");
    fireEvent.click(nextMonthDays[10]!);
    await waitFor(() => expect((view.getByTestId("teacher-task-extend-submit") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(view.getByRole("button", { name: "确定" }));
    await waitFor(() => expect(view.queryByRole("dialog", { name: "日期与时间选择器" })).toBeNull());
    fireEvent.click(view.getByRole("button", { name: "取消" }));
    fireEvent.click(view.getByTestId("teacher-task-extend-open-1"));
    expect((view.getByTestId("teacher-task-extend-submit") as HTMLButtonElement).disabled).toBe(true);
});

test("TaskPublishDialog uses full-width topic select, pinned footer, and restores the dialog close button", async () => {
    getTasks.mockResolvedValue({ success: true, data: [] });
    getTopics.mockResolvedValueOnce({ success: true, data: [{ id: 42, name: "刚发布的模板", description: null, status: 1, dataRows: 80, createdAt: "" }] });
    getClasses.mockResolvedValueOnce({ success: true, data: [{ id: 1, name: "统计一班" }] } as never);
    const view = renderPage("/task");
    await waitFor(() => expect(view.getByTestId("teacher-task-publish-open")).toBeTruthy());

    fireEvent.click(view.getByTestId("teacher-task-publish-open"));
    const dialog = await view.findByRole("dialog");
    await waitFor(() => expect(view.getByTestId("teacher-task-topic-select")).toBeTruthy());

    expect(dialog.className).toContain("flex-col");
    expect(dialog.className).toContain("overflow-hidden");
    expect(view.getByTestId("teacher-task-topic-select").className).toContain("w-full");
    const footer = dialog.querySelector('[data-slot="dialog-footer"]')!;
    expect(footer.className).toContain("shrink-0");
    expect(footer.className).toContain("border-t");

    const closeButton = within(dialog).getByRole("button", { name: "关闭" });
    fireEvent.click(closeButton);
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
});

test("TaskManagement uses semantic KpiStatCard urgency and case tone dots, and TaskProgressDetail reserves warning strictly for submitted", async () => {
    getTasks.mockResolvedValue({ success: true, data: [openTask, upcomingTask, expiredTask] });
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("teacher-task-row-1")).toBeTruthy());

    const kpis = Array.from(view.container.querySelectorAll('[data-slot="kpi-stat-card"]'));
    expect(kpis.map((card) => card.getAttribute("data-intent"))).toEqual([
        "primary",
        "warning",
        "success",
        "neutral",
    ]);
    expect(view.getByTestId("teacher-task-row-1").querySelector('.task-tone-dot[data-task-tone="0"]')).toBeTruthy();
    expect(view.getByTestId("teacher-task-row-3").querySelector('.task-tone-dot[data-task-tone="1"]')).toBeTruthy();

    // TaskProgressDetail status alignment: warning is strictly reserved for teacher-actionable submitted
    expect(TASK_PROGRESS_STATUS_CONFIG.stage1.intent).toBe("tertiary");
    expect(TASK_PROGRESS_STATUS_CONFIG.stage2.intent).toBe("auxiliary");
    expect(TASK_PROGRESS_STATUS_CONFIG.stage3.intent).toBe("auxiliary");
    expect(TASK_PROGRESS_STATUS_CONFIG.stage4.intent).toBe("primary");
    expect(TASK_PROGRESS_STATUS_CONFIG.stage5.intent).toBe("info");
    expect(TASK_PROGRESS_STATUS_CONFIG.submitted.intent).toBe("warning");
    expect(TASK_PROGRESS_STATUS_CONFIG.submitted.dot).toBe(true);
    const warningStatuses = Object.entries(TASK_PROGRESS_STATUS_CONFIG)
        .filter(([, cfg]) => cfg.intent === "warning")
        .map(([key]) => key);
    expect(warningStatuses).toEqual(["submitted"]);
    expect(await getAccessibilityViolations(view.container)).toEqual([]);
});
