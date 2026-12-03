import { afterAll, afterEach, beforeAll, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { installDomGlobals } from "@/test-utils/dom";
import type { Announcement, StudentTask } from "../api-client";

// Smoke coverage for the task hall: list rendering, status filtering,
// announcement reading, and routing into the experiment.

mock.module("@/components/ui/dialog", () => ({
    Dialog: ({ children, open }: { children: ReactNode; open?: boolean }) => (open ? <div data-testid="mock-dialog">{children}</div> : null),
    DialogContent: ({ children, className }: { children: ReactNode; className?: string }) => <div className={className}>{children}</div>,
    DialogDescription: ({ children, className }: { children: ReactNode; className?: string }) => <div className={className}>{children}</div>,
    DialogFooter: ({ children, className }: { children: ReactNode; className?: string }) => <div className={className}>{children}</div>,
    DialogHeader: ({ children, className }: { children: ReactNode; className?: string }) => <div className={className}>{children}</div>,
    DialogTitle: ({ children, className }: { children: ReactNode; className?: string }) => <div className={className}>{children}</div>,
}));

const { TaskHall } = await import("./TaskHall");

function buildTask(overrides: Partial<StudentTask> = {}): StudentTask {
    return {
        id: 1,
        topicId: 10,
        name: "抽样任务",
        description: null,
        publishedAt: new Date(Date.now() - 60_000).toISOString(),
        deadline: new Date(Date.now() + 60_000).toISOString(),
        status: "not_started",
        progress: 0,
        currentStage: 0,
        ...overrides,
    };
}

function buildAnnouncement(overrides: Partial<Announcement> = {}): Announcement {
    return {
        id: 1,
        title: "系统维护通知",
        content: "<p>今晚 22:00 进行系统维护。</p>",
        createdAt: new Date(Date.now() - 60_000).toISOString(),
        ...overrides,
    };
}

let restoreDom: (() => void) | null = null;
const originalFetch = globalThis.fetch;

beforeAll(() => {
    const dom = installDomGlobals("http://localhost/student");
    restoreDom = dom.restore;
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
});

afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

function LocationProbe() {
    const location = useLocation();
    return <div data-testid="location-probe">{location.pathname}</div>;
}

function installFetch(tasks: StudentTask[], announcements: Announcement[] = []) {
    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/student/tasks")) {
            return Response.json({ success: true, data: tasks });
        }
        if (url.endsWith("/api/student/announcements")) {
            return Response.json({ success: true, data: announcements });
        }
        throw new Error(`Unhandled fetch: ${url} ${init?.method ?? "GET"}`);
    }) as unknown as typeof fetch;
}

function renderTaskHall() {
    return render(
        <MemoryRouter>
            <LocationProbe />
            <TaskHall />
        </MemoryRouter>
    );
}

test("TaskHall renders tasks and filters by real task status", async () => {
    installFetch([
        buildTask({ id: 1, status: "not_started", name: "未开始任务" }),
        buildTask({ id: 2, status: "in_progress", name: "进行中任务", progress: 50, currentStage: 2 }),
        buildTask({ id: 5, status: "graded", name: "已批改任务", progress: 100, currentStage: 4, score: 95 }),
    ], [buildAnnouncement()]);

    const view = renderTaskHall();
    await waitFor(() => expect(view.getByTestId("student-task-card-1")).toBeTruthy());

    fireEvent.click(view.getByTestId("student-filter-graded"));

    await waitFor(() => {
        expect(view.queryByTestId("student-task-card-2")).toBeNull();
        expect(view.getByTestId("student-task-card-5")).toBeTruthy();
    });
});

test("TaskHall opens a simple read-only announcement", async () => {
    installFetch(
        [buildTask({ id: 1, status: "in_progress", name: "进行中任务" })],
        [
            buildAnnouncement({ id: 11, title: "系统维护通知", content: "<p>今晚 22:00 维护。</p>" }),
            buildAnnouncement({ id: 12, title: "课程安排更新", content: "<p>下周实验时间调整。</p>" }),
        ],
    );

    const view = renderTaskHall();
    await waitFor(() => expect(view.getByText("系统维护通知")).toBeTruthy());

    fireEvent.click(view.getByText("查看公告"));
    await waitFor(() => expect(view.getByText("今晚 22:00 维护。")).toBeTruthy());
    const listRegion = view.getByRole("region", { name: "公告列表" });
    expect(listRegion.hasAttribute("tabindex")).toBe(false);

    fireEvent.click(view.getByText("课程安排更新"));
    await waitFor(() => expect(view.getByText("下周实验时间调整。")).toBeTruthy());

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof mock>;
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("announcements")).length).toBe(1);
});

