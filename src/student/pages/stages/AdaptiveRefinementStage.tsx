import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
    Calculator, CheckCircle2, FileEdit, RefreshCw, Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/StatusBadge";
import { buildWaveSnapshotMetric, inferTargetUnitFromExperiment } from "@/components/WaveLoopSnapshot";
import { WaveSamplingWorkbench, WAVE_METHOD_LABELS } from "../../components/WaveSamplingWorkbench";
import { useExperiment } from "../ExperimentLayout";
import { experimentApi } from "../../api-client";
import { createApiClient } from "@/lib/api-client";
import type { MethodKey, SamplePlanData, SamplingResultsData } from "@/domain/experiment/types";
import type { VariableDictionary } from "@/domain/variables/types";
import type { Question, QuestionnaireData } from "@/lib/questionnaire-types";
import {
    autoBindQuestionnaireVariables,
    evaluateQuestionnaireBurden,
    resolveFieldworkConfig,
    type CleaningConfig,
} from "@/domain/fieldwork";
import { finitePopulationS2ToSigma2 } from "../../experiment/sample-plan";
import { clearExperimentStageDrafts } from "../../experiment/experiment-draft";
import { getRequiredStratifiedMinimum } from "../../experiment/final-sample-bounds";
import { getSamplingAcceptedRange } from "../../experiment/sampling-tolerance";
import { getSamplingResultCount } from "../../experiment/sampling-results";
import { pickDefaultPpsSizeField } from "../../experiment/pps-size-field";
import {
    parseOptionalSeed,
    parseStrictInteger,
    useWaveSamplePlanForm,
} from "../../experiment/useWaveSamplePlanForm";
import {
    applyPpsAvailability,
    evaluateSamplingPolicy,
    isCompletedSamplingResult,
    resolveSamplingPolicy,
    SAMPLING_METHODS,
} from "@/lib/sampling-policy";
import { formatStatistic } from "@/utils/statistic-format";
import { WaveQuestionnaireRefiner } from "./refinement/WaveQuestionnaireRefiner";
import { WaveFormalPlanCard } from "./refinement/WaveFormalPlanCard";
import { WaveFormalDispatchCard, WaveFormalSamplingBanner } from "./refinement/WaveFormalDispatchCard";
import {
    ExtraRefinementWaveDisclosure,
    RefinementBriefAndScorecard,
    RefinementPriorWaveArchiveCard,
    RefinementStageFooter,
} from "./refinement/RefinementHeaderAndArchive";

const studentClient = createApiClient("student");

type RefinementTab = "questionnaire" | "plan" | "sampling";

