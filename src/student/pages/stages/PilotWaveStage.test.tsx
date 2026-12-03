import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";
import type { ExperimentData, ExperimentWaveView, SamplePlanData } from "@/domain/experiment/types";
import { validateSamplePlanForSubmit } from "../../experiment/submit-validation";

const mockExperimentApi = {
    getStats: mock(async () => ({
        success: true,
        data: {
            stats: { tier: { 普通会员: 100, 黑金会员: 100 } },
            numericFields: ["wtp"],
            ppsEligibleFields: [],
            populationNumericStats: { wtp: { mean: 20, variance: 16, stdDev: 4, count: 200 } },
            stratumNumericStats: {},
        },
    })),
    saveWavePlan: mock(async (_taskId: number, _version: number, payload: SamplePlanData) => ({
        success: true,
        data: null as ExperimentData | null,
        payload,
    })),
    executeSampling: mock(async (_taskId: number, _observedVersion: number, _method: string, _params: unknown) => ({
        success: true,
        data: { success: true, result: { completed: true, sampleCount: 40 } },
    })),
    dispatchFieldwork: mock(async () => ({
        success: true,
        data: null as ExperimentData | null,
    })),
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

mock.module("../../api-client", () => ({
    experimentApi: mockExperimentApi,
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
const { PilotWaveStage } = await import("./PilotWaveStage");
bootstrapDom.restore();

let restoreDom: (() => void) | null = null;

function makePilotExperiment(overrides: Partial<ExperimentData> = {}, waveOverrides: Partial<ExperimentWaveView> = {}): ExperimentData {
    const wave1: ExperimentWaveView = {
        waveNumber: 1,
        kind: "pilot",
        label: "第 1 轮 · 首轮试投",
        questionnaire: {
            title: "试投测试",
            welcomeText: "<p>欢迎参与本次匿名商业调研，数据仅作统计研究使用。</p>",
            endingText: "<p>感谢您的认真作答，祝您生活愉快！</p>",
            questions: [],
        },
        samplePlan: null,
        samplingResults: null,
        fieldwork: null,
        cleaningConfig: { removeSpeeders: true, removeStraightliners: true, requirePrimaryTargetValid: true },
        diagnostics: {},
        completedAt: null,
        ...waveOverrides,
    };
    return {
        id: 101,
        taskId: 4,
        version: 2,
        currentStage: 2,
        activeWaveNumber: 1,
        status: "in_progress",
        questionnaire: wave1.questionnaire,
        samplePlan: wave1.samplePlan,
        samplingResults: wave1.samplingResults,
        waves: [wave1],
        reportContent: null,
        stage1CompletedAt: "2026-11-23T00:00:00Z",
        stage2CompletedAt: null,
        stage3CompletedAt: null,
        stage4CompletedAt: null,
        populationSize: 200,
        analysisTarget: { inferred: false, target: { kind: "proportion", field: "tier", value: "黑金会员" } },
        samplingPolicy: { version: 1, methods: { simple: "required", systematic: "optional", pps: "disabled", stratified: "optional" } },
        ...overrides,
    };
}

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/student/task/4/experiment").restore;
    Object.values(mockExperimentApi).forEach((fn) => fn.mockClear());
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

describe("PilotWaveStage dogfood UX & server-contract alignment", () => {
    test("enforces 1%–10% proportion marginOfError and keeps fractional nonResponsePct consistent with server validation", async () => {
        const exp = makePilotExperiment();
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

        const view = render(<PilotWaveStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        // Step 3 shows explicit locked hint when no plan/sample exists yet
        expect(view.queryByTestId("student-pilot-dispatch-locked-hint") !== null).toBe(true);
        // Phase P2: MD3 3-card split — elevated interactive steps vs filled right guidance rail + auxiliary cost tile
        expect(view.getByTestId("student-pilot-plan-card").getAttribute("data-variant")).toBe("elevated");
        expect(view.getByTestId("student-pilot-sampling-card").getAttribute("data-variant")).toBe("elevated");
        expect(view.getByTestId("student-pilot-dispatch-card").getAttribute("data-variant")).toBe("elevated");
        expect(view.getByTestId("student-pilot-checklist-card").getAttribute("data-variant")).toBe("filled");
        expect(view.getByTestId("student-pilot-tips-card").getAttribute("data-variant")).toBe("filled");
        expect(view.getByTestId("student-pilot-cost-tile").className).toContain("bg-auxiliary-muted");
        expect(view.getByTestId("student-pilot-cost-tile").className).toContain("border-auxiliary-border");
        expect(view.getByTestId("student-pilot-stage-hint").textContent).toContain("保存首轮试投样本量方案");
        expect(view.getByTestId("student-pilot-save-plan").getAttribute("data-variant")).toBe("default");
        expect(view.getByTestId("student-pilot-dispatch").getAttribute("data-variant")).toBe("outline");
        expect(view.getByTestId("student-pilot-complete").getAttribute("data-variant")).toBe("outline");
        expect(view.container.querySelectorAll('[data-slot="button"][data-variant="default"]').length).toBe(1);
        expect(view.container.querySelectorAll('[data-slot="button"].w-full').length).toBe(0);

        const moeInput = view.container.querySelector("#pilot-margin-error") as HTMLInputElement;
        fireEvent.change(moeInput, { target: { value: "0.5" } });
        expect(view.getByTestId("student-pilot-plan-error").textContent).toContain("1%–10%");
        expect((view.getByTestId("student-pilot-save-plan") as HTMLButtonElement).disabled).toBe(true);

        fireEvent.change(moeInput, { target: { value: "12" } });
        expect(view.getByTestId("student-pilot-plan-error").textContent).toContain("1%–10%");
        expect((view.getByTestId("student-pilot-save-plan") as HTMLButtonElement).disabled).toBe(true);

        // Valid marginOfError = 8, fractional nonResponsePct = 12.5 -> payload must pass validateSamplePlanForSubmit!
        fireEvent.change(moeInput, { target: { value: "8" } });
        const nrrInput = view.container.querySelector("#pilot-nrr-input") as HTMLInputElement;
        fireEvent.change(nrrInput, { target: { value: "12.5" } });
        expect(view.queryByTestId("student-pilot-plan-error") === null).toBe(true);
        const saveBtn = view.getByTestId("student-pilot-save-plan") as HTMLButtonElement;
        expect(saveBtn.disabled).toBe(false);

        await act(async () => {
            fireEvent.click(saveBtn);
        });
        expect(mockExperimentApi.saveWavePlan).toHaveBeenCalledTimes(1);
        const savedPayload = mockExperimentApi.saveWavePlan.mock.calls[0]![2]!;
        expect(validateSamplePlanForSubmit(savedPayload, 200, "proportion", { minimumSampleSize: 1 })).toBeNull();
    });

    test("first-time sampling before any dispatch shows readiness prompt rather than stale re-dispatch warning", async () => {
        const exp = makePilotExperiment({}, {
            samplePlan: {
                estimationType: "proportion",
                confidenceLevel: "95",
                marginOfError: 8,
                designEffect: 1,
                nonResponseRate: 0.1,
                recommendedSize: 96,
                finalSampleSize: 96,
            },
            samplingResults: {
                simple: { completed: true, sampleCount: 96, data: [] },
            },
            diagnostics: {},
            fieldwork: null,
        });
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

        const view = render(<PilotWaveStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        expect(view.queryByTestId("student-pilot-stale-dispatch-warning") === null).toBe(true);
        expect(view.getByText(/首轮受访者名单已就绪/)).toBeTruthy();
        expect((view.getByTestId("student-pilot-dispatch") as HTMLButtonElement).disabled).toBe(false);
        expect(view.getByTestId("student-pilot-save-plan").getAttribute("data-variant")).toBe("outline");
        expect(view.getByTestId("student-pilot-sample-simple").getAttribute("data-variant")).toBe("outline");
        expect(view.getByTestId("student-pilot-dispatch").getAttribute("data-variant")).toBe("default");
        expect(view.getByTestId("student-pilot-complete").getAttribute("data-variant")).toBe("outline");
        expect(view.container.querySelectorAll('[data-slot="button"][data-variant="default"]').length).toBe(1);
    });

    test("QA-P2-05: suppresses the 30-unit robust pilot shortcut for small populations (N<=50) and caps at 40% of N", async () => {
        // Small population N=32 (Topic 2 B2B SaaS): entering 15 must NOT suggest piloting 30 (93.8% of N)
        const smallExp = makePilotExperiment({ populationSize: 32 });
        mockContextValue = {
            experiment: smallExp,
            populationSize: 32,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };

        const smallView = render(<PilotWaveStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());
        fireEvent.change(smallView.getByTestId("student-pilot-final-size"), { target: { value: "15" } });
        expect(smallView.queryByText(/设为稳健试投量/) === null).toBe(true);
        expect(smallView.queryByText(/实务中常投放/) === null).toBe(true);
        smallView.unmount();

        // Medium population N=60: entering 15 caps robust pilot shortcut at floor(60 * 0.4) = 24 (not 30)
        const mediumExp = makePilotExperiment({ populationSize: 60 });
        mockContextValue = {
            experiment: mediumExp,
            populationSize: 60,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };
        const mediumView = render(<PilotWaveStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(2));
        fireEvent.change(mediumView.getByTestId("student-pilot-final-size"), { target: { value: "15" } });
        expect(mediumView.queryByText("设为稳健试投量 24") !== null).toBe(true);
        expect(mediumView.queryByText("设为稳健试投量 30") === null).toBe(true);
        mediumView.unmount();

        // Larger population N=200: entering 15 still offers robust pilot shortcut 30 and clicking applies it
        const largeExp = makePilotExperiment({ populationSize: 200 });
        mockContextValue = {
            experiment: largeExp,
            populationSize: 200,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };
        const largeView = render(<PilotWaveStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(3));
        const finalSizeInput = largeView.getByTestId("student-pilot-final-size") as HTMLInputElement;
        fireEvent.change(finalSizeInput, { target: { value: "15" } });
        const shortcutBtn = largeView.getByText("设为稳健试投量 30");
        fireEvent.click(shortcutBtn);
        expect(finalSizeInput.value).toBe("30");
    });

    test("preserves small-magnitude priorStdDev = 0.004 without .toFixed(4) variance truncation to zero", async () => {
        mockExperimentApi.getStats.mockResolvedValueOnce({
            success: true,
            data: {
                stats: { tier: { 普通会员: 100, 黑金会员: 100 } },
                numericFields: ["wtp"],
                ppsEligibleFields: [],
                populationNumericStats: { wtp: { mean: 0.02, variance: 0.000025, stdDev: 0.005, count: 200 } },
                stratumNumericStats: {},
            },
        });

        const meanExp = makePilotExperiment({
            analysisTarget: { inferred: false, target: { kind: "mean", field: "wtp" } },
        });
        mockContextValue = {
            experiment: meanExp,
            populationSize: 200,
            isSaving: false,
            refreshRequired: false,
            requireRefresh: () => undefined,
            updateExperiment: (next) => { mockContextValue.experiment = next; },
            reloadExperiment: async () => undefined,
            completeStage: async () => true,
        };

        const view = render(<PilotWaveStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        // UX-25: variance-source Select uses concise option text and items-end grid alignment
        const varianceGrid = view.getByTestId("student-pilot-variance-grid");
        expect(varianceGrid.className).toContain("items-end");
        const varianceTrigger = view.getByRole("combobox", { name: "选择方差来源" });
        expect(varianceTrigger.textContent).toContain("经验先验标准差 σ₀（试投推荐）");
        expect(varianceTrigger.textContent).not.toContain("行业经验先验标准差");

        const moeInput = view.container.querySelector("#pilot-margin-error") as HTMLInputElement;
        const sdInput = view.container.querySelector("#pilot-prior-sd") as HTMLInputElement;
        fireEvent.change(moeInput, { target: { value: "0.001" } });
        fireEvent.change(sdInput, { target: { value: "0.004" } });

        expect(view.queryByTestId("student-pilot-plan-error")).toBeNull();
        const saveBtn = view.getByTestId("student-pilot-save-plan") as HTMLButtonElement;
        expect(saveBtn.disabled).toBe(false);

        await act(async () => {
            fireEvent.click(saveBtn);
        });
        expect(mockExperimentApi.saveWavePlan).toHaveBeenCalledTimes(1);
        const savedPayload = mockExperimentApi.saveWavePlan.mock.calls[0]![2]!;
        expect(savedPayload.populationVariance).toBeCloseTo(0.000016, 12);
        expect(validateSamplePlanForSubmit(savedPayload, 200, "mean", { minimumSampleSize: 1 })).toBeNull();
        view.unmount();

        // Reloading with saved small populationVariance restores 0.004 cleanly
        const reloadedExp = makePilotExperiment(
            {
                analysisTarget: { inferred: false, target: { kind: "mean", field: "wtp" } },
                samplePlan: savedPayload,
            },
            { samplePlan: savedPayload },
        );
        mockContextValue.experiment = reloadedExp;
        const reloadedView = render(<PilotWaveStage onPrev={() => undefined} />);
        const reloadedSd = reloadedView.container.querySelector("#pilot-prior-sd") as HTMLInputElement;
        expect(reloadedSd.value).toBe("0.004");
        expect(reloadedView.queryByTestId("student-pilot-plan-error")).toBeNull();
    });

    test("V-19 & V-04: disables Step 2 sampling with inline warning while plan has unsaved edits, passes observedVersion, and handles VERSION_CONFLICT", async () => {
        const requireRefresh = mock(() => undefined);
        const savedPlan: SamplePlanData = {
            estimationType: "proportion",
            confidenceLevel: "95",
            marginOfError: 8,
            designEffect: 1,
            nonResponseRate: 0.1,
            recommendedSize: 30,
            finalSampleSize: 30,
        };
        const exp = makePilotExperiment({ version: 9, samplePlan: savedPlan }, { samplePlan: savedPlan });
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

        const view = render(<PilotWaveStage onPrev={() => undefined} />);
        await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

        // Clean saved plan: Step 2 sampling is enabled and sends experiment.version as observedVersion
        const simpleBtn = view.getByTestId("student-pilot-sample-simple") as HTMLButtonElement;
        expect(simpleBtn.disabled).toBe(false);
        expect(view.queryByTestId("student-pilot-unsaved-plan-warning")).toBeNull();

        await act(async () => {
            fireEvent.click(simpleBtn);
        });
        expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1);
        expect(mockExperimentApi.executeSampling.mock.calls[0]).toEqual([
            4,
            9,
            "simple",
            { sampleSize: 30, seed: undefined },
        ]);

        // VERSION_CONFLICT from executeSampling triggers requireRefresh()
        mockExperimentApi.executeSampling.mockResolvedValueOnce({
            success: false,
            error: { code: "VERSION_CONFLICT", message: "实验记录已发生变化，请刷新后重试" },
        } as never);
        await act(async () => {
            fireEvent.click(simpleBtn);
        });
        expect(requireRefresh).toHaveBeenCalledTimes(1);

        // V-19: editing finalSampleSize without saving disables Step 2 sampling and shows inline warning
        const finalSizeInput = view.getByTestId("student-pilot-final-size") as HTMLInputElement;
        fireEvent.change(finalSizeInput, { target: { value: "60" } });
        const warning = view.getByTestId("student-pilot-unsaved-plan-warning");
        expect(warning.textContent).toContain("60 份");
        expect(warning.textContent).toContain("30 份");
        expect((view.getByTestId("student-pilot-sample-simple") as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(view.getByTestId("student-pilot-sample-simple"));
        expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(2);

        // Switching to stratified tab also keeps StratifiedSamplingTab disabled while isPlanDirty
        fireEvent.mouseDown(view.getByTestId("student-pilot-tab-stratified"), { button: 0 });
        await waitFor(() => {
            expect((view.getByTestId("student-sampling-stratified-run") as HTMLButtonElement).disabled).toBe(true);
        });

        // Invalid Step 1 input (0) also keeps Step 2 disabled with invalid-plan notice
        fireEvent.change(finalSizeInput, { target: { value: "0" } });
        expect(view.queryByTestId("student-pilot-invalid-plan-warning") !== null).toBe(true);
        expect((view.getByTestId("student-sampling-stratified-run") as HTMLButtonElement).disabled).toBe(true);
    });
});