test("TaskHall rejected task surfaces rejection reason in spotlight, links to snapshot, and recovers empty filters", async () => {
    installFetch([
        buildTask({ id: 7, status: "rejected", name: "被驳回任务", progress: 100, currentStage: 5, rejectReason: "请补充数据分析" }),
    ], [
        buildAnnouncement({ id: 1, title: "通知一" }),
        buildAnnouncement({ id: 2, title: "通知二" }),
    ]);

    const view = renderTaskHall();
    await waitFor(() => expect(view.getByTestId("student-task-primary-7")).toBeTruthy());
    expect(view.getByTestId("student-hall-spotlight-rejection").textContent).toContain("请补充数据分析");
    expect(view.getByText("共 2 条")).toBeTruthy();
    expect(view.getByRole("link", { name: "查看批改详情" }).getAttribute("href")).toBe("/task/7/result");
    expect(view.getByRole("link", { name: "查看被驳回任务退回快照" }).getAttribute("href")).toBe("/task/7/result");

    fireEvent.click(view.getByTestId("student-filter-submitted"));
    await waitFor(() => expect(view.queryByTestId("student-task-card-7") === null).toBe(true));
    fireEvent.click(view.getByTestId("student-filter-reset"));
    await waitFor(() => expect(view.queryByTestId("student-task-card-7") !== null).toBe(true));

    fireEvent.click(view.getByTestId("student-task-primary-7"));

    await waitFor(() => {
        const fetchMock = globalThis.fetch as unknown as ReturnType<typeof mock>;
        expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/api/student/tasks/7/reset"))).toBe(false);
        expect(view.getByTestId("location-probe").textContent).toBe("/task/7/experiment");
    });
});

test("long task titles keep their clipping inside a block link and expose the full title", async () => {
    const name = "社区公共服务窗口等待时间：比较不同抽样设计的长期课堂综合实验";
    installFetch([buildTask({ name })]);
    const view = renderTaskHall();
    await waitFor(() => expect(view.getByRole("link", { name })).toBeTruthy());
    const link = view.getByRole("link", { name });
    expect(link.title).toBe(name);
    expect(link.classList.contains("block")).toBe(true);
    expect(link.querySelector(".line-clamp-2")?.textContent).toBe(name);
    fireEvent.click(link);
    await waitFor(() => expect(view.getByTestId("location-probe").textContent).toBe("/task/1"));
});

test("submitted reports do not advertise an active editing stage", async () => {
    installFetch([buildTask({ status: "submitted", currentStage: 4, progress: 100 })]);
    const view = renderTaskHall();
    await waitFor(() => expect(view.getByTestId("student-task-card-1")).toBeTruthy());
    expect(view.getByTestId("student-task-card-1").textContent).not.toContain("当前阶段");
    expect(view.getByTestId("student-task-primary-1").textContent).toContain("查看提交");
});

test("TaskHall continues in-progress experiments and opens not-yet-started topics", async () => {
    installFetch([
        buildTask({ id: 9, status: "in_progress", name: "进行中任务", progress: 80, currentStage: 5 }),
        buildTask({ id: 8, name: "尚未开放任务", publishedAt: new Date(Date.now() + 86_400_000).toISOString() }),
    ]);

    const view = renderTaskHall();
    await waitFor(() => expect(view.getByTestId("student-task-card-9")).toBeTruthy());
    expect(view.getByTestId("student-task-card-9").textContent).toContain("阶段 5/5：商务分析与决策报告");

    fireEvent.click(view.getByTestId("student-task-title-8"));
    await waitFor(() => expect(view.getByTestId("location-probe").textContent).toBe("/task/8"));

    fireEvent.click(view.getByTestId("student-task-primary-9"));
    await waitFor(() => expect(view.getByTestId("location-probe").textContent).toBe("/task/9/experiment"));
});

