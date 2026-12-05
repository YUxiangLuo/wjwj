import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/StatusBadge";
import { PpsProbabilityExplanation } from "@/components/PpsProbabilityExplanation";
import type { AnalysisTarget } from "@/lib/analysis-target";
import type { SamplingPolicyV1 } from "@/lib/sampling-policy";
import type { MethodKey, SamplingResultsData } from "@/domain/experiment/types";
import { experimentApi } from "../api-client";
import { getSamplingResultCount } from "../experiment/sampling-results";
import { getSamplingAcceptedRange } from "../experiment/sampling-tolerance";
import { formatSystematicInterval, getSystematicInterval } from "../experiment/systematic-sampling";
import { parseOptionalSeed, parseStrictInteger } from "../experiment/useWaveSamplePlanForm";
import { SamplePreviewTable } from "./SamplePreviewTable";
import { StratifiedSamplingTab } from "./StratifiedSamplingTab";

export const WAVE_METHOD_LABELS: Record<MethodKey, string> = {
    simple: "简单随机抽样",
    stratified: "分层抽样",
    pps: "PPS抽样",
    systematic: "系统抽样",
};

interface WaveSamplingWorkbenchProps {
    mode: "pilot" | "formal";
    waveNumber: number;
    targetSampleSize: number;
    populationSize: number;
    taskId?: number;
    observedVersion?: number;
    enabledMethods: MethodKey[];
    completedMethods: MethodKey[];
    effectivePolicy: SamplingPolicyV1;
    activeMethod: MethodKey;
    onActiveMethodChange: (method: MethodKey) => void;
    waveSampling: SamplingResultsData | null;
    ppsSizeField: string;
    onPpsSizeFieldChange: (field: string) => void;
    ppsEligibleFields: string[];
    ppsSampleSizeInput?: string;
    onPpsSampleSizeInputChange?: (val: string) => void;
    populationStats: Record<string, Record<string, number>>;
    numericFields: string[];
    stratumNumericStats: Record<string, Record<string, Record<string, { mean: number; stdDev: number }>>>;
    analysisTarget: AnalysisTarget | null;
    disabled?: boolean;
    primaryRunCallToAction: boolean;
    stageCompleted: boolean;
    refreshRequired: boolean;
    onRefreshRequired: () => void;
    onSamplingCompleted: () => Promise<void>;
}

