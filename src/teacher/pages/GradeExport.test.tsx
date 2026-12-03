import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { installDomGlobals } from "@/test-utils/dom";
import { GradeExport } from "./GradeExport";

const originalFetch = globalThis.fetch;
let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/teacher/grade-export").restore;
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    restoreDom?.();
    restoreDom = null;
});

function success(data: unknown) {
    return Response.json({ success: true, data });
}

test("grade analytics render missing component averages as unavailable instead of zero", async () => {
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/teacher/classes") || url.endsWith("/api/teacher/topics")) return success([]);
        if (url.includes("/api/teacher/grade-export/preview")) return success([]);
        if (url.includes("/api/teacher/grade-export/analytics")) {
            return success({
                funnel: { total: 0, notStarted: 0, inProgress: 0, pendingGrading: 0, graded: 0, rejected: 0 },
                scores: {
                    count: 0,
                    average: null,
                    median: null,
                    componentAverages: { questionnaire: null, process: null, report: null },
                    bands: ["<60", "60–69", "70–79", "80–89", "90–100"].map((label) => ({ label, count: 0 })),
                },
            });
        }
        throw new Error(`Unhandled fetch: ${url}`);
    }) as unknown as typeof fetch;

    const view = render(<GradeExport />);
    await waitFor(() => expect(view.getByTestId("teacher-grade-analytics")).toBeTruthy());
    const componentCard = view.getByText("分项平均分").closest("div[class]")?.parentElement?.parentElement;
    expect(componentCard).toBeTruthy();
    expect(within(componentCard as HTMLElement).queryByText("0.0 分")).toBeNull();
    expect(within(componentCard as HTMLElement).getAllByText("—")).toHaveLength(3);
});

test("grade export distinguishes API failures from genuinely empty results", async () => {
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/teacher/classes") || url.endsWith("/api/teacher/topics")) return success([]);
        if (url.includes("/api/teacher/grade-export/preview")) {
            return Response.json({ success: false, error: { code: "FAILED", message: "导出列表暂不可用" } }, { status: 500 });
        }
        if (url.includes("/api/teacher/grade-export/analytics")) {
            return Response.json({ success: false, error: { code: "FAILED", message: "成绩分析暂不可用" } }, { status: 500 });
        }
        throw new Error(`Unhandled fetch: ${url}`);
    }) as unknown as typeof fetch;

    const view = render(<GradeExport />);
    await waitFor(() => expect(view.getByText("成绩分析暂不可用")).toBeTruthy());
    expect(view.getByText("导出列表暂不可用")).toBeTruthy();
    expect(view.queryByTestId("teacher-grade-analytics")).toBeNull();
    expect(view.queryByText("暂无符合条件的数据")).toBeNull();
});

test("grade export localizes low-level network errors", async () => {
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/teacher/classes") || url.endsWith("/api/teacher/topics")) return success([]);
        if (url.includes("/api/teacher/grade-export")) throw new TypeError("Failed to fetch");
        throw new Error(`Unhandled fetch: ${url}`);
    }) as unknown as typeof fetch;

    const view = render(<GradeExport />);
    await waitFor(() => expect(view.getByText("成绩分析加载失败，请检查网络后重试")).toBeTruthy());
    expect(view.getByText("导出任务加载失败，请检查网络后重试")).toBeTruthy();
    expect(view.container.textContent).not.toContain("Failed to fetch");
});

test("grade analytics can retry in place after a transient failure", async () => {
    let analyticsCalls = 0;
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/teacher/classes") || url.endsWith("/api/teacher/topics")) return success([]);
        if (url.includes("/api/teacher/grade-export/preview")) return success([]);
        if (url.includes("/api/teacher/grade-export/analytics")) {
            analyticsCalls += 1;
            if (analyticsCalls === 1) {
                return Response.json({ success: false, error: { code: "FAILED", message: "成绩分析暂不可用" } }, { status: 500 });
            }
            return success({
                funnel: { total: 3, notStarted: 1, inProgress: 1, pendingGrading: 0, graded: 1, rejected: 0 },
                scores: {
                    count: 1,
                    average: 86,
                    median: 86,
                    componentAverages: { questionnaire: 85, process: 86, report: 87 },
                    bands: ["<60", "60–69", "70–79", "80–89", "90–100"].map((label, index) => ({ label, count: index === 3 ? 1 : 0 })),
                },
            });
        }
        throw new Error(`Unhandled fetch: ${url}`);
    }) as unknown as typeof fetch;

    const view = render(<GradeExport />);
    await waitFor(() => expect(view.getByRole("button", { name: "重试分析" })).toBeTruthy());
    await act(async () => view.getByRole("button", { name: "重试分析" }).click());

    await waitFor(() => expect(view.getByTestId("teacher-grade-analytics")).toBeTruthy());
    expect(analyticsCalls).toBe(2);
    expect(view.queryByText("成绩分析暂不可用")).toBeNull();
});