test("TaskHall enforces single primary Filled CTA in spotlight and compact Tonal/Outlined capsules on grid cards", async () => {
    installFetch([
        buildTask({ id: 1, status: "not_started", name: "未开始任务" }),
        buildTask({ id: 2, status: "in_progress", name: "进行中任务", progress: 40, currentStage: 2 }),
        buildTask({ id: 3, status: "submitted", name: "已提交任务", progress: 100, currentStage: 5 }),
        buildTask({ id: 4, status: "graded", name: "已批改任务", progress: 100, currentStage: 5, score: 92 }),
        buildTask({ id: 5, status: "rejected", name: "退回任务", progress: 100, currentStage: 5, rejectReason: "补充检验" }),
    ]);

    const view = renderTaskHall();
    await waitFor(() => expect(view.getByTestId("student-task-card-2")).toBeTruthy());

    // Entire hall renders exactly 1 default (Filled) button inside spotlightTask.
    const defaultButtons = view.container.querySelectorAll('[data-slot="button"][data-variant="default"]');
    expect(defaultButtons).toHaveLength(1);
    expect(view.getByTestId("student-hall-spotlight").contains(defaultButtons[0]!)).toBe(true);

    // Grid cards use compact capsules (no w-full) with Tonal secondary for in_progress and Outlined for others.
    const inProgressBtn = view.getByTestId("student-task-primary-2");
    const notStartedBtn = view.getByTestId("student-task-primary-1");
    const rejectedBtn = view.getByTestId("student-task-primary-5");
    expect(inProgressBtn.getAttribute("data-variant")).toBe("secondary");
    expect(notStartedBtn.getAttribute("data-variant")).toBe("outline");
    expect(rejectedBtn.getAttribute("data-variant")).toBe("outline");
    expect(rejectedBtn.className).toContain("text-destructive");

    for (const id of [1, 2, 3, 4, 5]) {
        expect(view.getByTestId(`student-task-primary-${id}`).className).not.toContain("w-full");
    }
});

test("rejected task card renders the full UTC+8 deadline without truncation on a dedicated metadata row above the two action buttons", async () => {
    installFetch([
        buildTask({
            id: 7,
            status: "rejected",
            name: "连锁生鲜超市晚高峰门店履约容量调研",
            deadline: "2026-12-24T03:33:00.000Z",
            progress: 100,
            currentStage: 5,
            rejectReason: "请明确区分分析单位并补充说明。",
        }),
    ]);

    const view = renderTaskHall();
    const deadlineEl = await waitFor(() => view.getByTestId("student-task-deadline-7"));
    expect(deadlineEl.textContent).toBe("截止：2026/12/24 11:33");
    expect(deadlineEl.className).not.toContain("truncate");

    const metadataRow = deadlineEl.parentElement!;
    const primaryBtn = view.getByTestId("student-task-primary-7");
    const actionsRow = primaryBtn.parentElement!;
    const detailLink = view.getByRole("link", { name: "查看连锁生鲜超市晚高峰门店履约容量调研退回快照" });

    expect(actionsRow.contains(detailLink)).toBe(true);
    expect(metadataRow).not.toBe(actionsRow);
    expect(metadataRow.parentElement).toBe(actionsRow.parentElement);
    expect(metadataRow.parentElement?.className).toContain("flex-col");
});

test("UX-25: TaskHall shows a truthful empty hint under actionable KPI when actionableCount is 0", async () => {
    installFetch([
        buildTask({
            id: 21,
            status: "not_started",
            name: "已截止课题",
            deadline: "2020-01-01T00:00:00.000Z",
        }),
    ]);

    const view = renderTaskHall();
    const kpiStrip = await waitFor(() => view.getByTestId("student-hall-kpis"));
    expect(kpiStrip.textContent).toContain("当前暂无可启动或进行中的调研课题");
    expect(kpiStrip.textContent).not.toContain("点击课题卡片立项启动");
});

