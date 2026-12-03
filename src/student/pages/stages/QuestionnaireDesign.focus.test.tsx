import { afterEach, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";
import type { ExperimentData } from "@/domain/experiment/types";

let mockExperimentContext: {
    experiment: ExperimentData | null;
    populationSize: number;
    isSaving: boolean;
    refreshRequired: boolean;
    requireRefresh: () => void;
    updateExperiment: (next: ExperimentData) => void;
    reloadExperiment: () => Promise<void>;
    completeStage: (stage: number, data: Record<string, unknown>) => Promise<boolean>;
};

mock.module("../ExperimentLayout", () => ({
    useExperiment: () => mockExperimentContext,
}));

mock.module("@/components/RichTextEditor", () => ({
    RichTextEditor: ({ id, value, onChange }: { id?: string; value: string; onChange: (val: string) => void }) => (
        <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} />
    ),
}));

const bootstrapDom = installDomGlobals("http://localhost/student/task/1/experiment");
const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { QuestionnaireDesign } = await import("./QuestionnaireDesign");
bootstrapDom.restore();

const originalFetch = globalThis.fetch;
let dom: ReturnType<typeof installDomGlobals> | null = null;

afterEach(async () => {
    cleanup();
    localStorage.clear();
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    dom?.restore();
    dom = null;
});

test("confirming question deletion in Stage 1 QuestionnaireDesign restores focus to '添加题目' button instead of document.body", async () => {
    dom = installDomGlobals("http://localhost/student/task/1/experiment");
    localStorage.clear();
    globalThis.fetch = (async () => Response.json({ success: true, data: { dictionary: null, recommendQuestions: [] } })) as unknown as typeof fetch;

    mockExperimentContext = {
        experiment: {
            id: 21,
            taskId: 1,
            version: 1,
            currentStage: 1,
            status: "in_progress",
            questionnaire: {
                title: "调研问卷",
                welcomeText: "<p>欢迎参与本次商业统计调研问卷，数据仅用于教学分析。</p>",
                endingText: "<p>感谢您的参与与支持，祝您生活愉快！</p>",
                questions: [
                    { id: "q1", type: "boolean", content: "第一题内容" },
                    { id: "q2", type: "boolean", content: "待删除第二题" },
                ],
            },
            samplePlan: null,
            samplingResults: null,
            reportContent: null,
            stage1CompletedAt: null,
            stage2CompletedAt: null,
            stage3CompletedAt: null,
            stage4CompletedAt: null,
            populationSize: 500,
        },
        populationSize: 500,
        isSaving: false,
        refreshRequired: false,
        requireRefresh: () => undefined,
        updateExperiment: () => undefined,
        reloadExperiment: async () => undefined,
        completeStage: async () => true,
    };

    const view = render(<QuestionnaireDesign />);
    fireEvent.click(view.getByTestId("student-questionnaire-step-2"));

    const deleteBtn = await view.findByTestId("student-questionnaire-delete-q2");
    deleteBtn.focus();
    fireEvent.click(deleteBtn);

    const confirmBtn = await view.findByTestId("student-questionnaire-delete-confirm");
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(view.queryByText("待删除第二题") === null).toBe(true));
    const addQuestionBtn = view.getByTestId("student-questionnaire-add-question");
    await waitFor(() => expect(document.activeElement === addQuestionBtn).toBe(true));
});

test("Stage 1 Step 4 checklist flags inverted scale consistently with structureScore and blocks preview", async () => {
    dom = installDomGlobals("http://localhost/student/task/1/experiment");
    localStorage.clear();
    globalThis.fetch = (async () => Response.json({ success: true, data: { dictionary: null, recommendQuestions: [] } })) as unknown as typeof fetch;

    mockExperimentContext = {
        experiment: {
            id: 22,
            taskId: 1,
            version: 1,
            currentStage: 1,
            status: "in_progress",
            questionnaire: {
                title: "倒置量表检测问卷",
                welcomeText: "<p>感谢参与本次商业统计调研问卷，本问卷预计耗时三分钟，数据仅用于教学分析。</p>",
                endingText: "<p>问卷已全部填写完毕，非常感谢您的认真作答与大力支持！</p>",
                questions: [
                    { id: "q1", type: "scale", content: "倒置评分题", scaleMin: 8, scaleMax: 5 },
                    { id: "q2", type: "boolean", content: "是否同意参与" },
                    { id: "q3", type: "boolean", content: "是否近期消费" },
                    { id: "q4", type: "boolean", content: "是否会员" },
                    { id: "q5", type: "boolean", content: "是否推荐他人" },
                ],
            },
            samplePlan: null,
            samplingResults: null,
            reportContent: null,
            stage1CompletedAt: null,
            stage2CompletedAt: null,
            stage3CompletedAt: null,
            stage4CompletedAt: null,
            populationSize: 500,
        },
        populationSize: 500,
        isSaving: false,
        refreshRequired: false,
        requireRefresh: () => undefined,
        updateExperiment: () => undefined,
        reloadExperiment: async () => undefined,
        completeStage: async () => true,
    };

    const view = render(<QuestionnaireDesign />);
    fireEvent.click(view.getByTestId("student-questionnaire-step-4"));

    await waitFor(() => expect(view.getByText(/作答配置：Q1 需检查/)).toBeTruthy());
    expect(view.getByTestId("student-questionnaire-structure").textContent).toContain("Q1 的作答配置无效");
    expect((view.getByTestId("student-questionnaire-start-preview") as HTMLButtonElement).disabled).toBe(true);
});

