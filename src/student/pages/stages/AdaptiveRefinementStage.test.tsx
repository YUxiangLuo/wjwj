import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";
import { createApiClient } from "@/lib/api-client";
import type { ExperimentData, ExperimentWaveView, SamplePlanData } from "@/domain/experiment/types";
import { autoBindQuestionnaireVariables, evaluateQuestionnaireBurden, type MethodFieldworkDiagnostics } from "@/domain/fieldwork";
import type { VariableDictionary } from "@/domain/variables/types";
import { validateSamplePlanForSubmit } from "../../experiment/submit-validation";

const mockExperimentApi = {
    getStats: mock(async () => ({
        success: true,
        data: {
            stats: { active_tier: { 高频: 100, 低频: 100 } },
            numericFields: [],
            ppsEligibleFields: [],
            populationNumericStats: {},
            stratumNumericStats: {},
        },
    })),
    saveWavePlan: mock(async (_taskId: number, _version: number, payload: SamplePlanData) => ({
        success: true,
        data: null as ExperimentData | null,
        payload,
    })),
    saveWaveQuestionnaire: mock(async () => ({ success: true, data: null as ExperimentData | null })),
    executeSampling: mock(async (_taskId: number, _observedVersion: number, _method: string, _params: unknown) => ({ success: true, data: { success: true, result: { completed: true, sampleCount: 80 } } })),
    dispatchFieldwork: mock(async () => ({ success: true, data: null as ExperimentData | null })),
    updateCleaningConfig: mock(async () => ({ success: true, data: null as ExperimentData | null })),
    createRefinementWave: mock(async () => ({ success: true, data: null as ExperimentData | null })),
};

let mockContextValue: {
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
    useExperiment: () => mockContextValue,
}));

const passthroughClient = createApiClient("student");
mock.module("../../api-client", () => ({
    experimentApi: mockExperimentApi,
    variablesApi: {
        get: (taskId: number, signal?: AbortSignal) =>
            passthroughClient.request(`/api/student/tasks/${taskId}/variables`, { signal }),
    },
}));

mock.module("sonner", () => ({
    toast: {
        success: mock(() => undefined),
        error: mock(() => undefined),
        info: mock(() => undefined),
    },
}));

const bootstrapDom = installDomGlobals("http://localhost/student");
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { AdaptiveRefinementStage } = await import("./AdaptiveRefinementStage");
bootstrapDom.restore();

let restoreDom: (() => void) | null = null;
const originalFetch = globalThis.fetch;

const vipDict: VariableDictionary = {
    source: "vip-hash",
    revision: 1,
    variables: [
        { field: "续费意向", label: "续费意向", unit: "", kind: "ordinal", categories: [{ value: "明确续费", label: "明确续费" }, { value: "暂不续费", label: "暂不续费" }], missing: [] },
        { field: "active_tier", label: "活跃分层", unit: "", kind: "ordinal", categories: [{ value: "高频", label: "高频" }, { value: "低频", label: "低频" }], missing: [] },
    ],
};

function makeVipDiag(method: "simple" | "stratified" = "simple"): MethodFieldworkDiagnostics {
    return {
        method,
        invitedCount: 35,
        contactedCount: 31,
        notContactedCount: 4,
        refusedCount: 2,
        breakoffCount: 0,
        completedRawCount: 29,
        speederCount: 1,
        straightlinerCount: 1,
        cleanedValidCount: 27,
        effectiveRatePct: 77.1,
        empiricalNonResponseRatePct: 23,
        empiricalTargetVariance: null,
        empiricalTargetStdDev: null,
        totalEstimatedCost: 555,
        unitEffectiveCost: 20.6,
        stratumField: "active_tier",
        maxStratumBiasPp: 8.3,
        strata: [],
        burden: evaluateQuestionnaireBurden({ title: "续费调研", welcomeText: "欢迎", endingText: "感谢", questions: [] }, null, null),
        populationTruth: 0.44,
        estimates: [
            { key: "cleaned_design", label: "质检清洗后估计", description: "有效卷", sampleSize: 27, estimate: 0.48, standardError: 0.089, halfWidth: 0.175 },
        ],
        questionDiagnostics: [],
        sampleAnomalies: [],
    };
}

