import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { ComponentProps, ReactNode } from "react";
import { installDomGlobals } from "@/test-utils/dom";
import { buildStratifiedNumericStats, buildStratifiedStats } from "@/domain/statistics/population";

// Smoke coverage for the sampling stage: request lifecycle, stage gating,
// method policy, PPS availability, and the research-target link into Neyman
// allocation. Fine-grained DOM/text assertions live in the components they
// describe and are intentionally not duplicated here.

const bootstrapDom = installDomGlobals();
const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");

type PopulationStats = NonNullable<Awaited<ReturnType<typeof import("../../api-client").experimentApi.getStats>>["data"]>;

const mockExperimentApi = {
    getStats: mock(async (_taskId: number, _signal?: AbortSignal) => ({
        success: true,
        data: {
            stats: {},
            numericFields: [] as string[],
            ppsEligibleFields: [] as string[],
        } as PopulationStats,
    })),
    executeSampling: mock(async (_taskId: number, _observedVersion: number, _method: string, _params: unknown) => ({ success: true, data: { result: null as any } })),
};
const mockRequireRefresh = mock(() => undefined);

let mockExperimentContext: {
    populationSize: number;
    experiment: Record<string, unknown> | null;
    completeStage: (stage: number, data: Record<string, unknown>) => Promise<boolean>;
    refreshRequired: boolean;
    requireRefresh: () => void;
};

mock.module("../ExperimentLayout", () => ({
    useExperiment: () => mockExperimentContext,
}));

mock.module("../../api-client", () => ({
    experimentApi: mockExperimentApi,
}));

mock.module("@/components/ui/button", () => ({
    Button: ({ children, ...props }: ComponentProps<"button">) => <button {...props}>{children}</button>,
}));

mock.module("@/components/ui/card", () => ({
    Card: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    CardContent: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    CardHeader: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    CardTitle: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    CardDescription: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
}));

mock.module("@/components/ui/input", () => ({
    Input: (props: ComponentProps<"input">) => <input {...props} />,
}));

mock.module("@/components/ui/label", () => ({
    Label: ({ children, ...props }: ComponentProps<"label">) => <label {...props}>{children}</label>,
}));

mock.module("@/components/ui/badge", () => ({
    Badge: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
}));

mock.module("@/components/ui/tabs", () => ({
    Tabs: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    TabsList: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    TabsTrigger: ({ children, ...props }: ComponentProps<"button">) => <button {...props}>{children}</button>,
    TabsContent: ({ children, forceMount, ...props }: ComponentProps<"div"> & { forceMount?: boolean }) => <div data-force-mount={forceMount ? "true" : undefined} {...props}>{children}</div>,
}));

mock.module("@/components/ui/select", () => ({
    Select: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SelectContent: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    SelectItem: ({ children, value, ...props }: ComponentProps<"div"> & { value: string }) => <div data-value={value} {...props}>{children}</div>,
    SelectTrigger: ({ children, ...props }: ComponentProps<"button">) => <button {...props}>{children}</button>,
    SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder ?? ""}</span>,
}));

mock.module("@/components/ui/alert-dialog", () => ({
    AlertDialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    AlertDialogAction: ({ children, ...props }: ComponentProps<"button">) => <button {...props}>{children}</button>,
    AlertDialogCancel: ({ children, ...props }: ComponentProps<"button">) => <button {...props}>{children}</button>,
    AlertDialogContent: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    AlertDialogDescription: ({ children, asChild: _asChild, ...props }: ComponentProps<"div"> & { asChild?: boolean }) => <div {...props}>{children}</div>,
    AlertDialogFooter: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    AlertDialogHeader: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
    AlertDialogTitle: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
}));