export function WaveSamplingWorkbench({
    mode,
    waveNumber,
    targetSampleSize,
    populationSize: N,
    taskId,
    observedVersion,
    enabledMethods,
    completedMethods,
    effectivePolicy,
    activeMethod,
    onActiveMethodChange,
    waveSampling,
    ppsSizeField,
    onPpsSizeFieldChange,
    ppsEligibleFields,
    ppsSampleSizeInput = String(targetSampleSize),
    onPpsSampleSizeInputChange,
    populationStats,
    numericFields,
    stratumNumericStats,
    analysisTarget,
    disabled = false,
    primaryRunCallToAction,
    stageCompleted,
    refreshRequired,
    onRefreshRequired,
    onSamplingCompleted,
}: WaveSamplingWorkbenchProps) {
    const [executingMethod, setExecutingMethod] = useState<MethodKey | null>(null);
    const [executionTime, setExecutionTime] = useState<number | null>(null);
    const [samplingSeed, setSamplingSeed] = useState<string>("");

    const ppsSampleSize = mode === "formal" ? parseStrictInteger(ppsSampleSizeInput) : targetSampleSize;
    const ppsAcceptedRange = targetSampleSize > 0 ? getSamplingAcceptedRange(targetSampleSize, N) : null;
    const ppsMin = ppsAcceptedRange?.min ?? 1;
    const ppsMax = ppsAcceptedRange?.max ?? N;
    const isPpsSampleSizeValid = mode === "pilot"
        || (Number.isSafeInteger(ppsSampleSize) && ppsSampleSize >= ppsMin && ppsSampleSize <= ppsMax);
    const systematicInterval = targetSampleSize > 0 ? getSystematicInterval(N, targetSampleSize) : null;

    const handleRunMethod = async (method: Exclude<MethodKey, "stratified">) => {
        if (!taskId || observedVersion === undefined || targetSampleSize <= 0 || disabled || executingMethod || refreshRequired) return;
        const parsedSeed = parseOptionalSeed(samplingSeed);
        if (parsedSeed === null) {
            toast.error("随机种子需为整数");
            return;
        }
        setExecutingMethod(method);
        const start = performance.now();
        try {
            const params =
                method === "simple"
                    ? { sampleSize: targetSampleSize, seed: parsedSeed }
                    : method === "systematic"
                        ? { seed: parsedSeed }
                        : { sizeField: ppsSizeField, sampleSize: ppsSampleSize, seed: parsedSeed };
            const res = await experimentApi.executeSampling(taskId, observedVersion, method, params);
            if (res.success) {
                setExecutionTime(Math.round(performance.now() - start));
                await onSamplingCompleted();
                if (mode === "pilot") {
                    toast.success(`首轮${WAVE_METHOD_LABELS[method]}名单已抽取（${targetSampleSize} 份）`);
                } else {
                    toast.success(`正式轮${WAVE_METHOD_LABELS[method]}已执行保存`);
                }
            } else if (res.error?.code === "VERSION_CONFLICT" || res.error?.code === "INVALID_STAGE_ORDER") {
                onRefreshRequired();
            } else {
                toast.error(res.error?.message ?? "抽样执行失败");
            }
        } finally {
            setExecutingMethod(null);
        }
    };

    const isPilot = mode === "pilot";

    return (
        <Tabs value={activeMethod} onValueChange={(v) => onActiveMethodChange(v as MethodKey)} className="space-y-4">
            <TabsList
                variant="segmented"
                className={isPilot ? "h-auto flex-wrap gap-1" : "flex h-auto w-full flex-wrap gap-1"}
            >
                {enabledMethods.map((method) => {
                    const done = completedMethods.includes(method);
                    const req = effectivePolicy.methods[method];
                    return (
                        <TabsTrigger
                            key={method}
                            value={method}
                            data-testid={isPilot ? `student-pilot-tab-${method}` : `student-refinement-method-${method}`}
                            className={isPilot ? "gap-1.5 px-3.5 py-2 text-label" : "flex-1 gap-2 py-2.5 text-label"}
                        >
                            <span>{WAVE_METHOD_LABELS[method]}</span>
                            {!isPilot && (
                                <StatusBadge intent={req === "required" ? "primary" : "neutral"}>
                                    {req === "required" ? "必做" : "选做"}
                                </StatusBadge>
                            )}
                            {done && <CheckCircle2 className={isPilot ? "h-3.5 w-3.5 text-success" : "h-4 w-4 text-success"} />}
                        </TabsTrigger>
                    );
                })}
            </TabsList>

            {(["simple", "systematic", "pps"] as const)
                .filter((m) => enabledMethods.includes(m))
                .map((method) => {
                    const currentRes = waveSampling?.[method];
                    const done = completedMethods.includes(method);
                    const controlsAndPreview = (
                        <>
                            <div className="flex flex-wrap items-end justify-between gap-4 rounded-surface bg-muted p-4">
                                <div className="flex flex-wrap items-end gap-4">
                                    {method === "pps" && (
                                        <>
                                            <div className="space-y-1.5">
                                                <Label className="text-meta">{isPilot ? "规模辅助变量" : "规模变量"}</Label>
                                                <Select value={ppsSizeField} onValueChange={onPpsSizeFieldChange}>
                                                    <SelectTrigger
                                                        aria-label={isPilot ? "选择PPS规模变量" : "选择正式轮PPS规模变量"}
                                                        data-testid={isPilot ? undefined : "student-sampling-pps-size-field"}
                                                        className="w-48 bg-card"
                                                    >
                                                        <SelectValue placeholder="选择规模字段" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {ppsEligibleFields.map((f) => (
                                                            <SelectItem key={f} value={f}>{f}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            {!isPilot && onPpsSampleSizeInputChange && (
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="formal-pps-n" className="text-meta">
                                                        抽取数量（{ppsMin}–{ppsMax}）
                                                    </Label>
                                                    <Input
                                                        id="formal-pps-n"
                                                        type="number"
                                                        min={ppsMin}
                                                        max={ppsMax}
                                                        value={ppsSampleSizeInput}
                                                        aria-invalid={!isPpsSampleSizeValid || undefined}
                                                        onChange={(e) => onPpsSampleSizeInputChange(e.target.value)}
                                                        data-testid="student-sampling-pps-sample-size"
                                                        className="h-9 w-28 bg-card font-mono"
                                                    />
                                                </div>
                                            )}
                                        </>
                                    )}
                                    {isPilot && method === "systematic" && (
                                        <div className="space-y-1.5">
                                            <Label className="text-meta">抽样间距 K = N/n</Label>
                                            <div className="flex h-9 items-center rounded-control border border-border bg-card px-3 font-mono text-label">
                                                {formatSystematicInterval(systematicInterval)}
                                            </div>
                                        </div>
                                    )}
                                    <div className="space-y-1.5">
                                        <Label htmlFor={`${mode}-seed-${method}`} className="text-meta">
                                            {isPilot ? "随机种子（可选，留空自动随机）" : "随机种子（可选）"}
                                        </Label>
                                        <Input
                                            id={`${mode}-seed-${method}`}
                                            type="number"
                                            placeholder={isPilot ? "可选整数种子" : "留空随机"}
                                            value={samplingSeed}
                                            onChange={(e) => setSamplingSeed(e.target.value)}
                                            className={isPilot ? "h-9 w-40 bg-card" : "h-9 w-36 bg-card"}
                                        />
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant={
                                        done
                                            ? "outline"
                                            : primaryRunCallToAction
                                                ? "default"
                                                : stageCompleted
                                                    ? "outline"
                                                    : "secondary"
                                    }
                                    onClick={() => void handleRunMethod(method)}
                                    disabled={
                                        disabled
                                        || executingMethod !== null
                                        || refreshRequired
                                        || (method === "pps" && (!ppsSizeField || !isPpsSampleSizeValid))
                                    }
                                    data-testid={isPilot ? `student-pilot-sample-${method}` : `student-sampling-${method}-run`}
                                    className="px-5"
                                >
                                    {executingMethod === method ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <Play className="h-4 w-4" />
                                    )}
                                    {done
                                        ? isPilot
                                            ? `重新抽取${WAVE_METHOD_LABELS[method]}`
                                            : `重新执行${WAVE_METHOD_LABELS[method]}`
                                        : `执行${WAVE_METHOD_LABELS[method]}`}
                                </Button>
                            </div>

                            {!isPilot && method === "pps" && <PpsProbabilityExplanation result={waveSampling?.pps ?? null} />}

                            {done && currentRes && (
                                <div className="space-y-3">
                                    {isPilot && (
                                        <p className="text-meta text-success font-medium">
                                            已成功抽取 {getSamplingResultCount(method, currentRes)} 名试投受访者
                                            {executionTime !== null ? `（耗时 ${executionTime} ms）` : ""}。
                                        </p>
                                    )}
                                    <div className="h-[260px] overflow-hidden rounded-control border border-border">
                                        <SamplePreviewTable
                                            priorityField={analysisTarget?.field}
                                            data={(currentRes.data ?? []) as Array<Record<string, unknown>>}
                                            total={getSamplingResultCount(method, currentRes)}
                                        />
                                    </div>
                                </div>
                            )}
                        </>
                    );

                    return (
                        <TabsContent key={method} value={method} className="space-y-4">
                            {isPilot ? (
                                controlsAndPreview
                            ) : (
                                <Card variant="elevated">
                                    <CardHeader className="pb-3">
                                        <CardTitle className="text-subheading text-foreground">{WAVE_METHOD_LABELS[method]}</CardTitle>
                                        <CardDescription>
                                            {method === "simple"
                                                ? `从总体 N=${N} 中等概率无放回抽取 ${targetSampleSize} 个受访单元作为比较基准。`
                                                : method === "systematic"
                                                    ? `按间距 K=${formatSystematicInterval(systematicInterval)} 等距抽取 ${targetSampleSize} 个单元（注意检查周末/门店周期性共振风险）。`
                                                    : "按规模辅助变量成比例分配入样概率（πps），适合门店客单量或企业规模差异悬殊的商业总体。"}
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        {controlsAndPreview}
                                    </CardContent>
                                </Card>
                            )}
                        </TabsContent>
                    );
                })}

            {enabledMethods.includes("stratified") && (
                <TabsContent
                    value="stratified"
                    forceMount={isPilot ? undefined : true}
                    className={isPilot ? undefined : "data-[state=inactive]:hidden"}
                >
                    <StratifiedSamplingTab
                        key={isPilot ? undefined : `wave-${waveNumber}-n-${targetSampleSize}-${Boolean(waveSampling?.stratified?.completed)}`}
                        n={targetSampleSize}
                        N={N}
                        taskId={taskId}
                        observedVersion={observedVersion}
                        populationStats={populationStats}
                        numericFields={numericFields}
                        analysisTarget={analysisTarget}
                        stratumNumericStats={stratumNumericStats}
                        initialResult={waveSampling?.stratified ?? null}
                        executing={executingMethod}
                        setExecuting={setExecutingMethod}
                        onResult={() => { void onSamplingCompleted(); }}
                        onAnimate={() => undefined}
                        buildSavePayload={() => undefined}
                        executionTime={executionTime}
                        setExecutionTime={setExecutionTime}
                        refreshRequired={refreshRequired}
                        onRefreshRequired={onRefreshRequired}
                        disabled={disabled}
                        runButtonVariant={
                            isPilot
                                ? primaryRunCallToAction ? "default" : stageCompleted ? "outline" : "secondary"
                                : activeMethod === "stratified" && primaryRunCallToAction ? "default" : stageCompleted ? "outline" : "secondary"
                        }
                    />
                </TabsContent>
            )}
        </Tabs>
    );
}