function makeVipWave(waveNumber: number, overrides: Partial<ExperimentWaveView> = {}): ExperimentWaveView {
    const rawQ = {
        title: "电商付费会员续费意向调研",
        welcomeText: "<p>您好！感谢参与平台付费会员年度续费意向与权益调研。</p>",
        endingText: "<p>感谢您的真实反馈，我们将持续优化会员权益包！</p>",
        questions: Array.from({ length: 5 }, (_, idx) => ({
            id: `vq${idx + 1}`,
            type: (idx === 0 ? "single" : "boolean") as "single" | "boolean",
            content: idx === 0 ? "您的年度续费意向是什么？" : `辅助问题 ${idx + 1}`,
            ...(idx === 0 ? { options: ["明确续费", "暂不续费"] } : {}),
        })),
    };
    const { questionnaire } = autoBindQuestionnaireVariables({
        questionnaire: rawQ,
        dictionary: vipDict,
        taskId: 4,
        targetField: "续费意向",
    });
    return {
        waveNumber,
        kind: waveNumber === 1 ? "pilot" : waveNumber === 2 ? "main" : "refinement",
        label: waveNumber === 1 ? "第 1 轮 · 首轮试投" : `第 ${waveNumber} 轮 · 正式投放`,
        questionnaire,
        samplePlan: {
            estimationType: "proportion",
            confidenceLevel: "95",
            marginOfError: 10,
            designEffect: 1,
            nonResponseRate: 0.1,
            recommendedSize: 35,
            finalSampleSize: 35,
        },
        samplingResults: null,
        fieldwork: null,
        cleaningConfig: { removeSpeeders: true, removeStraightliners: true, requirePrimaryTargetValid: true },
        diagnostics: {},
        completedAt: null,
        ...overrides,
    };
}

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/student/task/4/experiment").restore;
    localStorage.clear();
    Object.values(mockExperimentApi).forEach((fn) => fn.mockClear());
    globalThis.fetch = mock(async () => Response.json({ success: true, data: { dictionary: vipDict } })) as unknown as typeof fetch;
});

afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 0));
    localStorage.clear();
    globalThis.fetch = originalFetch;
    restoreDom?.();
    restoreDom = null;
});