mock.module("../../components/ImmersiveSamplingAnimation", () => ({
    ImmersiveSamplingAnimation: ({ sampledData, layers, sampleSize, sizeField, seed, onClose }: {
        sampledData?: unknown[];
        layers?: Array<{ name: string; count: number; sampleCount: number }>;
        sampleSize: number;
        sizeField?: string;
        seed?: number;
        onClose: () => void;
    }) => (
        <div data-testid="mock-sampling-animation" data-sample-size={sampleSize} data-size-field={sizeField} data-seed={seed}>
            结果 {sampledData?.length ?? 0} 条
            {layers?.map(layer => `${layer.name}:${layer.count}→${layer.sampleCount}`).join("；")}
            <button onClick={onClose}>关闭演示</button>
        </div>
    ),
}));

mock.module("../../components/SamplingSuccessState", () => ({
    SamplingSuccessState: ({ summary }: { summary: string }) => <div>{summary}</div>,
}));

mock.module("../../components/SamplePreviewTable", () => ({
    SamplePreviewTable: () => <div>preview</div>,
}));

const { SamplingExecution } = await import("./SamplingExecution");
bootstrapDom.restore();

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    const dom = installDomGlobals("http://localhost/student/task/2/experiment");
    restoreDom = dom.restore;
    mockExperimentApi.getStats.mockClear();
    mockExperimentApi.executeSampling.mockClear();
    mockRequireRefresh.mockClear();
    mockExperimentContext = {
        populationSize: 100,
        experiment: {
            id: 88,
            taskId: 2,
            version: 5,
            currentStage: 3,
            samplePlan: {
                finalSampleSize: 13,
                confidenceLevel: "95",
                marginOfError: 5,
            },
            samplingResults: null,
        },
        completeStage: async () => true,
        refreshRequired: false,
        requireRefresh: mockRequireRefresh,
    };
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

test("saved explanations use persisted parameters for every method without executing a draw", async () => {
    mockExperimentApi.getStats.mockResolvedValueOnce({ success: true, data: { stats: { g: { A: 100 } }, numericFields: ["size"], ppsEligibleFields: ["size"] } });
    const samplingResults = {
        simple: { completed: true, sampleCount: 13, seed: 41, data: [{ id: 1 }] },
        systematic: { completed: true, sampleCount: 13, seed: 42, interval: 100 / 13, randomStart: 2, data: [{ id: 2 }] },
        pps: { completed: true, sampleCount: 15, seed: 43, sizeField: "size", randomStart: .2, data: [{ id: 3 }] },
        stratified: { completed: true, sampleCount: 13, seed: 44, stratifyBy: "g", layers: [{ name: "A", count: 100, sampleCount: 13, ratio: 100 }], data: [{ id: 4 }] },
    };
    mockExperimentContext.experiment = { ...mockExperimentContext.experiment, samplingResults };
    const before = JSON.stringify(samplingResults);
    const view = render(<SamplingExecution onPrev={() => {}} />);
    await waitFor(() => expect(view.getByTestId("student-sampling-pps-sample-size")).toBeTruthy());
    fireEvent.change(view.getByTestId("student-sampling-pps-sample-size"), { target: { value: "999" } });
    fireEvent.change(view.getByTestId("student-sampling-pps-seed"), { target: { value: "999" } });
    for (const method of ["simple", "systematic", "pps", "stratified"] as const) {
        fireEvent.click(view.getByTestId(`student-sampling-${method}-review`));
        const animation = view.getByTestId("mock-sampling-animation");
        expect(animation.dataset.sampleSize).toBe(String(samplingResults[method].sampleCount));
        expect(animation.dataset.seed).toBe(String(samplingResults[method].seed));
        if (method === "pps") expect(animation.dataset.sizeField).toBe("size");
        if (method === "stratified") expect(animation.textContent).toContain("A:100→13");
        fireEvent.click(view.getByText("关闭演示"));
    }
    expect(mockExperimentApi.executeSampling).not.toHaveBeenCalled();
    expect(JSON.stringify(samplingResults)).toBe(before);
});