export function AdaptiveRefinementStage({ onPrev }: { onPrev: () => void }) {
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
    const basePolicy = resolveSamplingPolicy(experiment?.samplingPolicy);
    const fieldworkConfig = resolveFieldworkConfig(experiment?.fieldworkConfig);

    const wave1 = useMemo(
        () => experiment?.waves?.find((w) => w.waveNumber === 1) ?? null,
        [experiment?.waves],
    );
    const activeWaveNum = Math.max(2, experiment?.activeWaveNumber ?? 2);
    const formalWaves = useMemo(
        () => (experiment?.waves ?? []).filter((w) => w.waveNumber >= 2),
        [experiment?.waves],
    );
    const activeWave = useMemo(
        () => experiment?.waves?.find((w) => w.waveNumber === activeWaveNum)
            ?? formalWaves.at(-1)
            ?? null,
        [experiment?.waves, activeWaveNum, formalWaves],
    );
    const [viewingWaveNum, setViewingWaveNum] = useState<number>(activeWave?.waveNumber ?? activeWaveNum);
    useEffect(() => {
        setViewingWaveNum(activeWave?.waveNumber ?? activeWaveNum);
    }, [activeWave?.waveNumber, activeWaveNum]);
    const inspectedPriorWave = useMemo(
        () => (viewingWaveNum !== (activeWave?.waveNumber ?? activeWaveNum)
            ? formalWaves.find((w) => w.waveNumber === viewingWaveNum) ?? null
            : null),
        [viewingWaveNum, activeWave?.waveNumber, activeWaveNum, formalWaves],
    );

    const wave1Diag = useMemo(() => {
        if (!wave1?.diagnostics) return null;
        for (const m of ["simple", "stratified", "systematic", "pps"] as const) {
            if (wave1.diagnostics[m]) return wave1.diagnostics[m]!;
        }
        return null;
    }, [wave1?.diagnostics]);

    const verifiedEmpiricalVariance = useMemo<number | null>(() => {
        if (!wave1?.diagnostics) return null;
        for (const m of ["simple", "stratified", "systematic", "pps"] as const) {
            const v = wave1.diagnostics[m]?.empiricalTargetVariance;
            if (v != null && Number.isFinite(v) && v > 0) return v;
        }
        return null;
    }, [wave1?.diagnostics]);

    const [activeTab, setActiveTab] = useState<RefinementTab>(() => {
        const plannedRevise = Boolean(experiment?.adjustmentPlan?.plannedActions?.includes("revise_questionnaire"));
        const hasFormalSampling = Object.keys(activeWave?.samplingResults ?? {}).length > 0;
        if (plannedRevise && !hasFormalSampling) return "questionnaire";
        return "plan";
    });
    const [hasConfirmedPlanInSession, setHasConfirmedPlanInSession] = useState(false);
    const [dictionary, setDictionary] = useState<VariableDictionary | null>(null);

    const sourceQ = activeWave?.questionnaire ?? experiment?.questionnaire ?? {
        title: "",
        welcomeText: "",
        endingText: "",
        questions: [],
    };
    const [qTitle, setQTitle] = useState<string>(sourceQ.title);
    const [qWelcome, setQWelcome] = useState<string>(sourceQ.welcomeText);
    const [qEnding, setQEnding] = useState<string>(sourceQ.endingText);
    const [qList, setQList] = useState<Question[]>(sourceQ.questions);
    const [adjustmentBriefExpanded, setAdjustmentBriefExpanded] = useState(false);
    const [savingQuestionnaire, setSavingQuestionnaire] = useState(false);

    useEffect(() => {
        const latest = activeWave?.questionnaire ?? experiment?.questionnaire;
        if (!latest) return;
        setQTitle(latest.title);
        setQWelcome(latest.welcomeText);
        setQEnding(latest.endingText);
        setQList(latest.questions);
    }, [activeWave?.waveNumber]);

    useEffect(() => {
        if (!taskId) return;
        const controller = new AbortController();
        studentClient.request<{ dictionary: VariableDictionary | null }>(`/api/student/tasks/${taskId}/variables`, { signal: controller.signal })
            .then((res) => { if (res.success) setDictionary(res.data?.dictionary ?? null); })
            .catch(() => undefined);
        return () => controller.abort();
    }, [taskId]);

    const [statsLoading, setStatsLoading] = useState(true);
    const [statsError, setStatsError] = useState("");
    const [statsReloadKey, setStatsReloadKey] = useState(0);
    const [populationVariance, setPopulationVariance] = useState<number | null>(null);
    const [minimumSampleSize, setMinimumSampleSize] = useState<number>(1);
    const [populationStats, setPopulationStats] = useState<Record<string, Record<string, number>>>({});
    const [numericFields, setNumericFields] = useState<string[]>([]);
    const [ppsEligibleFields, setPpsEligibleFields] = useState<string[]>([]);
    const [stratumNumericStats, setStratumNumericStats] = useState<Record<string, Record<string, Record<string, { mean: number; stdDev: number }>>>>({});

    const savedWavePlan = activeWave?.samplePlan ?? experiment?.samplePlan ?? null;
    const isPlanInheritedPrior = estimationType === "mean" && activeWave?.samplePlan?.varianceSource === "prior_estimate";
    const [confidenceLevel, setConfidenceLevel] = useState<string>(savedWavePlan?.confidenceLevel ?? "95");
    const [marginOfErrorInput, setMarginOfErrorInput] = useState<string>(
        String(savedWavePlan?.marginOfError ?? (estimationType === "mean" ? 2 : 5)),
    );
    const [varianceSource, setVarianceSource] = useState<"wave1_empirical" | "population">(
        savedWavePlan?.varianceSource === "wave1_empirical" && verifiedEmpiricalVariance !== null
            ? "wave1_empirical"
            : "population",
    );
    const [designEffectInput, setDesignEffectInput] = useState<string>(String(savedWavePlan?.designEffect ?? 1));
    const [nonResponsePctInput, setNonResponsePctInput] = useState<string>(
        String(
            savedWavePlan
                ? Number((savedWavePlan.nonResponseRate * 100).toPrecision(12))
                : (wave1Diag?.empiricalNonResponseRatePct ?? 20),
        ),
    );
    const [customFinalSizeInput, setCustomFinalSizeInput] = useState<string | null>(
        !isPlanInheritedPrior && savedWavePlan?.finalSampleSize != null ? String(savedWavePlan.finalSampleSize) : null,
    );
    const [savingPlan, setSavingPlan] = useState(false);

    useEffect(() => {
        if (varianceSource === "wave1_empirical" && verifiedEmpiricalVariance === null) {
            setVarianceSource("population");
        }
    }, [varianceSource, verifiedEmpiricalVariance]);

    useEffect(() => {
        setHasConfirmedPlanInSession(false);
        const plan = activeWave?.samplePlan;
        if (!plan) return;
        const inheritedPrior = estimationType === "mean" && plan.varianceSource === "prior_estimate";
        setConfidenceLevel(plan.confidenceLevel ?? "95");
        setMarginOfErrorInput(String(plan.marginOfError ?? (estimationType === "mean" ? 2 : 5)));
        setVarianceSource(
            plan.varianceSource === "wave1_empirical" && verifiedEmpiricalVariance !== null
                ? "wave1_empirical"
                : "population",
        );
        setDesignEffectInput(String(plan.designEffect ?? 1));
        setNonResponsePctInput(String(Number(((plan.nonResponseRate ?? 0.2) * 100).toPrecision(12))));
        setCustomFinalSizeInput(!inheritedPrior && plan.finalSampleSize != null ? String(plan.finalSampleSize) : null);
    }, [activeWave?.waveNumber]);

    const waveSampling = (activeWave?.samplingResults ?? null) as SamplingResultsData | null;
    const effectivePolicy = useMemo(() => applyPpsAvailability(basePolicy, waveSampling), [basePolicy, waveSampling]);
    const enabledMethods = useMemo(
        () => SAMPLING_METHODS.filter((m) => effectivePolicy.methods[m] !== "disabled"),
        [effectivePolicy],
    );
    const [activeMethod, setActiveMethod] = useState<MethodKey>(() => {
        const reqMethod = enabledMethods.find((m) => effectivePolicy.methods[m] === "required" && m !== "simple");
        return reqMethod ?? enabledMethods[0] ?? "simple";
    });
    useEffect(() => {
        if (enabledMethods.length > 0 && !enabledMethods.includes(activeMethod)) {
            setActiveMethod(enabledMethods[0]!);
        }
    }, [enabledMethods, activeMethod]);
    const [ppsSizeField, setPpsSizeField] = useState<string>(waveSampling?.pps?.sizeField ?? "");
    const [ppsSampleSizeInput, setPpsSampleSizeInput] = useState<string>(
        String(waveSampling?.pps?.sampleCount ?? (savedWavePlan?.finalSampleSize ?? 30)),
    );
    const ppsSampleSize = parseStrictInteger(ppsSampleSizeInput);
    const [dispatchSeed, setDispatchSeed] = useState<string>("");
    const [dispatching, setDispatching] = useState(false);
    const [updatingWaveCleaning, setUpdatingWaveCleaning] = useState(false);
    const [creatingNewWave, setCreatingNewWave] = useState(false);
    const [completing, setCompleting] = useState(false);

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
            if (basePolicy.methods.stratified === "required") {
                const minStrat = getRequiredStratifiedMinimum(res.data.stats, basePolicy, N);
                if (minStrat != null) setMinimumSampleSize(minStrat);
            }
            if (estimationType === "mean" && analysisTarget?.field) {
                const stat = res.data.populationNumericStats?.[analysisTarget.field];
                const sigma2 = stat ? finitePopulationS2ToSigma2(stat.variance, stat.count) : null;
                if (sigma2 != null && sigma2 > 0) setPopulationVariance(sigma2);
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
    }, [taskId, statsReloadKey, estimationType, analysisTarget?.field, experiment?.analysisTarget?.inferred, N]);

    const canonicalJson = useCallback((value: unknown): string => {
        if (value === null || typeof value !== "object") return JSON.stringify(value);
        if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
        const record = value as Record<string, unknown>;
        const keys = Object.keys(record)
            .filter((k) => record[k] !== undefined)
            .sort();
        return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(",")}}`;
    }, []);

    const waveQuestionnaire = useMemo<QuestionnaireData>(
        () => ({ title: qTitle, welcomeText: qWelcome, endingText: qEnding, questions: qList }),
        [qTitle, qWelcome, qEnding, qList],
    );
    const isQuestionnaireDirty = useMemo(
        () => canonicalJson(waveQuestionnaire) !== canonicalJson(sourceQ),
        [canonicalJson, waveQuestionnaire, sourceQ],
    );

    const wave1Burden = useMemo(
        () => evaluateQuestionnaireBurden(wave1?.questionnaire, dictionary, analysisTarget),
        [wave1?.questionnaire, dictionary, analysisTarget],
    );
    const currentBurden = useMemo(
        () => evaluateQuestionnaireBurden(waveQuestionnaire, dictionary, analysisTarget),
        [waveQuestionnaire, dictionary, analysisTarget],
    );
    const primaryTargetField = experiment?.analysisTarget && !experiment.analysisTarget.inferred
        ? experiment.analysisTarget.target.field
        : null;
    const requiresTargetBinding = Boolean(dictionary && primaryTargetField);
    const targetBindingPassed = !requiresTargetBinding || currentBurden.primaryTargetBound;

    const activeVariance = useMemo<number | null | undefined>(() => {
        if (estimationType !== "mean") return undefined;
        if (varianceSource === "wave1_empirical" && verifiedEmpiricalVariance !== null) {
            return verifiedEmpiricalVariance;
        }
        if (populationVariance && populationVariance > 0) return populationVariance;
        if (!isPlanInheritedPrior && savedWavePlan?.populationVariance && savedWavePlan.populationVariance > 0) {
            return savedWavePlan.populationVariance;
        }
        return null;
    }, [estimationType, varianceSource, verifiedEmpiricalVariance, populationVariance, isPlanInheritedPrior, savedWavePlan?.populationVariance]);

    const varianceValidationError = useMemo(() => {
        if (estimationType === "mean" && (activeVariance == null || activeVariance <= 0)) {
            return statsLoading ? null : "当前方差参数不可用，请检查总体或首轮有效样本数据";
        }
        return null;
    }, [estimationType, activeVariance, statsLoading]);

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
        mode: "formal",
        estimationType,
        confidenceLevel,
        marginOfErrorInput,
        designEffectInput,
        nonResponsePctInput,
        customFinalSizeInput,
        populationSize: N,
        minimumSampleSize,
        activeVariance,
        varianceValidationError,
    });

    const handleImportWave1Empirical = () => {
        if (!wave1Diag) return;
        setNonResponsePctInput(String(wave1Diag.empiricalNonResponseRatePct));
        setCustomFinalSizeInput(null);
        if (estimationType === "proportion") {
            toast.success(`已代入首轮实测无回答率（${wave1Diag.empiricalNonResponseRatePct}%）！`);
            return;
        }
        if (verifiedEmpiricalVariance !== null) {
            setVarianceSource("wave1_empirical");
            toast.success(`已代入首轮实测无回答率（${wave1Diag.empiricalNonResponseRatePct}%）与实测样本标准差（s=${formatStatistic(Math.sqrt(verifiedEmpiricalVariance), 2)}）！`);
        } else {
            setVarianceSource("population");
            toast.info(`已代入首轮实测无回答率（${wave1Diag.empiricalNonResponseRatePct}%）；因首轮有效样本不足以计算正样本方差 s²，方差依据已采用抽样框总体方差。`);
        }
    };

    const buildFormalPlanPayload = useCallback((): SamplePlanData => ({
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

    const handleSaveWavePlan = async () => {
        if (!taskId || !experiment || savingPlan || planValidationError !== null || refreshRequired) {
            if (planValidationError) toast.error(planValidationError);
            return;
        }
        setSavingPlan(true);
        try {
            const payload = buildFormalPlanPayload();
            const res = await experimentApi.saveWavePlan(taskId, experiment.version, payload);
            if (res.success && res.data) {
                clearExperimentStageDrafts(res.data.id, [4]);
                updateExperiment(res.data);
                setHasConfirmedPlanInSession(true);
                const nextN = res.data.samplePlan?.finalSampleSize ?? payload.finalSampleSize;
                setCustomFinalSizeInput(String(nextN));
                setPpsSampleSizeInput(String(nextN));
                toast.success("正式轮样本量规划已保存，现在可执行升级后的抽样设计");
                setActiveTab("sampling");
            } else if (res.error?.code === "VERSION_CONFLICT") {
                requireRefresh();
            } else {
                toast.error(res.error?.message ?? "保存正式轮样本量失败");
            }
        } finally {
            setSavingPlan(false);
        }
    };

    const handleSaveQuestionnaire = async () => {
        if (!taskId || !experiment || savingQuestionnaire || !targetBindingPassed || refreshRequired) return;
        setSavingQuestionnaire(true);
        try {
            const res = await experimentApi.saveWaveQuestionnaire(taskId, experiment.version, waveQuestionnaire);
            if (res.success && res.data) {
                clearExperimentStageDrafts(res.data.id, [4]);
                updateExperiment(res.data);
                const updatedWave = res.data.waves?.find((w) => w.waveNumber === (res.data?.activeWaveNumber ?? activeWaveNum));
                const persistedQ = updatedWave?.questionnaire ?? res.data.questionnaire;
                if (persistedQ) {
                    setQTitle(persistedQ.title);
                    setQWelcome(persistedQ.welcomeText);
                    setQEnding(persistedQ.endingText);
                    setQList(persistedQ.questions);
                }
                toast.success("正式轮修订问卷已保存（需在步骤 3 重新执行问卷发放）");
            } else if (res.error?.code === "VERSION_CONFLICT") {
                requireRefresh();
            } else {
                toast.error(res.error?.message ?? "修订问卷保存失败");
            }
        } finally {
            setSavingQuestionnaire(false);
        }
    };

    const handleAutoBindWaveQuestions = () => {
        if (!dictionary || !taskId) return;
        const result = autoBindQuestionnaireVariables({
            questionnaire: waveQuestionnaire,
            dictionary,
            taskId,
            targetField: analysisTarget?.field,
        });
        if (result.newlyBoundCount > 0) {
            setQList(result.questionnaire.questions);
            toast.success(`已自动补齐 ${result.newlyBoundCount} 道题目的数据字典绑定`);
        } else {
            toast.info("所有可自动匹配的题目均已关联变量");
        }
    };

    const lockedTargetN = !isPlanInheritedPrior
        ? (activeWave?.samplePlan?.finalSampleSize ?? 0)
        : 0;
    useEffect(() => {
        if (lockedTargetN > 0) {
            const range = getSamplingAcceptedRange(lockedTargetN, N);
            if (range && (!Number.isSafeInteger(ppsSampleSize) || ppsSampleSize < range.min || ppsSampleSize > range.max)) {
                setPpsSampleSizeInput(String(lockedTargetN));
            }
        }
    }, [lockedTargetN, N]);

    const completedFormalMethods = useMemo(() => {
        return enabledMethods.filter((m) => {
            const r = waveSampling?.[m];
            if (!isCompletedSamplingResult(r)) return false;
            const count = getSamplingResultCount(m, r);
            if (count <= 0 || lockedTargetN <= 0) return true;
            if (m === "pps") {
                const range = getSamplingAcceptedRange(lockedTargetN, N);
                return range ? count >= range.min && count <= range.max : true;
            }
            return count === lockedTargetN;
        });
    }, [enabledMethods, waveSampling, lockedTargetN, N]);

    const policyProgress = useMemo(
        () => evaluateSamplingPolicy(effectivePolicy, completedFormalMethods),
        [effectivePolicy, completedFormalMethods],
    );

    const allCompletedMethodsDispatched = useMemo(() => {
        if (completedFormalMethods.length === 0) return false;
        return completedFormalMethods.every((m) => Boolean(activeWave?.diagnostics?.[m]));
    }, [completedFormalMethods, activeWave?.diagnostics]);

    const handleDispatchFormal = async () => {
        if (!taskId || !experiment || completedFormalMethods.length === 0 || dispatching || refreshRequired) return;
        const parsedSeed = parseOptionalSeed(dispatchSeed);
        if (parsedSeed === null) {
            toast.error("发放随机种子需为整数");
            return;
        }
        setDispatching(true);
        try {
            const res = await experimentApi.dispatchFieldwork(taskId, experiment.version, parsedSeed);
            if (res.success && res.data) {
                updateExperiment(res.data);
                toast.success("正式轮问卷已投放回收，已自动生成首轮 vs 正式轮调优对比卡！");
            } else if (res.error?.code === "VERSION_CONFLICT") {
                requireRefresh();
            } else {
                toast.error(res.error?.message ?? "正式轮问卷投放失败");
            }
        } finally {
            setDispatching(false);
        }
    };

    const handleToggleWaveCleaning = async (patch: Partial<CleaningConfig>) => {
        if (!taskId || !experiment || !activeWave || updatingWaveCleaning || refreshRequired) return;
        const nextCleaning: CleaningConfig = { ...activeWave.cleaningConfig, ...patch };
        setUpdatingWaveCleaning(true);
        try {
            const res = await experimentApi.updateCleaningConfig(taskId, experiment.version, nextCleaning, activeWave.waveNumber);
            if (res.success && res.data) {
                updateExperiment(res.data);
                toast.success("正式轮质检清洗规则已更新");
            } else if (res.error?.code === "VERSION_CONFLICT") {
                requireRefresh();
            } else {
                toast.error(res.error?.message ?? "更新正式轮质检规则失败");
            }
        } catch {
            toast.error("网络异常，更新质检规则失败，请重试");
        } finally {
            setUpdatingWaveCleaning(false);
        }
    };

    const handleCreateExtraWave = async () => {
        if (!taskId || !experiment || creatingNewWave || refreshRequired) return;
        setCreatingNewWave(true);
        try {
            const res = await experimentApi.createRefinementWave(taskId, experiment.version);
            if (res.success && res.data) {
                updateExperiment(res.data);
                setActiveTab("plan");
                toast.success(`已创建第 ${res.data.activeWaveNumber} 轮进阶微调波次，请核对样本量后重新抽样与投放`);
            } else if (res.error?.code === "VERSION_CONFLICT") {
                requireRefresh();
            } else {
                toast.error(res.error?.message ?? "无法创建新一轮微调波次");
            }
        } finally {
            setCreatingNewWave(false);
        }
    };

    const canCompleteStage4 =
        !isQuestionnaireDirty
        && targetBindingPassed
        && lockedTargetN >= bounds.min
        && policyProgress.canComplete
        && allCompletedMethodsDispatched;

    const handleCompleteStage4 = async () => {
        if (!canCompleteStage4 || !activeWave?.samplePlan || completing || refreshRequired) return;
        setCompleting(true);
        try {
            await completeStage(4, {
                questionnaire: activeWave.questionnaire,
                samplePlan: activeWave.samplePlan,
            });
        } finally {
            setCompleting(false);
        }
    };

    const unitLabel = useMemo(() => {
        const dictUnit = analysisTarget?.field && dictionary
            ? dictionary.variables.find((v) => v.field === analysisTarget.field)?.unit
            : "";
        return inferTargetUnitFromExperiment({
            analysisTarget: experiment?.analysisTarget,
            explicitUnit: dictUnit,
            waves: experiment?.waves,
            questionnaire: experiment?.questionnaire,
        });
    }, [analysisTarget?.field, dictionary, experiment?.analysisTarget, experiment?.waves, experiment?.questionnaire]);
    const isPlanUnconfirmedFromPilot = useMemo(() => {
        if (hasConfirmedPlanInSession) return false;
        if (!activeWave || activeWave.waveNumber !== 2 || !wave1?.samplePlan || !activeWave.samplePlan) return false;
        if (Object.keys(activeWave.samplingResults ?? {}).length > 0 || activeWave.fieldwork) return false;
        return canonicalJson(activeWave.samplePlan) === canonicalJson(wave1.samplePlan);
    }, [hasConfirmedPlanInSession, activeWave, wave1?.samplePlan, canonicalJson]);
    const isPlanDirty = useMemo(() => {
        if (isPlanInheritedPrior || !activeWave?.samplePlan || planValidationError !== null) return false;
        const p = activeWave.samplePlan;
        return (
            effectiveFinalSize !== p.finalSampleSize
            || confidenceLevel !== p.confidenceLevel
            || Math.abs(marginOfError - p.marginOfError) > 1e-6
            || Math.abs(designEffect - (p.designEffect ?? 1)) > 1e-6
            || Math.abs(safeNrrFraction - (p.nonResponseRate ?? 0)) > 1e-6
            || (estimationType === "mean" && varianceSource !== p.varianceSource)
        );
    }, [isPlanInheritedPrior, activeWave?.samplePlan, planValidationError, safeNrrFraction, effectiveFinalSize, confidenceLevel, marginOfError, designEffect, estimationType, varianceSource]);
    const needsFormalPlanSave = lockedTargetN < bounds.min || isPlanDirty || isPlanUnconfirmedFromPilot;
    const needsFormalDispatch = policyProgress.canComplete && !isQuestionnaireDirty && targetBindingPassed && !allCompletedMethodsDispatched;
    const firstWaveMetric = wave1 ? buildWaveSnapshotMetric(wave1, "simple", unitLabel) ?? buildWaveSnapshotMetric(wave1, undefined, unitLabel) : null;
    const activeWaveHasDiagnostics = Boolean(activeWave && Object.keys(activeWave.diagnostics ?? {}).length > 0);
    const scorecardPreferredMethod = activeMethod !== "simple" && activeWave?.diagnostics?.[activeMethod]
        ? activeMethod
        : undefined;
    const activeWaveMetric = !inspectedPriorWave && activeWave && activeWaveHasDiagnostics
        ? buildWaveSnapshotMetric(activeWave, scorecardPreferredMethod, unitLabel) ?? buildWaveSnapshotMetric(activeWave, undefined, unitLabel)
        : null;
    const activeDiag = activeWave?.diagnostics?.[activeMethod] ?? (completedFormalMethods[0] ? activeWave?.diagnostics?.[completedFormalMethods[0]] : null) ?? null;

    const stage4Blocker = useMemo<{ text: string; targetTab?: RefinementTab } | null>(() => {
        if (canCompleteStage4) return null;
        if (!targetBindingPassed) {
            return { text: `请先在步骤 1 绑定核心研究指标「${primaryTargetField ?? ""}」并保存问卷`, targetTab: "questionnaire" };
        }
        if (isQuestionnaireDirty) {
            return { text: "步骤 1 存在未保存的问卷修订，请先保存问卷", targetTab: "questionnaire" };
        }
        if (lockedTargetN < bounds.min) {
            return { text: "请先在步骤 2 保存正式轮样本量规划", targetTab: "plan" };
        }
        if (!policyProgress.canComplete) {
            const missingText = policyProgress.missingRequired.length > 0
                ? `还需完成必做：${policyProgress.missingRequired.map((m) => WAVE_METHOD_LABELS[m]).join("、")}`
                : `还需再完成 ${Math.max(1, policyProgress.minimumCompleted - completedFormalMethods.length)} 种抽样方法`;
            return { text: `步骤 3 ${missingText}`, targetTab: "sampling" };
        }
        if (!allCompletedMethodsDispatched) {
            return { text: "请在步骤 3 点击「执行正式问卷投放与回收」", targetTab: "sampling" };
        }
        return null;
    }, [canCompleteStage4, targetBindingPassed, primaryTargetField, isQuestionnaireDirty, lockedTargetN, bounds.min, policyProgress, completedFormalMethods.length, allCompletedMethodsDispatched]);

    const displayFormalSize = isFinalSizeValid ? effectiveFinalSize : recommendedSize;
    const expectedFormalCompletes = Math.round(displayFormalSize * (1 - safeNrrFraction));
    const estimatedFormalCost =
        displayFormalSize * fieldworkConfig.contactCostPerUnit
        + expectedFormalCompletes * fieldworkConfig.incentiveCostPerComplete;

    const identifiedIssues = experiment?.adjustmentPlan?.identifiedIssues ?? [];
    const plannedActions = experiment?.adjustmentPlan?.plannedActions ?? [];
    const hasAdjustmentBrief = identifiedIssues.length > 0 || plannedActions.length > 0 || Boolean(experiment?.adjustmentPlan?.rationale);

    return (
        <div className="space-y-4" data-testid="student-stage-refinement">
            {statsError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-surface border border-destructive-border bg-destructive-muted p-4 text-label text-destructive">
                    <span>{statsError}</span>
                    <Button variant="outline" size="sm" onClick={() => setStatsReloadKey((k) => k + 1)}>
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        重试加载
                    </Button>
                </div>
            )}

            <RefinementBriefAndScorecard
                activeWave={activeWave}
                activeWaveNum={activeWaveNum}
                formalWaves={formalWaves}
                viewingWaveNum={viewingWaveNum}
                setViewingWaveNum={setViewingWaveNum}
                adjustmentBriefExpanded={adjustmentBriefExpanded}
                setAdjustmentBriefExpanded={setAdjustmentBriefExpanded}
                identifiedIssues={identifiedIssues}
                plannedActions={plannedActions}
                rationale={experiment?.adjustmentPlan?.rationale}
                hasAdjustmentBrief={hasAdjustmentBrief}
                firstWaveMetric={firstWaveMetric}
                activeWaveMetric={activeWaveMetric}
                inspectedPriorWave={inspectedPriorWave}
                activeWaveHasDiagnostics={activeWaveHasDiagnostics}
            />

            {inspectedPriorWave ? (
                <RefinementPriorWaveArchiveCard
                    wave1={wave1}
                    inspectedPriorWave={inspectedPriorWave}
                    activeWaveNumber={activeWave?.waveNumber ?? activeWaveNum}
                    canCompleteStage4={canCompleteStage4}
                    analysisTarget={experiment?.analysisTarget}
                    unitLabel={unitLabel}
                    onBackToActive={() => setViewingWaveNum(activeWave?.waveNumber ?? activeWaveNum)}
                />
            ) : (
                <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as RefinementTab)} className="space-y-4">
                    <TabsList variant="segmented" className="grid h-auto w-full grid-cols-3 gap-1">
                        <TabsTrigger value="questionnaire" className="gap-2 py-2.5 text-label" data-testid="student-refinement-tab-questionnaire">
                            <FileEdit className="h-4 w-4" />
                            1. 问卷精简与规则修订（按需）
                            {!targetBindingPassed ? (
                                <StatusBadge intent="destructive">待绑定主指标</StatusBadge>
                            ) : isQuestionnaireDirty ? (
                                <StatusBadge intent="warning">未保存</StatusBadge>
                            ) : null}
                        </TabsTrigger>
                        <TabsTrigger value="plan" className="gap-2 py-2.5 text-label" data-testid="student-refinement-tab-plan">
                            <Calculator className="h-4 w-4" />
                            2. 代入实测参数重算样本量
                            {isPlanDirty || isPlanUnconfirmedFromPilot ? (
                                <StatusBadge intent="warning">{isPlanDirty ? "未保存" : "待确认"}</StatusBadge>
                            ) : lockedTargetN >= bounds.min ? (
                                <CheckCircle2 className="h-4 w-4 text-success" />
                            ) : null}
                        </TabsTrigger>
                        <TabsTrigger value="sampling" className="gap-2 py-2.5 text-label" data-testid="student-refinement-tab-sampling">
                            <Send className="h-4 w-4" />
                            3. 升级抽样设计与正式投放
                            {canCompleteStage4 && <CheckCircle2 className="h-4 w-4 text-success" />}
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="questionnaire" className="space-y-4">
                        <WaveQuestionnaireRefiner
                            taskId={taskId}
                            dictionary={dictionary}
                            primaryTargetField={primaryTargetField}
                            targetBindingPassed={targetBindingPassed}
                            qList={qList}
                            setQList={setQList}
                            wave1EstimatedDurationSec={wave1Burden.estimatedDurationSec}
                            wave1QuestionCount={wave1Burden.questionCount}
                            currentEstimatedDurationSec={currentBurden.estimatedDurationSec}
                            currentQuestionCount={currentBurden.questionCount}
                            isQuestionnaireDirty={isQuestionnaireDirty}
                            savingQuestionnaire={savingQuestionnaire}
                            canCompleteStage4={canCompleteStage4}
                            refreshRequired={refreshRequired}
                            onAutoBindWaveQuestions={handleAutoBindWaveQuestions}
                            onSaveQuestionnaire={() => void handleSaveQuestionnaire()}
                            onGoToPlan={() => setActiveTab("plan")}
                        />
                    </TabsContent>

                    <TabsContent value="plan" className="space-y-4">
                        <WaveFormalPlanCard
                            N={N}
                            estimationType={estimationType}
                            unitLabel={unitLabel}
                            wave1Diag={wave1Diag}
                            wave1SampleSize={wave1?.samplePlan?.finalSampleSize ?? null}
                            verifiedEmpiricalVariance={verifiedEmpiricalVariance}
                            populationVariance={populationVariance}
                            isPlanInheritedPrior={isPlanInheritedPrior}
                            isPlanUnconfirmedFromPilot={isPlanUnconfirmedFromPilot}
                            confidenceLevel={confidenceLevel}
                            setConfidenceLevel={setConfidenceLevel}
                            marginOfErrorInput={marginOfErrorInput}
                            setMarginOfErrorInput={setMarginOfErrorInput}
                            marginOfError={marginOfError}
                            nonResponsePctInput={nonResponsePctInput}
                            setNonResponsePctInput={setNonResponsePctInput}
                            nonResponsePct={nonResponsePct}
                            varianceSource={varianceSource}
                            setVarianceSource={setVarianceSource}
                            activeVariance={activeVariance}
                            designEffectInput={designEffectInput}
                            setDesignEffectInput={setDesignEffectInput}
                            designEffect={designEffect}
                            customFinalSizeInput={customFinalSizeInput}
                            setCustomFinalSizeInput={setCustomFinalSizeInput}
                            bounds={bounds}
                            stepDetails={stepDetails}
                            recommendedSize={recommendedSize}
                            effectiveFinalSize={effectiveFinalSize}
                            isFinalSizeValid={isFinalSizeValid}
                            estimatedFormalCost={estimatedFormalCost}
                            expectedFormalCompletes={expectedFormalCompletes}
                            planValidationError={planValidationError}
                            needsFormalPlanSave={needsFormalPlanSave}
                            canCompleteStage4={canCompleteStage4}
                            savingPlan={savingPlan}
                            statsLoading={statsLoading}
                            refreshRequired={refreshRequired}
                            onImportWave1Empirical={handleImportWave1Empirical}
                            onSaveWavePlan={() => void handleSaveWavePlan()}
                        />
                    </TabsContent>

                    <TabsContent value="sampling" className="space-y-5">
                        {lockedTargetN < bounds.min ? (
                            <Card className="rounded-surface border-warning-border bg-warning-muted p-6">
                                <p className="text-body font-medium text-warning">请先在「2. 代入实测参数重算样本量」保存正式轮样本量，再执行正式抽样。</p>
                                <Button variant="outline" className="mt-3 bg-card" onClick={() => setActiveTab("plan")}>前往保存样本量</Button>
                            </Card>
                        ) : (
                            <>
                                <WaveFormalSamplingBanner
                                    isPlanDirty={isPlanDirty}
                                    effectiveFinalSize={effectiveFinalSize}
                                    lockedTargetN={lockedTargetN}
                                    savingPlan={savingPlan}
                                    completedFormalMethodsCount={completedFormalMethods.length}
                                    enabledMethodsCount={enabledMethods.length}
                                    policyProgress={policyProgress}
                                    onJumpPlan={() => setActiveTab("plan")}
                                    onSaveWavePlan={() => void handleSaveWavePlan()}
                                />

                                <WaveSamplingWorkbench
                                    mode="formal"
                                    waveNumber={activeWave?.waveNumber ?? 2}
                                    targetSampleSize={lockedTargetN}
                                    populationSize={N}
                                    taskId={taskId}
                                    observedVersion={experiment?.version}
                                    enabledMethods={enabledMethods}
                                    completedMethods={completedFormalMethods}
                                    effectivePolicy={effectivePolicy}
                                    activeMethod={activeMethod}
                                    onActiveMethodChange={setActiveMethod}
                                    waveSampling={waveSampling}
                                    ppsSizeField={ppsSizeField}
                                    onPpsSizeFieldChange={setPpsSizeField}
                                    ppsEligibleFields={ppsEligibleFields}
                                    ppsSampleSizeInput={ppsSampleSizeInput}
                                    onPpsSampleSizeInputChange={setPpsSampleSizeInput}
                                    populationStats={populationStats}
                                    numericFields={numericFields}
                                    stratumNumericStats={stratumNumericStats}
                                    analysisTarget={analysisTarget}
                                    primaryRunCallToAction={!policyProgress.canComplete}
                                    stageCompleted={canCompleteStage4}
                                    refreshRequired={refreshRequired}
                                    onRefreshRequired={requireRefresh}
                                    onSamplingCompleted={reloadExperiment}
                                />

                                <WaveFormalDispatchCard
                                    cleaningConfig={activeWave?.cleaningConfig}
                                    updatingWaveCleaning={updatingWaveCleaning}
                                    dispatchSeed={dispatchSeed}
                                    setDispatchSeed={setDispatchSeed}
                                    dispatching={dispatching}
                                    needsFormalDispatch={needsFormalDispatch}
                                    allCompletedMethodsDispatched={allCompletedMethodsDispatched}
                                    isQuestionnaireDirty={isQuestionnaireDirty}
                                    targetBindingPassed={targetBindingPassed}
                                    primaryTargetField={primaryTargetField}
                                    policyProgress={policyProgress}
                                    completedFormalMethodsCount={completedFormalMethods.length}
                                    activeDiag={activeDiag}
                                    refreshRequired={refreshRequired}
                                    onToggleWaveCleaning={(patch) => void handleToggleWaveCleaning(patch)}
                                    onDispatchFormal={() => void handleDispatchFormal()}
                                    onJumpQuestionnaire={() => setActiveTab("questionnaire")}
                                />
                            </>
                        )}
                    </TabsContent>
                </Tabs>
            )}

            {(experiment?.waves?.length ?? 0) < 4 && canCompleteStage4 && (
                <ExtraRefinementWaveDisclosure
                    waveCount={experiment?.waves?.length ?? 2}
                    activeWaveNumber={activeWave?.waveNumber ?? activeWaveNum}
                    creatingNewWave={creatingNewWave}
                    refreshRequired={refreshRequired}
                    onCreateExtraWave={() => void handleCreateExtraWave()}
                />
            )}

            <RefinementStageFooter
                onPrev={onPrev}
                completing={completing}
                canCompleteStage4={canCompleteStage4}
                refreshRequired={refreshRequired}
                blockerText={stage4Blocker?.text}
                showBlockerAction={Boolean(stage4Blocker?.targetTab && (inspectedPriorWave !== null || activeTab !== stage4Blocker.targetTab))}
                onResolveBlocker={() => {
                    if (!stage4Blocker?.targetTab) return;
                    if (inspectedPriorWave) setViewingWaveNum(activeWave?.waveNumber ?? activeWaveNum);
                    setActiveTab(stage4Blocker.targetTab);
                }}
                onComplete={() => void handleCompleteStage4()}
            />
        </div>
    );
}

export default AdaptiveRefinementStage;