test("Stage 1 imports a 22-category recommended target question, auto-binds it, and unlocks dry-run preview", async () => {
    dom = installDomGlobals("http://localhost/student/task/9/experiment");
    localStorage.clear();
    const cats22 = Array.from({ length: 22 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`);
    const dictionary = {
        source: "cat22-source",
        revision: 1,
        variables: [
            { field: "id", label: "编号", unit: "", kind: "identifier", categories: [], missing: [] },
            { field: "cat22", label: "主分类22", unit: "", kind: "nominal", categories: cats22.map((c) => ({ value: c, label: c })), missing: [null] },
        ],
    };
    const recommended = [
        { id: "rq_cat22", type: "single", section: "main", content: "请问您的「主分类22」属于以下哪一类别？", options: cats22 },
    ];
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes("/variables")) {
            return Response.json({ success: true, data: { dictionary } });
        }
        return Response.json({ success: true, data: { recommendQuestions: recommended } });
    }) as unknown as typeof fetch;

    mockExperimentContext = {
        experiment: {
            id: 23,
            taskId: 9,
            version: 1,
            currentStage: 1,
            status: "in_progress",
            analysisTarget: { inferred: false, target: { kind: "proportion", field: "cat22", value: "C01" } },
            questionnaire: {
                title: "22类目标比例调研",
                welcomeText: "<p>感谢参与本次商业统计调研问卷，本问卷预计耗时三分钟，数据仅用于教学分析。</p>",
                endingText: "<p>问卷已全部填写完毕，非常感谢您的认真作答与大力支持！</p>",
                questions: [
                    { id: "q2", type: "boolean", content: "是否目标受访者" },
                    { id: "q3", type: "boolean", content: "是否近期消费" },
                    { id: "q4", type: "boolean", content: "是否会员" },
                    { id: "q5", type: "boolean", content: "是否推荐他人" },
                ],
            },
            samplePlan: null,
            samplingResults: null,
            reportContent: null,
            stage1CompletedAt: null,
            stage2CompletedAt: null,
            stage3CompletedAt: null,
            stage4CompletedAt: null,
            populationSize: 500,
        },
        populationSize: 500,
        isSaving: false,
        refreshRequired: false,
        requireRefresh: () => undefined,
        updateExperiment: () => undefined,
        reloadExperiment: async () => undefined,
        completeStage: async () => true,
    };

    const view = render(<QuestionnaireDesign />);
    fireEvent.click(view.getByTestId("student-questionnaire-step-2"));
    await waitFor(() => expect(view.getByTestId("student-questionnaire-use-all-recommend")).toBeTruthy());
    fireEvent.click(view.getByTestId("student-questionnaire-use-all-recommend"));

    await waitFor(() => expect(view.getByText(/已关联变量：cat22（主指标）/)).toBeTruthy());
    expect((view.getByTestId("student-questionnaire-next") as HTMLButtonElement).disabled).toBe(false);

    // Phase P2: primary-target bound question row carries 3px left primary accent and filled right rail
    const primaryItem = view.container.querySelector('[data-primary-target="true"]');
    expect(primaryItem).not.toBeNull();
    expect(primaryItem?.className).toContain("border-l-[3px]");
    expect(primaryItem?.className).toContain("border-l-primary");
    expect(primaryItem?.className).toContain("bg-primary-muted");
    const filledGuides = view.getByTestId("student-questionnaire-reference").querySelectorAll('[data-slot="card"][data-variant="filled"]');
    expect(filledGuides).toHaveLength(2);

    fireEvent.click(view.getByTestId("student-questionnaire-step-4"));
    await waitFor(() => expect(view.getByText("作答配置：配置有效")).toBeTruthy());
    expect(view.getByTestId("student-questionnaire-dryrun-card").className).toContain("bg-primary-muted");
    expect(view.getByTestId("student-questionnaire-structure").getAttribute("data-variant")).toBe("filled");
    expect(view.getByTestId("student-questionnaire-structure").textContent).toContain("100 / 100");
    expect((view.getByTestId("student-questionnaire-start-preview") as HTMLButtonElement).disabled).toBe(false);
});

test("UX-03 & UX-16: Stage 1 VariableBindingDialog restores focus to exact triggering bind button on Escape/Close and step transitions scroll to top", async () => {
    dom = installDomGlobals("http://localhost/student/task/5/experiment");
    localStorage.clear();
    const scrollCalls: Array<unknown> = [];
    window.scrollTo = ((...args: unknown[]) => { scrollCalls.push(args); }) as typeof window.scrollTo;

    const dictionary = {
        source: "ux03-source",
        revision: 1,
        variables: [
            { field: "id", label: "编号", unit: "", kind: "identifier", categories: [], missing: [] },
            { field: "bought", label: "是否购买", unit: "", kind: "nominal", categories: [{ value: "是", label: "是" }, { value: "否", label: "否" }], missing: [] },
        ],
    };
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes("/variables")) {
            return Response.json({ success: true, data: { dictionary } });
        }
        return Response.json({ success: true, data: { recommendQuestions: [] } });
    }) as unknown as typeof fetch;

    mockExperimentContext = {
        experiment: {
            id: 24,
            taskId: 5,
            version: 1,
            currentStage: 1,
            status: "in_progress",
            questionnaire: {
                title: "焦点与滚动回归问卷",
                welcomeText: "<p>感谢参与本次商业统计调研问卷，本问卷预计耗时三分钟，数据仅用于教学分析。</p>",
                endingText: "<p>问卷已全部填写完毕，非常感谢您的认真作答与大力支持！</p>",
                questions: [
                    { id: "q1", type: "boolean", content: "第一题：近90天是否购买？" },
                    { id: "q2", type: "boolean", content: "第二题：是否愿意推荐？" },
                ],
            },
            samplePlan: null,
            samplingResults: null,
            reportContent: null,
            stage1CompletedAt: null,
            stage2CompletedAt: null,
            stage3CompletedAt: null,
            stage4CompletedAt: null,
            populationSize: 200,
        },
        populationSize: 200,
        isSaving: false,
        refreshRequired: false,
        requireRefresh: () => undefined,
        updateExperiment: () => undefined,
        reloadExperiment: async () => undefined,
        completeStage: async () => true,
    };

    const view = render(<QuestionnaireDesign />);
    expect(scrollCalls).toHaveLength(0);

    // Step 1 -> Step 2 scrolls to top
    fireEvent.click(view.getByTestId("student-questionnaire-step-2"));
    await waitFor(() => expect(scrollCalls).toHaveLength(1));
    expect(scrollCalls[0]).toEqual([{ top: 0, behavior: "auto" }]);

    // UX-03: Wait for dictionary & click Q2's bind button, press Escape -> focus returns to Q2's bind button
    const bindQ2Btn = await view.findByTestId("student-questionnaire-bind-q2");
    bindQ2Btn.focus();
    fireEvent.click(bindQ2Btn);

    const dialog = await view.findByRole("dialog");
    expect(dialog.textContent).toContain("第二题：是否愿意推荐？");
    fireEvent.keyDown(document.activeElement ?? dialog, { key: "Escape" });

    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === bindQ2Btn).toBe(true));

    // Re-open on Q1 and click 取消 -> focus returns to Q1's bind button
    const bindQ1Btn = view.getByTestId("student-questionnaire-bind-q1");
    bindQ1Btn.focus();
    fireEvent.click(bindQ1Btn);
    await view.findByRole("dialog");
    fireEvent.click(view.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === bindQ1Btn).toBe(true));

    // Step 2 -> Step 3 -> Step 4 each triggers scroll to top
    fireEvent.click(view.getByTestId("student-questionnaire-step-3"));
    await waitFor(() => expect(scrollCalls).toHaveLength(2));
    fireEvent.click(view.getByTestId("student-questionnaire-step-4"));
    await waitFor(() => expect(scrollCalls).toHaveLength(3));
});