test("Phase P2: TaskHall wires distinct data-task-tone values across 5 demo cases, semantic KPI intents, elevated spotlight states, and graded success tint", async () => {
    const farDeadline = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const nearDeadline = new Date(Date.now() + 2 * 86_400_000).toISOString();

    installFetch([
        buildTask({ id: 1, topicId: 1, status: "in_progress", name: "茶饮新品定价调研", progress: 40, currentStage: 2, activeWaveNumber: 1, deadline: farDeadline }),
        buildTask({ id: 2, topicId: 2, status: "not_started", name: "B2B SaaS 增购预算调研", progress: 0, currentStage: 0, deadline: farDeadline }),
        buildTask({ id: 3, topicId: 3, status: "submitted", name: "电商付费会员续费率调研", progress: 100, currentStage: 5, deadline: farDeadline }),
        buildTask({ id: 4, topicId: 4, status: "graded", name: "生鲜超市晚高峰履约调研", progress: 100, currentStage: 5, score: 91, deadline: farDeadline }),
        buildTask({ id: 5, topicId: 5, status: "not_started", name: "新能源试驾潜客转化调研", progress: 0, currentStage: 0, deadline: farDeadline }),
    ]);

    const view = renderTaskHall();
    await waitFor(() => expect(view.getByTestId("student-task-card-5")).toBeTruthy());

    // All 5 demo cases receive 5 distinct deterministic tones (0..4) and elevated .task-card class
    const tones = [1, 2, 3, 4, 5].map((id) => {
        const card = view.getByTestId(`student-task-card-${id}`);
        expect(card.className).toContain("task-card");
        expect(card.getAttribute("data-variant")).toBe("elevated");
        return card.getAttribute("data-task-tone");
    });
    expect(tones).toEqual(["0", "1", "2", "3", "4"]);

    // 4 KPI cards activate primary / warning / success / auxiliary intents
    const kpiCards = view.getByTestId("student-hall-kpis").querySelectorAll('[data-slot="kpi-stat-card"]');
    expect([...kpiCards].map((el) => el.getAttribute("data-intent"))).toEqual([
        "primary",
        "warning",
        "success",
        "auxiliary",
    ]);

    // Normal spotlight uses MD3 primary-muted elevated hero
    const spotlight = view.getByTestId("student-hall-spotlight");
    expect(spotlight.getAttribute("data-spotlight-tone")).toBe("primary");
    expect(spotlight.className).toContain("bg-primary-muted");
    expect(spotlight.className).toContain("border-primary-border");
    expect(spotlight.className).toContain("shadow-surface");

    // 100% progress bar switches to success intent and graded score strip tints success-muted
    const submittedProgress = view.getByTestId("student-task-card-3").querySelector('[data-slot="progress"]');
    expect(submittedProgress?.getAttribute("data-intent")).toBe("success");
    const gradedScoreStrip = view.getByTestId("student-task-score-4");
    expect(gradedScoreStrip.className).toContain("bg-success-muted");
    expect(gradedScoreStrip.className).toContain("border-success-border");

    cleanup();

    // Near-deadline spotlight switches to warning-muted hero
    installFetch([
        buildTask({ id: 11, topicId: 1, status: "in_progress", name: "临近截止课题", progress: 60, currentStage: 3, deadline: nearDeadline }),
    ]);
    const warningView = renderTaskHall();
    const warningSpotlight = await warningView.findByTestId("student-hall-spotlight");
    expect(warningSpotlight.getAttribute("data-spotlight-tone")).toBe("warning");
    expect(warningSpotlight.className).toContain("bg-warning-muted");
    expect(warningSpotlight.className).toContain("border-warning-border");

    cleanup();

    // Rejected spotlight switches to destructive-muted hero
    installFetch([
        buildTask({ id: 12, topicId: 2, status: "rejected", name: "退回重调课题", progress: 100, currentStage: 5, rejectReason: "请补全分析", deadline: farDeadline }),
    ]);
    const rejectedView = renderTaskHall();
    const rejectedSpotlight = await rejectedView.findByTestId("student-hall-spotlight");
    expect(rejectedSpotlight.getAttribute("data-spotlight-tone")).toBe("destructive");
    expect(rejectedSpotlight.className).toContain("bg-destructive-muted");
    expect(rejectedSpotlight.className).toContain("border-destructive-border");
});
