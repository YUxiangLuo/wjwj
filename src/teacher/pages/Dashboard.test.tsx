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
                templateName: "新锐现制茶饮新品定价与支付意愿调研",
                className: "2026级商务统计1班",
                completed: 2,
                total: 10,
                pending: 1,
                rejected: 0,
                deadline: "2027-01-02T05:37:00.000Z",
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
    fireEvent.click(listDialog.querySelector("button.flex.w-full")!);
    const bodyRegion = await view.findByRole("region", { name: "系统公告正文" });
    expect(bodyRegion.getAttribute("tabindex")).toBe("0");
    expect(bodyRegion.className).toContain("focus-visible:ring-2");
    expect(await getAccessibilityViolations(view.getAllByRole("dialog").at(-1)!)).toEqual([]);
});