describe("Stage 4 AdaptiveRefinementStage step-flow, proportion validation & dispatch policy gates", () => {
    test("opens Step 1 when revise_questionnaire was planned, supports 1-click skip to Step 2, flags inherited pilot plan & enforces 1-10% proportion margin", async () => {
        const wave1 = makeVipWave(1, {
            samplingResults: { simple: { completed: true, sampleCount: 35 } },
            diagnostics: { simple: makeVipDiag("simple") },
        });
        const wave2 = makeVipWave(2);
        const exp: ExperimentData = {
            id: 401,
            taskId: 4,
            version: 4,
            currentStage: 4,
            activeWaveNumber: 2,
            status: "in_progress",
            questionnaire: wave2.questionnaire,
            samplePlan: wave2.samplePlan,
            samplingResults: null,
            waves: [wave1, wave2],
            adjustmentPlan: {
                identifiedIssues: ["stratum_response_bias"],
                plannedActions: ["revise_questionnaire", "recalibrate_sample_size", "upgrade_sampling_design"],
                rationale: "首轮沉默会员欠代表，拟核对问卷后重算样本量并升级分层抽样。",
            },
            reportContent: null,
            stage1CompletedAt: "2026-11-23T00:00:00Z",
            stage2CompletedAt: "2026-11-23T00:05:00Z",
            stage3CompletedAt: "2026-11-23T00:10:00Z",
            stage4CompletedAt: null,
            populationSize: 200,
            analysisTarget: { inferred: false, target: { kind: "proportion", field: "续费意向", value: "明确续费" } },
            samplingPolicy: { version: 1, methods: { simple: "required", stratified: "required", systematic: "optional", pps: "disabled" } },
        };
        mockContextValue = {
            experiment: exp,
            populationSize: 200,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };

        const view = render(<AdaptiveRefinementStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        // Step 1 opens with prominent "无需改卷，进入实测样本量重算" CTA
        const skipBtn = view.getByTestId("student-refinement-skip-questionnaire");
        expect(skipBtn.textContent).toContain("无需改卷");
        fireEvent.click(skipBtn);

        // Step 2 displays pilot inheritance notice instead of premature green checkmark
        await waitFor(() => expect(view.queryByTestId("student-refinement-pilot-plan-notice") !== null).toBe(true));
        expect(view.getByTestId("student-refinement-tab-plan").textContent).toContain("待确认");

        // Proportion marginOfError > 10 is rejected client-side (matching server 1%-10% rule)
        const moeInput = view.container.querySelector("#formal-margin-error") as HTMLInputElement;
        fireEvent.change(moeInput, { target: { value: "12" } });
        expect(view.getByTestId("student-refinement-plan-error").textContent).toContain("1%–10%");
        expect((view.getByTestId("student-refinement-save-plan") as HTMLButtonElement).disabled).toBe(true);

        // Tightening marginOfError to 5 without saving warns in Step 3 about unsaved plan changes
        fireEvent.change(moeInput, { target: { value: "5" } });
        fireEvent.mouseDown(view.getByTestId("student-refinement-tab-sampling"), { button: 0 });
        await waitFor(() => expect(view.queryByTestId("student-refinement-unsaved-plan-warning") !== null).toBe(true));
    });

    test("disables formal dispatch until sampling policy is met and shows clean onboarding on Wave 3 creation", async () => {
        const wave1 = makeVipWave(1, {
            samplingResults: { simple: { completed: true, sampleCount: 35 } },
            diagnostics: { simple: makeVipDiag("simple") },
        });
        // Only `simple` completed so far while `stratified` is required!
        const partialWave2 = makeVipWave(2, {
            samplePlan: {
                estimationType: "proportion",
                confidenceLevel: "95",
                marginOfError: 5,
                designEffect: 1,
                nonResponseRate: 0.23,
                recommendedSize: 172,
                finalSampleSize: 172,
            },
            samplingResults: {
                simple: { completed: true, sampleCount: 172, data: [] },
            },
        });
        const exp: ExperimentData = {
            id: 402,
            taskId: 4,
            version: 6,
            currentStage: 4,
            activeWaveNumber: 2,
            status: "in_progress",
            questionnaire: partialWave2.questionnaire,
            samplePlan: partialWave2.samplePlan,
            samplingResults: partialWave2.samplingResults,
            waves: [wave1, partialWave2],
            adjustmentPlan: {
                identifiedIssues: ["stratum_response_bias"],
                plannedActions: ["recalibrate_sample_size", "upgrade_sampling_design"],
                rationale: "代入实测无回答率并升级分层抽样。",
            },
            reportContent: null,
            stage1CompletedAt: "2026-11-23T00:00:00Z",
            stage2CompletedAt: "2026-11-23T00:05:00Z",
            stage3CompletedAt: "2026-11-23T00:10:00Z",
            stage4CompletedAt: null,
            populationSize: 200,
            analysisTarget: { inferred: false, target: { kind: "proportion", field: "续费意向", value: "明确续费" } },
            samplingPolicy: { version: 1, methods: { simple: "required", stratified: "required", systematic: "optional", pps: "disabled" } },
        };
        mockContextValue = {
            experiment: exp,
            populationSize: 200,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };

        const view = render(<AdaptiveRefinementStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        fireEvent.mouseDown(view.getByTestId("student-refinement-tab-sampling"), { button: 0 });
        await waitFor(() => expect((view.getByTestId("student-refinement-dispatch") as HTMLButtonElement).disabled).toBe(true));
        expect(view.getByTestId("student-refinement-dispatch-policy-hint").textContent).toContain("分层抽样");
        expect(view.getByTestId("student-refinement-blocker-hint").textContent).toContain("分层抽样");

        // Simulate Wave 2 completed + Wave 3 newly created (undispatched)
        const completedWave2: ExperimentWaveView = {
            ...partialWave2,
            samplingResults: {
                simple: { completed: true, sampleCount: 172, data: [] },
                stratified: { completed: true, stratifyBy: "active_tier", layers: [], sampleCount: 172, data: [] },
            },
            diagnostics: {
                simple: makeVipDiag("simple"),
                stratified: makeVipDiag("stratified"),
            },
        };
        const freshWave3 = makeVipWave(3, { samplePlan: completedWave2.samplePlan });
        const wave3Exp: ExperimentData = {
            ...exp,
            version: 8,
            activeWaveNumber: 3,
            waves: [wave1, completedWave2, freshWave3],
            samplingResults: null,
        };
        mockContextValue.experiment = {
            ...exp,
            version: 7,
            waves: [wave1, completedWave2],
            samplingResults: completedWave2.samplingResults,
        };
        view.rerender(<AdaptiveRefinementStage onPrev={() => undefined} />);
        await waitFor(() => expect(view.queryByTestId("student-refinement-new-wave") !== null).toBe(true));
        expect(view.getByTestId("student-refinement-new-wave").getAttribute("data-variant")).toBe("outline");
        expect(view.getByTestId("student-refinement-dispatch").getAttribute("data-variant")).toBe("outline");
        expect(view.getByTestId("student-refinement-complete").getAttribute("data-variant")).toBe("default");
        expect(view.container.querySelectorAll('[data-slot="button"][data-variant="default"]').length).toBe(1);

        mockExperimentApi.createRefinementWave.mockResolvedValueOnce({ success: true, data: wave3Exp });
        fireEvent.click(view.getByTestId("student-refinement-new-wave"));
        expect(view.queryByTestId("student-refinement-new-wave-dialog") !== null).toBe(true);
        await act(async () => {
            fireEvent.click(view.getByTestId("student-refinement-new-wave-confirm"));
        });
        view.rerender(<AdaptiveRefinementStage onPrev={() => undefined} />);

        // Undispatched Wave 3 shows onboarding instead of stale Wave 2 scorecard, while historical Wave 2 view shows WaveDeltaScorecard
        expect(view.getByTestId("student-refinement-wave-badge").getAttribute("data-intent")).toBe("auxiliary");
        expect(view.queryByTestId("student-refinement-wave3-onboarding") !== null).toBe(true);
        expect(view.queryByTestId("wave-delta-scorecard") === null).toBe(true);
        fireEvent.click(view.getByTestId("student-refinement-switch-wave-2"));
        const priorWaveView = view.getByTestId("student-refinement-prior-wave-view");
        expect(priorWaveView.getAttribute("data-variant")).toBe("filled");
        expect(priorWaveView.className).toContain("bg-surface-container-low");
        expect(priorWaveView.textContent).toContain("只读历史档案");
        expect(view.queryByTestId("wave-delta-scorecard") !== null).toBe(true);
    });

    test("submits exact decimal nonResponseRate (12.5% -> 0.125) matching recommendedSize and requires AlertDialog confirmation with fallback focus on question deletion", async () => {
        const wave1 = makeVipWave(1, {
            samplingResults: { simple: { completed: true, sampleCount: 35 } },
            diagnostics: { simple: makeVipDiag("simple") },
        });
        const sixQuestions = [
            ...wave1.questionnaire.questions,
            { id: "vq6", type: "boolean" as const, content: "冗余追问题 6" },
        ];
        const wave2 = makeVipWave(2, {
            questionnaire: { ...wave1.questionnaire, questions: sixQuestions },
        });
        const exp: ExperimentData = {
            id: 403,
            taskId: 4,
            version: 5,
            currentStage: 4,
            activeWaveNumber: 2,
            status: "in_progress",
            questionnaire: wave2.questionnaire,
            samplePlan: wave2.samplePlan,
            samplingResults: null,
            waves: [wave1, wave2],
            adjustmentPlan: {
                identifiedIssues: ["unit_nonresponse_gap"],
                plannedActions: ["revise_questionnaire", "recalibrate_sample_size"],
                rationale: "精简第 6 题并以 12.5% 无回答率重算正式轮样本量。",
            },
            reportContent: null,
            stage1CompletedAt: "2026-11-23T00:00:00Z",
            stage2CompletedAt: "2026-11-23T00:05:00Z",
            stage3CompletedAt: "2026-11-23T00:10:00Z",
            stage4CompletedAt: null,
            populationSize: 1000,
            analysisTarget: { inferred: false, target: { kind: "proportion", field: "续费意向", value: "明确续费" } },
            samplingPolicy: { version: 1, methods: { simple: "required", stratified: "optional", systematic: "optional", pps: "disabled" } },
        };
        mockContextValue = {
            experiment: exp,
            populationSize: 1000,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };

        const view = render(<AdaptiveRefinementStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        // C-26 ②: Deleting Q6 in Step 1 opens AlertDialog confirmation instead of immediate deletion
        const deleteQ6Btn = view.getByRole("button", { name: "删除第 6 题" });
        deleteQ6Btn.focus();
        fireEvent.click(deleteQ6Btn);

        const dialog = await view.findByTestId("student-refinement-delete-question-dialog");
        expect(dialog.textContent).toContain("冗余追问题 6");
        expect(dialog.querySelectorAll('[data-slot="button"][data-variant="default"]').length).toBe(0);
        expect(view.getByText("冗余追问题 6")).toBeTruthy();

        // Cancel preserves Q6 and restores focus to deleteQ6Btn
        fireEvent.click(view.getByRole("button", { name: "取消" }));
        await waitFor(() => expect(view.queryByTestId("student-refinement-delete-question-dialog") === null).toBe(true));
        expect(view.getByText("冗余追问题 6")).toBeTruthy();
        await waitFor(() => expect(document.activeElement === deleteQ6Btn).toBe(true));

        // Confirm deletes Q6 and restores focus to fallback "新增题目" button rather than document.body
        deleteQ6Btn.focus();
        fireEvent.click(deleteQ6Btn);
        const confirmBtn = await view.findByTestId("student-refinement-delete-question-confirm");
        expect(confirmBtn.getAttribute("data-variant")).toBe("destructive");
        fireEvent.click(confirmBtn);

        await waitFor(() => expect(view.queryByText("冗余追问题 6") === null).toBe(true));
        const addBtn = view.getByRole("button", { name: "新增题目" });
        await waitFor(() => expect(document.activeElement === addBtn).toBe(true));

        // C-18 ①: Jump to Step 2 and enter 12.5% nonResponsePct with N=1000, CL=95, E=5, deff=1 -> recommendedSize=318, nonResponseRate=0.125
        fireEvent.mouseDown(view.getByTestId("student-refinement-tab-plan"), { button: 0 });
        const moeInput = await waitFor(() => view.container.querySelector("#formal-margin-error") as HTMLInputElement);
        const nrrInput = view.container.querySelector("#formal-nrr") as HTMLInputElement;
        fireEvent.change(moeInput, { target: { value: "5" } });
        fireEvent.change(nrrInput, { target: { value: "12.5" } });

        expect(view.queryByTestId("student-refinement-plan-error")).toBeNull();
        const savePlanBtn = view.getByTestId("student-refinement-save-plan") as HTMLButtonElement;
        expect(savePlanBtn.disabled).toBe(false);

        await act(async () => {
            fireEvent.click(savePlanBtn);
        });
        expect(mockExperimentApi.saveWavePlan).toHaveBeenCalledTimes(1);
        const savedPayload = mockExperimentApi.saveWavePlan.mock.calls[0]![2]!;
        expect(savedPayload.nonResponseRate).toBe(0.125);
        expect(savedPayload.recommendedSize).toBe(318);
        expect(validateSamplePlanForSubmit(savedPayload, 1000, "proportion", { minimumSampleSize: 1 })).toBeNull();
    });

    test("V-18 & V-04: passes otherBoundFields to Stage 4 VariableBindingDialog and threads observedVersion in Stage 4 executeSampling", async () => {
        const requireRefresh = mock(() => undefined);
        const wave1 = makeVipWave(1, {
            samplingResults: { simple: { completed: true, sampleCount: 35 } },
            diagnostics: { simple: makeVipDiag("simple") },
        });
        const baseWave2 = makeVipWave(2, {
            samplePlan: {
                estimationType: "proportion",
                confidenceLevel: "95",
                marginOfError: 5,
                designEffect: 1,
                nonResponseRate: 0.23,
                recommendedSize: 120,
                finalSampleSize: 120,
            },
        });
        // Add a second single-choice question with the same 2 categories so it can inspect Q1's bound variable in VariableBindingDialog
        const wave2WithExtraSingle = {
            ...baseWave2,
            questionnaire: {
                ...baseWave2.questionnaire,
                questions: [
                    ...baseWave2.questionnaire.questions,
                    {
                        id: "vq_dup_check",
                        type: "single" as const,
                        content: "备选续费意愿确认题",
                        options: ["明确续费", "暂不续费"],
                    },
                ],
            },
        };
        const exp: ExperimentData = {
            id: 409,
            taskId: 4,
            version: 11,
            currentStage: 4,
            activeWaveNumber: 2,
            status: "in_progress",
            questionnaire: wave2WithExtraSingle.questionnaire,
            samplePlan: wave2WithExtraSingle.samplePlan,
            samplingResults: null,
            waves: [wave1, wave2WithExtraSingle],
            adjustmentPlan: {
                identifiedIssues: ["unmeasured_variables"],
                plannedActions: ["revise_questionnaire", "upgrade_sampling_design"],
                rationale: "核对变量绑定并重新执行正式轮抽样。",
            },
            reportContent: null,
            stage1CompletedAt: "2026-11-23T00:00:00Z",
            stage2CompletedAt: "2026-11-23T00:05:00Z",
            stage3CompletedAt: "2026-11-23T00:10:00Z",
            stage4CompletedAt: null,
            populationSize: 200,
            analysisTarget: { inferred: false, target: { kind: "proportion", field: "续费意向", value: "明确续费" } },
            samplingPolicy: { version: 1, methods: { simple: "required", stratified: "optional", systematic: "optional", pps: "disabled" } },
        };
        mockContextValue = {
            experiment: exp,
            populationSize: 200,
            isSaving: false,
            refreshRequired: false,
            requireRefresh,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };

        const view = render(<AdaptiveRefinementStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        // V-18 & UX-03: open VariableBindingDialog on the newly added unbound single question (last "关联变量" button)
        const bindButtons = await waitFor(() => view.getAllByRole("button", { name: "关联变量" }));
        const targetBindBtn = bindButtons[bindButtons.length - 1]!;
        targetBindBtn.focus();
        fireEvent.click(targetBindBtn);

        const dialog = await view.findByRole("dialog");
        expect(dialog.textContent).toContain("备选续费意愿确认题");
        const selectTrigger = view.getByRole("combobox", { name: "选择变量字段" });
        fireEvent.keyDown(selectTrigger, { key: "ArrowDown" });
        const boundOption = await waitFor(() => view.getByRole("option", { name: /续费意向.*已在 Q1 绑定/ }));
        expect(boundOption.textContent).toContain("· 已在 Q1 绑定");

        fireEvent.click(boundOption);
        await waitFor(() => {
            expect(dialog.textContent).toContain("字段「续费意向」已在第 Q1 题绑定，建议避免重复测量同一指标");
        });
        fireEvent.click(view.getByRole("button", { name: "取消" }));
        await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(document.activeElement === targetBindBtn).toBe(true));

        // UX-03: pressing Escape on VariableBindingDialog also restores focus to triggering button
        targetBindBtn.focus();
        fireEvent.click(targetBindBtn);
        const reopenedDialog = await view.findByRole("dialog");
        fireEvent.keyDown(document.activeElement ?? reopenedDialog, { key: "Escape" });
        await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(document.activeElement === targetBindBtn).toBe(true));

        // UX-16: Stage 4 adjustment brief bar defaults collapsed to preserve above-the-fold height and expands cleanly on click
        const briefToggle = view.getByTestId("student-refinement-adjustment-toggle");
        expect(briefToggle.getAttribute("aria-expanded")).toBe("false");
        expect(view.queryByTestId("student-refinement-adjustment-details")).toBeNull();
        fireEvent.click(briefToggle);
        expect(briefToggle.getAttribute("aria-expanded")).toBe("true");
        expect(view.getByTestId("student-refinement-adjustment-details").textContent).toContain("核对变量绑定并重新执行正式轮抽样");

        // V-04: Step 3 formal sampling threads experiment.version (11) and calls requireRefresh on VERSION_CONFLICT
        fireEvent.mouseDown(view.getByTestId("student-refinement-tab-sampling"), { button: 0 });
        const runSimpleBtn = await waitFor(() => view.getByTestId("student-sampling-simple-run"));
        await act(async () => {
            fireEvent.click(runSimpleBtn);
        });
        expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1);
        expect(mockExperimentApi.executeSampling.mock.calls[0]).toEqual([
            4,
            11,
            "simple",
            { sampleSize: 120, seed: undefined },
        ]);

        mockExperimentApi.executeSampling.mockResolvedValueOnce({
            success: false,
            error: { code: "VERSION_CONFLICT", message: "实验记录已发生变化，请刷新后重试" },
        } as never);
        await act(async () => {
            fireEvent.click(runSimpleBtn);
        });
        expect(requireRefresh).toHaveBeenCalledTimes(1);
    });

    test("honors Stage 3 referenceMethod for Wave 1 empirical import without cross-method mixing, passes targetSampleSize to WaveDeltaScorecard, and avoids stepMismatch on mean error", async () => {
        const simpleDiag: MethodFieldworkDiagnostics = {
            ...makeVipDiag("simple"),
            empiricalNonResponseRatePct: 35,
            empiricalTargetVariance: null,
            empiricalTargetStdDev: null,
            cleanedValidCount: 18,
        };
        const stratDiag: MethodFieldworkDiagnostics = {
            ...makeVipDiag("stratified"),
            empiricalNonResponseRatePct: 14,
            empiricalTargetVariance: 16,
            empiricalTargetStdDev: 4,
            cleanedValidCount: 26,
        };
        const wave1 = makeVipWave(1, {
            samplingResults: {
                simple: { completed: true, sampleCount: 30 },
                stratified: { completed: true, sampleCount: 30, stratifyBy: "active_tier", layers: [] },
            },
            diagnostics: { simple: simpleDiag, stratified: stratDiag },
        });
        const wave2 = makeVipWave(2, {
            samplePlan: {
                estimationType: "mean",
                confidenceLevel: "95",
                marginOfError: 2,
                populationVariance: 25,
                varianceSource: "population",
                designEffect: 1,
                nonResponseRate: 0.2,
                recommendedSize: 100,
                finalSampleSize: 100,
            },
            samplingResults: {
                simple: { completed: true, sampleCount: 100 },
                stratified: { completed: true, sampleCount: 100, stratifyBy: "active_tier", layers: [] },
            },
            fieldwork: {
                methods: {
                    simple: { method: "simple", dispatchSeed: 1, dispatchedAt: "2026-12-07T00:00:00Z", invitedCount: 100, records: [] },
                    stratified: { method: "stratified", dispatchSeed: 1, dispatchedAt: "2026-12-07T00:00:00Z", invitedCount: 100, records: [] },
                },
            },
            diagnostics: {
                simple: { ...simpleDiag, invitedCount: 100, cleanedValidCount: 40 },
                stratified: { ...stratDiag, invitedCount: 100, cleanedValidCount: 40 },
            },
        });
        const exp = {
            id: 499,
            taskId: 4,
            version: 6,
            currentStage: 4,
            activeWaveNumber: 2,
            status: "in_progress",
            analysisTarget: { inferred: false, target: { kind: "mean", field: "最高支付意愿" } },
            adjustmentPlan: {
                identifiedIssues: ["stratum_response_bias"],
                plannedActions: ["recalibrate_sample_size"],
                rationale: "根据首轮分层抽样实测无回答率与样本方差重新核算正式轮样本量",
                referenceMethod: "stratified",
            },
            waves: [wave1, wave2],
            questionnaire: wave2.questionnaire,
            samplePlan: wave2.samplePlan,
            samplingResults: wave2.samplingResults,
            reportContent: null,
        } as unknown as ExperimentData;
        mockContextValue = {
            experiment: exp,
            populationSize: 200,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };

        const view = render(<AdaptiveRefinementStage onPrev={() => undefined} />);
        await waitFor(() => expect(view.queryByTestId("student-refinement-import-empirical") !== null).toBe(true));

        // P2-5: default mean margin of error "2" satisfies native HTML5 validity (no stepMismatch)
        const marginInput = view.container.querySelector("#formal-margin-error") as HTMLInputElement;
        expect(marginInput.value).toBe("2");
        expect(marginInput.validity.stepMismatch).toBe(false);

        // P2-7: planned valid target is 100 * (1 - 0.2) = 80, while cleanedValidCount is 40 -> 50% (not 100%!)
        const validTile = view.getByTestId("wave-delta-tile-valid");
        expect(validTile.textContent).not.toContain("100.0");

        // P2-6: Stage 3 referenceMethod="stratified" imports stratified NRR (14%) & s²=16 rather than simple (35%)
        fireEvent.click(view.getByTestId("student-refinement-import-empirical"));
        const nrrInput = view.container.querySelector("#formal-nrr") as HTMLInputElement;
        expect(nrrInput.value).toBe("14");
    });
});