test("grade export enforces single batch Filled CTA, Tonal per-row export capsules, and export-before-analytics DOM order", async () => {
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/teacher/classes") || url.endsWith("/api/teacher/topics")) return success([]);
        if (url.includes("/api/teacher/grade-export/preview")) {
            return success([
                { taskId: 11, topic: "咖啡消费", className: "一班", total: 10, graded: 10, avgScore: 88 },
                { taskId: 12, topic: "茶饮定价", className: "二班", total: 12, graded: 6, avgScore: 84 },
            ]);
        }
        if (url.includes("/api/teacher/grade-export/analytics")) {
            return success({
                funnel: { total: 22, notStarted: 2, inProgress: 4, pendingGrading: 0, graded: 16, rejected: 0 },
                scores: {
                    count: 16,
                    average: 86.5,
                    median: 87,
                    componentAverages: { questionnaire: 85, process: 86, report: 88 },
                    bands: ["<60", "60–69", "70–79", "80–89", "90–100"].map((label) => ({ label, count: 0 })),
                },
            });
        }
        throw new Error(`Unhandled fetch: ${url}`);
    }) as unknown as typeof fetch;

    const view = render(<GradeExport />);
    await waitFor(() => expect(view.getByTestId("teacher-export-single-11")).toBeTruthy());

    expect(view.container.querySelectorAll('[data-slot="button"][data-variant="default"]')).toHaveLength(1);
    expect(view.getByTestId("teacher-export-batch").getAttribute("data-variant")).toBe("default");
    expect(view.getByTestId("teacher-export-single-11").getAttribute("data-variant")).toBe("secondary");
    expect(view.getByTestId("teacher-export-single-12").getAttribute("data-variant")).toBe("secondary");
    const exportList = view.getByTestId("teacher-export-list");
    const analyticsSection = view.getByRole("region", { name: "成绩统计参考" });
    expect(Boolean(exportList.compareDocumentPosition(analyticsSection) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
});

test("GradeExport reactivates semantic KPI intents and highlights selected rows via data-state=selected", async () => {
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/teacher/classes") || url.endsWith("/api/teacher/topics")) return success([]);
        if (url.includes("/api/teacher/grade-export/preview")) {
            return success([
                { taskId: 11, topicId: 1, topic: "咖啡消费", classId: 1, className: "一班", total: 10, graded: 10, avgScore: 88 },
                { taskId: 12, topicId: 4, topic: "茶饮定价", classId: 2, className: "二班", total: 12, graded: 6, avgScore: 84 },
            ]);
        }
        if (url.includes("/api/teacher/grade-export/analytics")) {
            return success({
                funnel: { total: 22, notStarted: 2, inProgress: 2, pendingGrading: 2, graded: 16, rejected: 0 },
                scores: {
                    count: 16,
                    average: 86.5,
                    median: 87,
                    componentAverages: { questionnaire: 85, process: 86, report: 88 },
                    bands: ["<60", "60–69", "70–79", "80–89", "90–100"].map((label) => ({ label, count: 0 })),
                },
            });
        }
        throw new Error(`Unhandled fetch: ${url}`);
    }) as unknown as typeof fetch;

    const view = render(<GradeExport />);
    await waitFor(() => expect(view.getByTestId("teacher-export-row-11")).toBeTruthy());

    const kpis = Array.from(view.container.querySelectorAll('[data-slot="kpi-stat-card"]'));
    expect(kpis.map((card) => card.getAttribute("data-intent"))).toEqual([
        "warning",
        "success",
        "primary",
        "auxiliary",
    ]);

    const row11 = view.getByTestId("teacher-export-row-11");
    expect(row11.getAttribute("data-state")).toBeNull();
    expect(row11.querySelector('.task-tone-dot[data-task-tone="1"]')).toBeTruthy();

    fireEvent.click(view.getByTestId("teacher-export-check-11"));
    expect(row11.getAttribute("data-state")).toBe("selected");
    expect(row11.className).toContain("data-[state=selected]:bg-primary-muted");

    fireEvent.click(view.getByTestId("teacher-export-check-11"));
    expect(row11.getAttribute("data-state")).toBeNull();
});