test("SamplingExecution aborts obsolete stats requests on task changes and unmount", async () => {
    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(1));
    const firstSignal = mockExperimentApi.getStats.mock.calls[0]![1];
    mockExperimentContext.experiment = { ...mockExperimentContext.experiment, taskId: 3 };
    view.rerender(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(2));
    const currentSignal = mockExperimentApi.getStats.mock.calls[1]![1];
    expect(firstSignal?.aborted).toBe(true);
    expect(currentSignal?.aborted).toBe(false);
    view.unmount();
    expect(currentSignal?.aborted).toBe(true);
});

test("compact sampling summary keeps sample size, population, progress and completion requirements", async () => {
    mockExperimentContext.experiment = {
        ...mockExperimentContext.experiment,
        samplingPolicy: { version: 1, methods: { simple: "required", systematic: "disabled", pps: "optional", stratified: "optional" } },
        samplingResults: { simple: { completed: true, sampleCount: 13, data: [] } },
    };
    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(1));
    const summary = view.getByTestId("student-sampling-policy-summary");
    expect(Array.from(summary.querySelectorAll("dd"), node => node.textContent)).toEqual(["13 个单位", "100 个单位", "1 / 3 种方法"]);
    expect(summary.textContent).toContain("至少完成 2 种启用方法");
    expect(summary.textContent).toContain("每次抽样后结果会立即保存");
    expect((view.getByTestId("student-sampling-next") as HTMLButtonElement).disabled).toBe(true);
});

test("stratified configuration stays mounted but hidden when another method is selected", async () => {
    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(1));
    const panel = view.getByTestId("student-sampling-stratified-panel");
    expect(panel.getAttribute("data-force-mount")).toBe("true");
    expect(panel.className).toContain("data-[state=inactive]:hidden");
});

test("SamplingExecution distinguishes a census plan from a smaller saved PPS sample", async () => {
    mockExperimentContext.populationSize = 13;
    mockExperimentContext.experiment = {
        ...mockExperimentContext.experiment,
        samplePlan: { finalSampleSize: 13, confidenceLevel: "95", marginOfError: 5 },
        samplingResults: { pps: { completed: true, sampleCount: 11, sizeField: "size", data: [] } },
    };
    const view = render(<SamplingExecution onPrev={() => undefined} />);
    const notice = await waitFor(() => view.getByTestId("student-sampling-census-notice"));
    expect(notice.textContent).toContain("以各方法实际入样量为准");
    expect(notice.textContent).not.toContain("本次为完整普查");
    expect(notice.textContent).not.toContain("各方法都会抽取全部单位");
});

test("SamplingExecution blocks the stage when sample plan is missing", async () => {
    mockExperimentContext.experiment = {
        id: 88,
        taskId: 2,
        version: 5,
        currentStage: 3,
        samplePlan: null,
        samplingResults: null,
    };

    const view = render(<SamplingExecution onPrev={() => undefined} />);

    await waitFor(() => {
        expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(1);
    });

    expect(view.getByTestId("student-stage-sampling-blocked")).toBeTruthy();
});

test("SamplingExecution marks PPS as unavailable when no numeric size field exists", async () => {
    mockExperimentApi.getStats.mockResolvedValueOnce({
        success: true,
        data: {
            stats: { gender: { 男: 50, 女: 50 } },
            numericFields: [],
            ppsEligibleFields: [],
        },
    });

    const view = render(<SamplingExecution onPrev={() => undefined} />);

    await waitFor(() => {
        expect(view.getByTestId("student-sampling-pps-unavailable")).toBeTruthy();
    });
    expect((view.getByTestId("student-sampling-pps-run") as HTMLButtonElement).disabled).toBe(true);
});

