import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
    AlertCircle, ArrowRight, Calculator, CheckCircle2, ChevronLeft,
    Coins, Loader2, RefreshCw, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { StageActions } from "../../components/StageActions";
import { WaveSamplingWorkbench } from "../../components/WaveSamplingWorkbench";
import { useExperiment } from "../ExperimentLayout";
import { experimentApi } from "../../api-client";
import type { MethodKey, SamplePlanData, SamplingResultsData } from "@/domain/experiment/types";
import { resolveFieldworkConfig } from "@/domain/fieldwork";
import { finitePopulationS2ToSigma2 } from "../../experiment/sample-plan";
import { clearExperimentStageDrafts } from "../../experiment/experiment-draft";
import { pickDefaultPpsSizeField } from "../../experiment/pps-size-field";
import {
    parseOptionalSeed,
    parseStrictNumber,
    useWaveSamplePlanForm,
} from "../../experiment/useWaveSamplePlanForm";
import { isCompletedSamplingResult, resolveSamplingPolicy, SAMPLING_METHODS } from "@/lib/sampling-policy";
import { formatStatistic } from "@/utils/statistic-format";
import { PilotDispatchCard, PilotReadinessSidebar } from "./pilot/PilotDispatchAndChecklist";

export function PilotWaveStage({ onPrev }: { onPrev: () => void }) {
    const {
        experiment,
        populationSize: N,
        completeStage,
        updateExperiment,
        reloadExperiment,
        refreshRequired,
        requireRefresh,
    } = useExperiment();

    const taskId = experiment?.taskId;
    const analysisTarget = experiment?.analysisTarget?.target ?? null;
    const estimationType: "mean" | "proportion" = analysisTarget?.kind === "mean" ? "mean" : "proportion";
    const samplingPolicy = resolveSamplingPolicy(experiment?.samplingPolicy);
    const fieldworkConfig = resolveFieldworkConfig(experiment?.fieldworkConfig);

    const wave1 = useMemo(
        () => experiment?.waves?.find((w) => w.waveNumber === 1) ?? null,
        [experiment?.waves],
    );
    const savedPlan = wave1?.samplePlan ?? experiment?.samplePlan ?? null;
    const waveSampling = (wave1?.samplingResults ?? experiment?.samplingResults ?? null) as SamplingResultsData | null;

    const [statsLoading, setStatsLoading] = useState(true);
    const [statsError, setStatsError] = useState("");
    const [statsReloadKey, setStatsReloadKey] = useState(0);
    const [populationVariance, setPopulationVariance] = useState<number | null>(null);
    const [populationStats, setPopulationStats] = useState<Record<string, Record<string, number>>>({});
    const [numericFields, setNumericFields] = useState<string[]>([]);
    const [ppsEligibleFields, setPpsEligibleFields] = useState<string[]>([]);
    const [stratumNumericStats, setStratumNumericStats] = useState<Record<string, Record<string, Record<string, { mean: number; stdDev: number }>>>>({});

    const [confidenceLevel, setConfidenceLevel] = useState<string>(savedPlan?.confidenceLevel ?? "95");
    const [marginOfErrorInput, setMarginOfErrorInput] = useState<string>(
        String(savedPlan?.marginOfError ?? (estimationType === "mean" ? 3 : 8)),
    );
    const [varianceSource, setVarianceSource] = useState<"prior_estimate" | "population">(
        savedPlan?.varianceSource === "population" ? "population" : "prior_estimate",
    );
    const priorStdDevEditedRef = useRef(false);
    const [priorStdDevInput, setPriorStdDevInput] = useState<string>(() => {
        if (savedPlan?.populationVariance && savedPlan.populationVariance > 0) {
            const sd = Math.sqrt(savedPlan.populationVariance);
            return String(sd >= 1 ? Number(sd.toFixed(4)) : Number(sd.toPrecision(6)));
        }
        return "12";
    });
    const [designEffectInput, setDesignEffectInput] = useState<string>(String(savedPlan?.designEffect ?? 1));
    const [nonResponsePctInput, setNonResponsePctInput] = useState<string>(
        String(savedPlan ? Math.round(savedPlan.nonResponseRate * 100) : 10),
    );
    const [customFinalSizeInput, setCustomFinalSizeInput] = useState<string | null>(
        savedPlan?.finalSampleSize != null ? String(savedPlan.finalSampleSize) : null,
    );
    const [savingPlan, setSavingPlan] = useState(false);

    const priorStdDev = parseStrictNumber(priorStdDevInput);

    const enabledMethods = useMemo(
        () => SAMPLING_METHODS.filter((m) => samplingPolicy.methods[m] !== "disabled"),
        [samplingPolicy],
    );
    const [activeMethod, setActiveMethod] = useState<MethodKey>(() => enabledMethods[0] ?? "simple");
    useEffect(() => {
        if (enabledMethods.length > 0 && !enabledMethods.includes(activeMethod)) {
            setActiveMethod(enabledMethods[0]!);
        }
    }, [enabledMethods, activeMethod]);
    const [ppsSizeField, setPpsSizeField] = useState<string>(waveSampling?.pps?.sizeField ?? "");
    const [dispatchSeed, setDispatchSeed] = useState<string>("");
    const [dispatching, setDispatching] = useState(false);
    const [completing, setCompleting] = useState(false);
    const [hasDispatchedInSession, setHasDispatchedInSession] = useState(false);
    useEffect(() => {
        setHasDispatchedInSession(false);
    }, [experiment?.id]);

    useEffect(() => {
        if (!taskId) return;
        let active = true;
        const controller = new AbortController();
        setStatsLoading(true);
        setStatsError("");
        void experimentApi.getStats(taskId, controller.signal).then((res) => {
            if (!active) return;
            if (!res.success || !res.data) {
                setStatsError(res.error?.message ?? "抽样框统计信息加载失败");
                setStatsLoading(false);
                return;
            }
            setPopulationStats(res.data.stats ?? {});
            setStratumNumericStats(res.data.stratumNumericStats ?? {});
            setNumericFields(res.data.numericFields ?? []);
            const targetField = experiment?.analysisTarget?.inferred ? undefined : analysisTarget?.field;
            const eligible = (res.data.ppsEligibleFields ?? []).filter((f) => f !== targetField);
            setPpsEligibleFields(eligible);
            if (eligible.length > 0 && !ppsSizeField) {
                setPpsSizeField(pickDefaultPpsSizeField(eligible));
            }
            if (estimationType === "mean" && analysisTarget?.field) {
                const stat = res.data.populationNumericStats?.[analysisTarget.field];
                const sigma2 = stat ? finitePopulationS2ToSigma2(stat.variance, stat.count) : null;
                if (sigma2 != null && sigma2 > 0) {
                    setPopulationVariance(sigma2);
                    if (!savedPlan?.populationVariance && !priorStdDevEditedRef.current) {
                        setPriorStdDevInput(String(Number(Math.max(1, Math.sqrt(sigma2) * 0.8).toFixed(1))));
                    }
                }
            }
            setStatsLoading(false);
        }).catch(() => {
            if (active) {
                setStatsError("抽样框统计信息加载失败，请重试");
                setStatsLoading(false);
            }
        });
        return () => {
            active = false;
            controller.abort();
        };
    }, [taskId, statsReloadKey, estimationType, analysisTarget?.field, experiment?.analysisTarget?.inferred]);

    const activeVariance = useMemo<number | null | undefined>(() => {
        if (estimationType !== "mean") return undefined;
        if (varianceSource === "population") {
            return populationVariance && populationVariance > 0 ? populationVariance : null;
        }
        if (!Number.isFinite(priorStdDev) || priorStdDev <= 0) return null;
        const squared = priorStdDev * priorStdDev;
        return Number.isFinite(squared) && squared > 0 ? squared : null;
    }, [estimationType, varianceSource, populationVariance, priorStdDev]);

    const varianceValidationError = useMemo(() => {
        if (estimationType !== "mean") return null;
        if (varianceSource === "prior_estimate" && (activeVariance == null || activeVariance <= 0)) {
            return "经验先验标准差 σ₀ 必须为大于 0 的有限数值";
        }
        if (varianceSource === "population" && (activeVariance == null || activeVariance <= 0)) {
            return statsLoading ? null : "当前抽样框总体方差不可用，请切换为经验先验标准差";
        }
        return null;
    }, [estimationType, varianceSource, activeVariance, statsLoading]);

    const {
        marginOfError,
        designEffect,
        nonResponsePct,
        safeNrrFraction,
        bounds,
        stepDetails,
        recommendedSize,
        effectiveFinalSize,
        isFinalSizeValid,
        planValidationError,
    } = useWaveSamplePlanForm({
        mode: "pilot",
        estimationType,
        confidenceLevel,
        marginOfErrorInput,
        designEffectInput,
        nonResponsePctInput,
        customFinalSizeInput,
        populationSize: N,
        activeVariance,
        varianceValidationError,
    });

    const displaySizeForCost = isFinalSizeValid ? effectiveFinalSize : recommendedSize;
    const expectedCompletes = Math.round(displaySizeForCost * (1 - safeNrrFraction));
    const estimatedPilotCost =
        displaySizeForCost * fieldworkConfig.contactCostPerUnit
        + expectedCompletes * fieldworkConfig.incentiveCostPerComplete;
    const estimatedUnitCost = expectedCompletes > 0 ? estimatedPilotCost / expectedCompletes : null;

    const buildPlanPayload = useCallback((): SamplePlanData => ({
        estimationType,
        confidenceLevel,
        marginOfError,
        ...(estimationType === "mean" && activeVariance ? {
            populationVariance: activeVariance,
            varianceSource,
        } : {}),
        designEffect,
        nonResponseRate: safeNrrFraction,
        recommendedSize,
        finalSampleSize: effectiveFinalSize,
    }), [estimationType, confidenceLevel, marginOfError, activeVariance, varianceSource, designEffect, safeNrrFraction, recommendedSize, effectiveFinalSize]);

    const handleSavePilotPlan = async () => {
        if (!taskId || !experiment || refreshRequired || planValidationError !== null) {
            if (planValidationError) toast.error(planValidationError);
            return;
        }
        setSavingPlan(true);
        try {
            const payload = buildPlanPayload();
            const res = await experimentApi.saveWavePlan(taskId, experiment.version, payload);
            if (res.success && res.data) {
                clearExperimentStageDrafts(res.data.id, [2]);
                updateExperiment(res.data);
                setCustomFinalSizeInput(String(res.data.samplePlan?.finalSampleSize ?? payload.finalSampleSize));
                toast.success("首轮试投样本量方案已保存");
            } else if (res.error?.code === "VERSION_CONFLICT") {
                requireRefresh();
            } else {
                toast.error(res.error?.message ?? "保存试投方案失败");
            }
        } finally {
            setSavingPlan(false);
        }
    };

    const planSavedSize = savedPlan?.finalSampleSize ?? 0;
    const hasSavedPlan = planSavedSize >= 1;
    const isPlanDirty = useMemo(() => {
        if (!savedPlan || planValidationError !== null) return false;
        return savedPlan.finalSampleSize !== effectiveFinalSize
            || savedPlan.confidenceLevel !== confidenceLevel
            || Math.abs(savedPlan.marginOfError - marginOfError) > 1e-6
            || Math.abs(savedPlan.designEffect - designEffect) > 1e-6
            || Math.abs(savedPlan.nonResponseRate - safeNrrFraction) > 1e-6
            || (estimationType === "mean" && (
                (savedPlan.varianceSource ?? "prior_estimate") !== varianceSource
                || (activeVariance != null && savedPlan.populationVariance != null && Math.abs(savedPlan.populationVariance - activeVariance) > 1e-3)
            ));
    }, [savedPlan, planValidationError, effectiveFinalSize, confidenceLevel, marginOfError, designEffect, safeNrrFraction, estimationType, varianceSource, activeVariance]);

    const completedPilotMethods = useMemo(
        () => enabledMethods.filter((m) => isCompletedSamplingResult(waveSampling?.[m])),
        [enabledMethods, waveSampling],
    );

    const handleDispatchPilot = async () => {
        if (!taskId || !experiment || completedPilotMethods.length === 0 || dispatching || refreshRequired) return;
        const parsedSeed = parseOptionalSeed(dispatchSeed);
        if (parsedSeed === null) {
            toast.error("发放随机种子需为整数");
            return;
        }
        setDispatching(true);
        try {
            const res = await experimentApi.dispatchFieldwork(taskId, experiment.version, parsedSeed);
            if (res.success && res.data) {
                setHasDispatchedInSession(true);
                updateExperiment(res.data);
                toast.success("首轮试投问卷已发放并完成虚拟受访者回收！");
            } else if (res.error?.code === "VERSION_CONFLICT") {
                requireRefresh();
            } else {
                toast.error(res.error?.message ?? "问卷发放模拟失败");
            }
        } finally {
            setDispatching(false);
        }
    };

    const anyPilotMethodDispatched = useMemo(
        () => Object.keys(wave1?.diagnostics ?? {}).length > 0 || Object.keys(wave1?.fieldwork?.methods ?? {}).length > 0,
        [wave1?.diagnostics, wave1?.fieldwork?.methods],
    );
    const allPilotMethodsDispatched = useMemo(
        () => completedPilotMethods.length > 0 && completedPilotMethods.every((m) => Boolean(wave1?.diagnostics?.[m])),
        [completedPilotMethods, wave1?.diagnostics],
    );
    const hasEverDispatchedPilot = anyPilotMethodDispatched || hasDispatchedInSession;
    const hasStalePilotSampling = completedPilotMethods.length > 0 && !allPilotMethodsDispatched && hasEverDispatchedPilot;
    const dispatchedDiagMethod = useMemo(() => {
        if (completedPilotMethods.includes(activeMethod) && wave1?.diagnostics?.[activeMethod]) {
            return activeMethod;
        }
        return completedPilotMethods.find((m) => Boolean(wave1?.diagnostics?.[m])) ?? null;
    }, [activeMethod, completedPilotMethods, wave1?.diagnostics]);
    const pilotDiag = dispatchedDiagMethod ? wave1?.diagnostics?.[dispatchedDiagMethod] ?? null : null;
    const canCompletePilot = hasSavedPlan && planValidationError === null && !isPlanDirty && allPilotMethodsDispatched;
    const needsStep1Save = !hasSavedPlan || isPlanDirty;
    const needsStep2Sample = !needsStep1Save && completedPilotMethods.length === 0;
    const needsStep3Dispatch = !needsStep1Save && completedPilotMethods.length > 0 && !allPilotMethodsDispatched;

    const handleCompleteStage = async () => {
        if (!canCompletePilot || !savedPlan || completing || refreshRequired) return;
        setCompleting(true);
        try {
            await completeStage(2, { samplePlan: savedPlan });
        } finally {
            setCompleting(false);
        }
    };

    const practicalPilotTarget = N > 50
        ? Math.min(bounds.max, 30, Math.floor(N * 0.4))
        : null;
    const showPracticalPilotShortcut = isFinalSizeValid
        && practicalPilotTarget !== null
        && practicalPilotTarget >= 20
        && effectiveFinalSize < 20;
    const pilotStageHint = planValidationError
        ? `步骤 1 参数有误：${planValidationError}`
        : !hasSavedPlan
            ? "请先在「步骤 1」保存首轮试投样本量方案。"
            : isPlanDirty
                ? "步骤 1 样本量参数已修改但尚未保存，请点击「更新首轮样本量方案」后再继续。"
                : completedPilotMethods.length === 0
                    ? "请继续在「步骤 2」抽取至少一种首轮试投受访者名单。"
                    : !allPilotMethodsDispatched
                        ? hasStalePilotSampling
                            ? "受访者名单已更新，请在「步骤 3」重新发放问卷同步回收数据。"
                            : "名单已就绪，请在「步骤 3」点击「发放首轮试投问卷」完成模拟回收。"
                        : "首轮试投三步闭环已完成，可进入阶段三开展废卷质检与偏差诊断。";

    return (
        <div className="space-y-6" data-testid="student-stage-pilot-wave">
            {statsError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-surface border border-destructive-border bg-destructive-muted p-4 text-label text-destructive">
                    <span>{statsError}</span>
                    <Button variant="outline" size="sm" onClick={() => setStatsReloadKey((k) => k + 1)}>
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        重试加载
                    </Button>
                </div>
            )}

            <div className="grid grid-cols-[minmax(0,1fr)_19.5rem] items-start gap-5">
                <div className="min-w-0 space-y-5">
                    {/* Step 1: Pilot Sample Size & Reference Cost */}
                    <Card variant="elevated" data-testid="student-pilot-plan-card">
                        <CardHeader className="border-b border-border pb-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <CardTitle className="flex items-center gap-2 text-section-title text-foreground">
                                        <Calculator className="h-5 w-5 text-primary" />
                                        步骤 1 · 首轮试投样本量与经费评估（Wave 1）
                                    </CardTitle>
                                    <CardDescription className="mt-1">
                                        正式大规模调研前，通常缺乏真实的拒访率与客群方差参数。请基于经验假设确定首轮试投发放规模。
                                    </CardDescription>
                                </div>
                                {hasSavedPlan && !isPlanDirty ? (
                                    <StatusBadge intent="success">已锁定试投量 {planSavedSize} 份</StatusBadge>
                                ) : hasSavedPlan && isPlanDirty ? (
                                    <StatusBadge intent="warning">参数已改待重新保存</StatusBadge>
                                ) : (
                                    <StatusBadge intent="neutral">待保存试投方案</StatusBadge>
                                )}
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-5 pt-5">
                            <div className="grid grid-cols-3 items-end gap-4">
                                <div className="min-w-0 space-y-2">
                                    <Label className="text-foreground">置信水平 (1 - α)</Label>
                                    <Select
                                        value={confidenceLevel}
                                        onValueChange={(v) => {
                                            setConfidenceLevel(v);
                                            setCustomFinalSizeInput(null);
                                        }}
                                    >
                                        <SelectTrigger aria-label="选择试投置信水平" className="w-full min-w-0 bg-card [&>span]:truncate">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="90">90% (Z = 1.645)</SelectItem>
                                            <SelectItem value="95">95% (Z = 1.960)</SelectItem>
                                            <SelectItem value="99">99% (Z = 2.576)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="pilot-margin-error" className="text-foreground">
                                        {estimationType === "mean" ? "试投允许绝对误差 e" : "试投允许比例误差 E (1%–10%)"}
                                    </Label>
                                    <Input
                                        id="pilot-margin-error"
                                        type="number"
                                        min={estimationType === "proportion" ? 1 : 0.1}
                                        max={estimationType === "proportion" ? 10 : undefined}
                                        step={0.5}
                                        value={marginOfErrorInput}
                                        aria-invalid={!Number.isFinite(marginOfError) || marginOfError <= 0 || (estimationType === "proportion" && (marginOfError < 1 || marginOfError > 10)) || undefined}
                                        onChange={(e) => {
                                            setMarginOfErrorInput(e.target.value);
                                            setCustomFinalSizeInput(null);
                                        }}
                                        className="bg-card tabular-nums"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="pilot-nrr-input" className="text-foreground">
                                        先验预估无回答率 (%)
                                    </Label>
                                    <Input
                                        id="pilot-nrr-input"
                                        type="number"
                                        min={0}
                                        max={50}
                                        step={1}
                                        value={nonResponsePctInput}
                                        aria-invalid={!Number.isFinite(nonResponsePct) || nonResponsePct < 0 || nonResponsePct > 50 || undefined}
                                        onChange={(e) => {
                                            setNonResponsePctInput(e.target.value);
                                            setCustomFinalSizeInput(null);
                                        }}
                                        className="bg-card tabular-nums"
                                    />
                                </div>
                            </div>

                            {estimationType === "mean" && (
                                <div className="space-y-3 rounded-surface bg-muted p-4">
                                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-end gap-4" data-testid="student-pilot-variance-grid">
                                        <div className="min-w-0 space-y-2">
                                            <Label className="text-foreground">均值规划的先验离散度来源</Label>
                                            <Select
                                                value={varianceSource}
                                                onValueChange={(v) => {
                                                    setVarianceSource(v as "prior_estimate" | "population");
                                                    setCustomFinalSizeInput(null);
                                                }}
                                            >
                                                <SelectTrigger aria-label="选择方差来源" className="w-full min-w-0 bg-card [&>span]:truncate">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="prior_estimate">经验先验标准差 σ₀（试投推荐）</SelectItem>
                                                    <SelectItem value="population" disabled={!populationVariance}>
                                                        抽样框总体方差 σ²（教学参考）
                                                    </SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        {varianceSource === "prior_estimate" ? (
                                            <div className="min-w-0 space-y-2">
                                                <Label htmlFor="pilot-prior-sd" className="text-foreground">
                                                    先验标准差 σ₀（σ₀² = {Number.isFinite(priorStdDev) && priorStdDev > 0 ? formatStatistic(priorStdDev * priorStdDev, 1) : "—"}）
                                                </Label>
                                                <Input
                                                    id="pilot-prior-sd"
                                                    type="number"
                                                    min={0}
                                                    step="any"
                                                    value={priorStdDevInput}
                                                    aria-invalid={!Number.isFinite(priorStdDev) || priorStdDev <= 0 || undefined}
                                                    onChange={(e) => {
                                                        priorStdDevEditedRef.current = true;
                                                        setPriorStdDevInput(e.target.value);
                                                        setCustomFinalSizeInput(null);
                                                    }}
                                                    className="bg-card tabular-nums"
                                                />
                                            </div>
                                        ) : (
                                            <div className="min-w-0 space-y-2">
                                                <Label className="text-foreground">抽样框已知总体方差 σ²（及标准差 σ）</Label>
                                                <div className="flex h-9 items-center rounded-control border border-border bg-card px-3 font-mono text-meta tabular-nums text-foreground">
                                                    {populationVariance
                                                        ? `σ² = ${formatStatistic(populationVariance, 2)}（σ = ${formatStatistic(Math.sqrt(populationVariance), 2)}）`
                                                        : "加载中…"}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-meta leading-relaxed text-muted-foreground">
                                        概念提示：标准差 σ₀ 与目标指标同量纲（更容易按业务直觉估计波动幅度），样本量公式自动取平方 σ₀² 作为先验方差；首轮试投回收后可在阶段四直接代入实测样本方差 s² 重算正式轮样本量。
                                    </p>
                                </div>
                            )}

                            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-4 rounded-surface bg-muted p-4">
                                <div className="space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-muted-foreground">
                                        <span>公式四步推导（{stepDetails.formulaLabel}）</span>
                                        <span className="font-mono tabular-nums text-foreground">
                                            n₀={stepDetails.n0} → FPC={stepDetails.n2} → 推荐邀约 {recommendedSize} 份
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Label htmlFor="pilot-final-size" className="shrink-0 text-label font-medium text-foreground">
                                            首轮试投发放量：
                                        </Label>
                                        <Input
                                            id="pilot-final-size"
                                            type="number"
                                            min={bounds.min}
                                            max={bounds.max}
                                            value={customFinalSizeInput ?? String(recommendedSize)}
                                            aria-invalid={!isFinalSizeValid || undefined}
                                            onChange={(e) => setCustomFinalSizeInput(e.target.value)}
                                            data-testid="student-pilot-final-size"
                                            className="h-9 w-28 bg-card font-mono font-medium tabular-nums"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setCustomFinalSizeInput(null)}
                                            className="bg-card text-meta"
                                        >
                                            设为推荐值 {recommendedSize}
                                        </Button>
                                        {showPracticalPilotShortcut && (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                onClick={() => setCustomFinalSizeInput(String(practicalPilotTarget))}
                                                className="text-meta"
                                            >
                                                设为稳健试投量 {practicalPilotTarget}
                                            </Button>
                                        )}
                                    </div>
                                    <p className="text-meta text-muted-foreground">
                                        允许范围：{bounds.min} – {bounds.max.toLocaleString()} 份（总体 N = {N.toLocaleString()}）
                                    </p>
                                    {showPracticalPilotShortcut && (
                                        <p className="text-meta leading-relaxed text-muted-foreground">
                                            实务提示：当前试投仅 {effectiveFinalSize} 份，扣除拒访与废卷后有效样本可能偏少；实务中常投放 {practicalPilotTarget} 份左右以稳健探底各层应答率。
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-col justify-between rounded-control border border-auxiliary-border bg-auxiliary-muted p-3.5" data-testid="student-pilot-cost-tile">
                                    <div className="flex items-center justify-between gap-2 text-meta font-medium text-auxiliary-strong">
                                        <span className="flex items-center gap-1.5">
                                            <Coins className="h-4 w-4 text-auxiliary-strong" aria-hidden="true" />
                                            首轮参考调研经费估算
                                        </span>
                                        <span className="text-section-title font-semibold tabular-nums text-auxiliary-strong">¥{formatStatistic(estimatedPilotCost, 0)}</span>
                                    </div>
                                    <p className="mt-1 text-meta text-muted-foreground tabular-nums">
                                        触达 ¥{fieldworkConfig.contactCostPerUnit}×{displaySizeForCost} + 预期完答礼金 ¥{fieldworkConfig.incentiveCostPerComplete}×{expectedCompletes}
                                        {estimatedUnitCost !== null ? `（单份预期有效成本 ¥${formatStatistic(estimatedUnitCost, 1)}）` : ""}
                                    </p>
                                </div>
                            </div>

                            {planValidationError && (
                                <p role="alert" data-testid="student-pilot-plan-error" className="text-meta font-medium text-destructive">
                                    {planValidationError}
                                </p>
                            )}
                            {!planValidationError && isPlanDirty && (
                                <p role="status" className="text-meta text-warning">
                                    您已修改首轮样本量参数，请点击右侧「更新首轮样本量方案」使新方案生效。
                                </p>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div className="flex items-center gap-2 text-meta text-muted-foreground">
                                    <Label htmlFor="pilot-deff" className="text-meta">设计效应 deff：</Label>
                                    <Input
                                        id="pilot-deff"
                                        type="number"
                                        step={0.1}
                                        min={0.5}
                                        max={5}
                                        value={designEffectInput}
                                        aria-invalid={!Number.isFinite(designEffect) || designEffect < 0.5 || designEffect > 5 || undefined}
                                        onChange={(e) => {
                                            setDesignEffectInput(e.target.value);
                                            setCustomFinalSizeInput(null);
                                        }}
                                        className="h-8 w-20 bg-card text-center font-mono text-meta"
                                    />
                                </div>
                                <Button
                                    type="button"
                                    variant={needsStep1Save ? "default" : "outline"}
                                    onClick={() => void handleSavePilotPlan()}
                                    disabled={savingPlan || planValidationError !== null || statsLoading || refreshRequired}
                                    data-testid="student-pilot-save-plan"
                                    className="px-5"
                                >
                                    {savingPlan ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                                    {hasSavedPlan ? "更新首轮样本量方案" : "保存首轮样本量方案"}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Step 2: Pilot Respondent Sampling */}
                    <Card variant="elevated" data-testid="student-pilot-sampling-card">
                        <CardHeader className="border-b border-border pb-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <CardTitle className="flex items-center gap-2 text-section-title text-foreground">
                                        <Users className="h-5 w-5 text-primary" />
                                        步骤 2 · 抽取首轮试投受访者名单
                                    </CardTitle>
                                    <CardDescription className="mt-1">
                                        试投轮通常可先采用简单随机抽样快速探底，也可尝试其他启用方法抽取 {hasSavedPlan ? `${planSavedSize} 份` : "目标数量"} 受访者名单。
                                    </CardDescription>
                                </div>
                                {completedPilotMethods.length > 0 ? (
                                    <StatusBadge intent="success">已抽取 {completedPilotMethods.length} 种名单</StatusBadge>
                                ) : (
                                    <StatusBadge intent="neutral">待抽取名单</StatusBadge>
                                )}
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4 pt-5">
                            {!hasSavedPlan ? (
                                <div className="rounded-surface border border-dashed border-border bg-muted p-6 text-center text-label text-muted-foreground">
                                    请先完成上方「步骤 1 · 保存首轮样本量方案」，再抽取试投受访者名单。
                                </div>
                            ) : (
                                <>
                                    {isPlanDirty && (
                                        <div
                                            role="status"
                                            data-testid="student-pilot-unsaved-plan-warning"
                                            className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-warning-border bg-warning-muted px-4 py-3 text-meta text-warning"
                                        >
                                            <span className="flex items-center gap-2">
                                                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                                {effectiveFinalSize !== planSavedSize
                                                    ? `步骤 1 样本量参数已修改但尚未保存（待保存 ${effectiveFinalSize} 份，当前已保存为 ${planSavedSize} 份），请先保存后再执行抽样。`
                                                    : `步骤 1 样本量参数已修改但尚未保存（当前已保存为 ${planSavedSize} 份），请先保存后再执行抽样。`}
                                            </span>
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                className="h-8 px-3 text-meta"
                                                disabled={savingPlan || refreshRequired}
                                                onClick={() => void handleSavePilotPlan()}
                                            >
                                                保存新方案（{effectiveFinalSize} 份）
                                            </Button>
                                        </div>
                                    )}
                                    {planValidationError !== null && (
                                        <div
                                            role="status"
                                            data-testid="student-pilot-invalid-plan-warning"
                                            className="flex items-center gap-2 rounded-surface border border-warning-border bg-warning-muted px-4 py-3 text-meta text-warning"
                                        >
                                            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                            步骤 1 样本量参数存在未修正错误（{planValidationError}），请先修正并保存后再执行抽样。
                                        </div>
                                    )}
                                    <WaveSamplingWorkbench
                                        mode="pilot"
                                        waveNumber={1}
                                        targetSampleSize={planSavedSize}
                                        populationSize={N}
                                        taskId={taskId}
                                        observedVersion={experiment?.version}
                                        enabledMethods={enabledMethods}
                                        completedMethods={completedPilotMethods}
                                        effectivePolicy={samplingPolicy}
                                        activeMethod={activeMethod}
                                        onActiveMethodChange={setActiveMethod}
                                        waveSampling={waveSampling}
                                        ppsSizeField={ppsSizeField}
                                        onPpsSizeFieldChange={setPpsSizeField}
                                        ppsEligibleFields={ppsEligibleFields}
                                        populationStats={populationStats}
                                        numericFields={numericFields}
                                        stratumNumericStats={stratumNumericStats}
                                        analysisTarget={analysisTarget}
                                        disabled={isPlanDirty || planValidationError !== null}
                                        primaryRunCallToAction={needsStep2Sample}
                                        stageCompleted={canCompletePilot}
                                        refreshRequired={refreshRequired}
                                        onRefreshRequired={requireRefresh}
                                        onSamplingCompleted={reloadExperiment}
                                    />
                                </>
                            )}
                        </CardContent>
                    </Card>

                    {/* Step 3: Virtual Questionnaire Dispatch */}
                    <PilotDispatchCard
                        hasSavedPlan={hasSavedPlan}
                        isPlanDirty={isPlanDirty}
                        planValidationError={planValidationError}
                        completedPilotMethodsCount={completedPilotMethods.length}
                        allPilotMethodsDispatched={allPilotMethodsDispatched}
                        hasStalePilotSampling={hasStalePilotSampling}
                        needsStep3Dispatch={needsStep3Dispatch}
                        dispatchSeed={dispatchSeed}
                        setDispatchSeed={setDispatchSeed}
                        dispatching={dispatching}
                        refreshRequired={refreshRequired}
                        savedPlan={savedPlan}
                        pilotDiag={pilotDiag}
                        onDispatchPilot={() => void handleDispatchPilot()}
                    />
                </div>

                {/* Right Sticky Inspector: Pilot Readiness Checklist */}
                <PilotReadinessSidebar
                    hasSavedPlan={hasSavedPlan}
                    isPlanDirty={isPlanDirty}
                    planValidationError={planValidationError}
                    planSavedSize={planSavedSize}
                    completedPilotMethodsCount={completedPilotMethods.length}
                    allPilotMethodsDispatched={allPilotMethodsDispatched}
                    hasStalePilotSampling={hasStalePilotSampling}
                    pilotDiag={pilotDiag}
                />
            </div>

            <StageActions>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                    <Button variant="outline" onClick={onPrev} disabled={completing} data-testid="student-pilot-prev">
                        <ChevronLeft className="mr-1 h-4 w-4" />
                        查看阶段一问卷
                    </Button>
                    <p role="status" className="text-meta text-muted-foreground" data-testid="student-pilot-stage-hint">
                        {pilotStageHint}
                    </p>
                </div>
                <Button
                    type="button"
                    variant={canCompletePilot ? "default" : "outline"}
                    onClick={() => void handleCompleteStage()}
                    disabled={!canCompletePilot || completing || refreshRequired}
                    data-testid="student-pilot-complete"
                >
                    {completing ? (
                        <><Loader2 className="h-4 w-4 animate-spin" />正在推进阶段…</>
                    ) : (
                        <>进入回收质检与诊断<ArrowRight className="h-4 w-4" /></>
                    )}
                </Button>
            </StageActions>
        </div>
    );
}

export default PilotWaveStage;
