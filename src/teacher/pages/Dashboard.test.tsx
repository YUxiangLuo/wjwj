import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrapDom = installDomGlobals();
const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { MemoryRouter } = await import("react-router-dom");

mock.module("@/components/charts/PortalAnalyticsCharts", () => ({
    TeacherActiveTasksStructureCard: () => <div data-testid="mock-active-tasks-chart" />,
}));

const getStats = mock(async () => ({
    success: true,
    data: {
        stats: [
            { label: "我的班级", value: 3 },
            { label: "我的实验模板", value: 5 },
            { label: "待批改作业", value: 4 },
            { label: "进行中实验任务", value: 6 },
        ],
        activeTasks: [
            {
                id: 1,
                topicId: 2,
                templateName: "新锐现制茶饮新品定价与支付意愿调研",
                className: "2026级商务统计1班",
                completed: 2,
                total: 10,
                pending: 1,
                rejected: 0,
                deadline: "2027-01-02T05:37:00.000Z",
            },
            {
                id: 2,
                topicId: 3,
                templateName: "社区生鲜即时零售复购驱动因素调研",
                className: "2026级商务统计2班",
                completed: 10,
                total: 10,
                pending: 0,
                rejected: 0,
                deadline: "2027-01-05T05:37:00.000Z",
            },
            {
                id: 3,
                topicId: 4,
                templateName: "企业 SaaS 订阅续费意愿评估",
                className: "2026级商务统计3班",
                completed: 0,
                total: 10,
                pending: 0,
                rejected: 0,
                deadline: null,
            },
        ],
    },
}));

const getAnnouncements = mock(async () => ({
    success: true,
    data: [
        {
            id: 1,
            title: "商业仿真数据合规声明",
            content: "<p>请遵守平台教学数据使用规范。</p>",
            createdAt: "2026-11-20T08:00:00.000Z",
        },
    ],
}));

const realClient = await import("../api-client");
mock.module("../api-client", () => ({
    ...realClient,
    teacherApi: {
        ...realClient.teacherApi,
        getStats,
        getAnnouncements,
    },
}));

const { Dashboard } = await import("./Dashboard");
bootstrapDom.restore();

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/teacher").restore;
    getStats.mockClear();
    getAnnouncements.mockClear();
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

test("Dashboard uses concise non-truncating KPI sub-hints and exposes active tasks panel cleanly", async () => {
    const view = render(
        <MemoryRouter>
            <Dashboard />
        </MemoryRouter>,
    );

    await waitFor(() => expect(view.getByTestId("teacher-dashboard-active-tasks")).toBeTruthy());
    const expectedHints = ["授课班级与名册", "案例与投放配置", "多轮调优批改", "五阶段实训跟踪"];
    for (const hint of expectedHints) {
        expect(hint.length).toBeLessThanOrEqual(7);
        expect(view.getByText(hint)).toBeTruthy();
    }
    expect(await getAccessibilityViolations(view.container)).toEqual([]);

    fireEvent.click(view.getByRole("button", { name: "查看详情" }));
    const listDialog = await view.findByRole("dialog");
    const listItemBtn = listDialog.querySelector("button.flex.w-full") as HTMLButtonElement;
    expect(listItemBtn.type).toBe("button");
    expect(listItemBtn.className).toContain("focus-visible:ring-2");
    expect(listItemBtn.className).toContain("focus-visible:ring-inset");
    expect(listItemBtn.className).toContain("focus-visible:ring-ring");
    fireEvent.click(listItemBtn);
    const bodyRegion = await view.findByRole("region", { name: "系统公告正文" });
    expect(bodyRegion.getAttribute("tabindex")).toBe("0");
    expect(bodyRegion.className).toContain("focus-visible:ring-2");
    expect(await getAccessibilityViolations(view.getAllByRole("dialog").at(-1)!)).toEqual([]);
});

test("Dashboard surfaces urgent KPI intents, tonal announcements, case tone dots, and suppresses 待批改 0 noise", async () => {
    const view = render(
        <MemoryRouter>
            <Dashboard />
        </MemoryRouter>,
    );

    await waitFor(() => expect(view.getByTestId("teacher-dashboard-active-tasks")).toBeTruthy());

    const banner = view.getByTestId("teacher-dashboard-announcements");
    expect(banner.className).toContain("bg-primary-muted");
    expect(banner.className).toContain("border-primary-border");

    const kpiCards = Array.from(view.container.querySelectorAll('[data-slot="kpi-stat-card"]'));
    expect(kpiCards.map((card) => card.getAttribute("data-intent"))).toEqual([
        "neutral",
        "tertiary",
        "warning",
        "primary",
    ]);

    const activeTasksCard = view.getByTestId("teacher-dashboard-active-tasks");
    expect(activeTasksCard.getAttribute("data-variant")).toBe("elevated");
    expect(activeTasksCard.textContent).toContain("待批改 1");
    expect(activeTasksCard.textContent).toContain("已全批");
    expect(activeTasksCard.textContent).toContain("暂无待批");
    expect(activeTasksCard.textContent).not.toContain("待批改 0");

    const toneDots = activeTasksCard.querySelectorAll(".task-tone-dot[data-task-tone]");
    expect(toneDots).toHaveLength(3);
    expect(Array.from(toneDots).map((dot) => dot.getAttribute("data-task-tone"))).toEqual(["1", "2", "3"]);

    view.unmount();

    getStats.mockResolvedValueOnce({
        success: true,
        data: {
            stats: [
                { label: "我的班级", value: 3 },
                { label: "我的实验模板", value: 5 },
                { label: "待批改作业", value: 0 },
                { label: "进行中实验任务", value: 2 },
            ],
            activeTasks: [],
        },
    });
    const zeroPending = render(
        <MemoryRouter>
            <Dashboard />
        </MemoryRouter>,
    );
    await waitFor(() => expect(zeroPending.getByText("当前没有已开放且未截止的实验任务")).toBeTruthy());
    const zeroKpis = Array.from(zeroPending.container.querySelectorAll('[data-slot="kpi-stat-card"]'));
    expect(zeroKpis.map((card) => card.getAttribute("data-intent"))).toEqual([
        "neutral",
        "tertiary",
        "success",
        "primary",
    ]);
});