test("SamplingExecution waits for the API result before showing the explanation animation", async () => {
    let resolveRequest: ((value: {
        success: true;
        data: { result: { completed: true; sampleCount: number; seed: number; data: Array<{ id: number }> } };
    }) => void) | undefined;
    mockExperimentApi.executeSampling.mockImplementationOnce(() => new Promise((resolve) => {
        resolveRequest = resolve;
    }));

    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(view.getByTestId("student-sampling-simple-run")).toBeTruthy());

    fireEvent.click(view.getByTestId("student-sampling-simple-run"));
    expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1);
    expect(mockExperimentApi.executeSampling.mock.calls[0]).toEqual([
        2,
        5,
        "simple",
        { sampleSize: 13, seed: undefined },
    ]);
    expect(view.queryByTestId("mock-sampling-animation")).toBeNull();

    resolveRequest?.({
        success: true,
        data: {
            result: {
                completed: true,
                sampleCount: 13,
                seed: 42,
                data: [{ id: 1 }, { id: 2 }],
            },
        },
    });

    await waitFor(() => {
        expect(view.getByTestId("mock-sampling-animation")).toBeTruthy();
    });
    expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1);
});

test("stratified animation uses the authoritative layers returned by the server", async () => {
    mockExperimentApi.getStats.mockResolvedValueOnce({
        success: true,
        data: {
            stats: { group: { A: 60, B: 40 } },
            numericFields: [],
            ppsEligibleFields: [],
        },
    });
    mockExperimentApi.executeSampling.mockResolvedValueOnce({
        success: true,
        data: {
            result: {
                completed: true,
                stratifyBy: "group",
                layers: [
                    { name: "A", count: 61, ratio: 61, sampleCount: 8 },
                    { name: "B", count: 39, ratio: 39, sampleCount: 5 },
                ],
                sampleCount: 13,
                seed: 42,
                data: [{ id: 1 }],
            },
        },
    });

    const view = render(<SamplingExecution onPrev={() => undefined} />);
    const run = await waitFor(() => {
        const button = view.getByTestId("student-sampling-stratified-run") as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        return button;
    });
    fireEvent.click(run);

    const animation = await waitFor(() => view.getByTestId("mock-sampling-animation"));
    expect(mockExperimentApi.executeSampling.mock.calls[0]?.slice(0, 3)).toEqual([2, 5, "stratified"]);
    expect(animation.textContent).toContain("A:61→8；B:39→5");
    expect(animation.textContent).not.toContain("A:60→8");
});

test("SamplingExecution honors disabled methods and the required-method policy", async () => {
    mockExperimentContext.experiment = {
        id: 88,
        taskId: 2,
        version: 5,
        currentStage: 3,
        samplePlan: { finalSampleSize: 13, confidenceLevel: "95", marginOfError: 5 },
        samplingPolicy: {
            version: 1,
            methods: { simple: "required", systematic: "optional", pps: "disabled", stratified: "disabled" },
        },
        samplingResults: {
            simple: { completed: true, sampleCount: 13 },
            systematic: { completed: true, sampleCount: 13, interval: 100 / 13 },
        },
    };
    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalledTimes(1));
    expect(view.queryByTestId("student-sampling-tab-pps")).toBeNull();
    expect(view.queryByTestId("student-sampling-tab-stratified")).toBeNull();
    expect((view.getByTestId("student-sampling-next") as HTMLButtonElement).disabled).toBeFalse();
});

test("SamplingExecution feeds the research target into Neyman allocation", async () => {
    const population = Array.from({ length: 200 }, (_, i) => ({
        group: i < 100 ? "A" : "B",
        constant: 1,
        auxiliary: (i % 2 ? 1 : -1) * (i < 100 ? 10 : 1),
        y: (i < 100 ? 10 : 20) + (i % 2 ? 1 : -1) * Math.sqrt(99 / 100) * (i < 100 ? 1 : 10),
    }));
    const fieldMapping = { stratified: ["group"], numeric: ["constant", "y"] };
    mockExperimentContext.populationSize = 200;
    mockExperimentContext.experiment = {
        ...mockExperimentContext.experiment,
        analysisTarget: { target: { kind: "mean", field: "y" }, inferred: false },
        samplePlan: { finalSampleSize: 30, confidenceLevel: "95", marginOfError: 5 },
    };
    mockExperimentApi.getStats.mockResolvedValueOnce({
        success: true,
        data: {
            stats: buildStratifiedStats(population, fieldMapping),
            numericFields: ["constant", "y"],
            ppsEligibleFields: [],
            stratumNumericStats: buildStratifiedNumericStats(population, fieldMapping),
        },
    });

    const view = render(<SamplingExecution onPrev={() => undefined} />);
    const neyman = await waitFor(() => {
        const button = view.getByRole("button", { name: "奈曼" }) as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        return button;
    });
    fireEvent.click(neyman);
    expect((view.getByRole("spinbutton", { name: "A层样本数" }) as HTMLInputElement).value).toBe("3");
    expect((view.getByRole("spinbutton", { name: "B层样本数" }) as HTMLInputElement).value).toBe("27");
});

test("SamplingExecution reduces stale-stage rejection to one refresh instruction", async () => {
    mockExperimentApi.executeSampling.mockResolvedValueOnce({
        success: false,
        error: { code: "INVALID_STAGE_ORDER", message: "当前不能执行抽样" },
    } as never);
    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

    fireEvent.click(view.getByTestId("student-sampling-simple-run"));

    await waitFor(() => expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1));
    expect(mockRequireRefresh).toHaveBeenCalledTimes(1);
    expect(view.queryByTestId("student-sampling-stale-notice")).toBeNull();
    mockExperimentContext.refreshRequired = true;
    view.rerender(<SamplingExecution onPrev={() => undefined} />);
    const run = view.getByTestId("student-sampling-simple-run") as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    fireEvent.click(run);
    expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1);
});

test("SamplingExecution reports an ordinary sampling failure without recovery state", async () => {
    mockExperimentApi.executeSampling.mockResolvedValueOnce({
        success: false,
        error: { code: "SAMPLING_METHOD_DISABLED", message: "该抽样方法未在本实验模板中启用" },
    } as never);
    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

    fireEvent.click(view.getByTestId("student-sampling-simple-run"));

    await waitFor(() => expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1));
    expect(view.queryByTestId("student-sampling-stale-notice")).toBeNull();
});

test("SamplingExecution sends observedVersion for systematic/pps and requires refresh on VERSION_CONFLICT", async () => {
    mockExperimentApi.getStats.mockResolvedValueOnce({
        success: true,
        data: {
            stats: { g: { A: 50, B: 50 } },
            numericFields: ["size"],
            ppsEligibleFields: ["size"],
        },
    });
    mockExperimentApi.executeSampling.mockResolvedValueOnce({
        success: false,
        error: { code: "VERSION_CONFLICT", message: "实验记录已发生变化，请刷新后重试" },
    } as never);

    const view = render(<SamplingExecution onPrev={() => undefined} />);
    await waitFor(() => expect(mockExperimentApi.getStats).toHaveBeenCalled());

    fireEvent.click(view.getByTestId("student-sampling-systematic-run"));
    await waitFor(() => expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(1));
    expect(mockExperimentApi.executeSampling.mock.calls[0]).toEqual([
        2,
        5,
        "systematic",
        { seed: undefined },
    ]);
    expect(mockRequireRefresh).toHaveBeenCalledTimes(1);

    mockExperimentApi.executeSampling.mockResolvedValueOnce({
        success: true,
        data: { result: { completed: true, sizeField: "size", sampleCount: 13, seed: 7, data: [] } },
    } as never);
    const ppsBtn = await waitFor(() => {
        const btn = view.getByTestId("student-sampling-pps-run") as HTMLButtonElement;
        expect(btn.disabled).toBe(false);
        return btn;
    });
    fireEvent.click(ppsBtn);
    await waitFor(() => expect(mockExperimentApi.executeSampling).toHaveBeenCalledTimes(2));
    expect(mockExperimentApi.executeSampling.mock.calls[1]).toEqual([
        2,
        5,
        "pps",
        { sizeField: "size", sampleSize: 13, seed: undefined },
    ]);
});
