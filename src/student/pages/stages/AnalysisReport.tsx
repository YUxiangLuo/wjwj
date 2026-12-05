import { SamplingObservationNotice } from "../../components/SamplingObservationNotice";
import { useSectionNavigation } from "@/hooks/useSectionNavigation";
import { useState, useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, FileText, Send, Loader2, AlertCircle, ArrowRight, ChevronLeft } from "lucide-react";
import { StageActions } from "../../components/StageActions";
import { getRichTextPlainLength } from "@/utils/rich-text";
import { useExperiment } from "../ExperimentLayout";
import { experimentApi, downloadStudentFile } from "../../api-client";
import type { AnalysisMetricsData } from "@/domain/experiment/analysis-types";
import {
    type MethodKey,
    type ChartSeries,
    type ChartRow,
     preferAnalysisField,
} from "./analysis-utils";
import { downloadChartAsSvg, sanitizeFileName } from "./chart-svg-export";
import { TargetMetricsPanel } from "../../components/TargetMetricsPanel";
import {
    readExperimentDraft,
    useExperimentDraft,
} from "../../experiment/experiment-draft";
import { isCompletedSamplingResult, SAMPLING_METHODS, resolveSamplingPolicy } from "@/lib/sampling-policy";
import { normalizeConfidenceLevel, zForConfidenceLevel } from "@/domain/statistics/confidence-level";
import { UnivariateWorkspace } from "../../components/UnivariateWorkspace";
import { WaveLoopSnapshot } from "@/components/WaveLoopSnapshot";
import type { ECharts, EChartsCoreOption } from "@/components/charts/echarts-core";
import {
    buildDeviationBarOption,
    buildDistributionChartOption,
    buildMeanChartOption,
    buildRepresentativenessRadarOption,
    buildStandardErrorChartOption,
    DEVIATION_DISCLAIMER,
    type DistributionViewMode,
    type ZoomChartType,
} from "./analysis-report/chart-options";
import { TargetEstimateComparisonCard } from "./analysis-report/ChartPanels";
import {
    DecisionReportWorkspace,
    ExportSamplingDataDialog,
} from "./analysis-report/DecisionReportWorkspace";
import {
    MultiDimChartsWorkspace,
    ZoomChartDialog,
} from "./analysis-report/MultiDimChartsWorkspace";
import { useAnalysisChartData } from "./analysis-report/chart-data";

interface AnalysisReportProps {
    onPrev: () => void;
    onSubmit: () => void;
}

type AnalysisWorkspace = "overview" | "charts" | "univariate" | "report";
type StoredAnalysisWorkspace = AnalysisWorkspace | "waves" | "records";

function normalizeAnalysisWorkspace(raw: StoredAnalysisWorkspace | undefined): AnalysisWorkspace {
    if (raw === "waves") return "overview";
    if (raw === "records" || raw === "report") return "report";
    if (raw === "charts" || raw === "univariate") return raw;
    return "overview";
}

export function AnalysisReport({ onPrev, onSubmit }: AnalysisReportProps) {
    const { experiment, populationSize, completeStage, refreshRequired, requireRefresh } = useExperiment();

    const activeDraftStage = experiment?.currentStage === 4 ? 4 : 5;
    const restoredDraft = useMemo(
        () =>
            readExperimentDraft<{ reportContent: string; analysisReferences?: number[]; workspace?: StoredAnalysisWorkspace }>({
                experimentId: experiment?.id,
                experimentVersion: experiment?.version,
                stage: activeDraftStage,
            }),
        [activeDraftStage, experiment?.id, experiment?.version],
    );
    const [reportContent, setReportContent] = useState(
        restoredDraft?.reportContent ?? experiment?.reportContent ?? "",
    );
    const [analysisReferences, setAnalysisReferences] = useState<number[]>(
        restoredDraft?.analysisReferences ?? experiment?.analysisReferences ?? [],
    );
    const [staleAnalysisReferences, setStaleAnalysisReferences] = useState<number[]>(() => {
        const initialRefs = restoredDraft?.analysisReferences ?? experiment?.analysisReferences ?? [];
        const appendices = experiment?.analysisAppendices ?? [];
        return appendices.filter((item) => item.stale && initialRefs.includes(item.id)).map((item) => item.id);
    });
    const [workspace, setWorkspace, workspaceNavigationRef] = useSectionNavigation<AnalysisWorkspace>(
        normalizeAnalysisWorkspace(restoredDraft?.workspace),
        '[data-testid="student-experiment-navigation"]',
    );
    const reportDraft = useMemo(
        () => ({ reportContent, analysisReferences, workspace }),
        [reportContent, analysisReferences, workspace],
    );
    const reportBaseline = useMemo(
        () => ({
            reportContent: experiment?.reportContent ?? "",
            analysisReferences: experiment?.analysisReferences ?? [],
            workspace: "overview" as const,
        }),
        [experiment?.analysisReferences, experiment?.reportContent],
    );
    const clearDraft = useExperimentDraft({
        experimentId: experiment?.id,
        experimentVersion: experiment?.version,
        stage: activeDraftStage,
        data: reportDraft,
        baseline: reportBaseline,
        enabled: Boolean(experiment),
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [exportType, setExportType] = useState<MethodKey | "all">("all");
    const [exportOpen, setExportOpen] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);
    const [zoomChart, setZoomChart] = useState<ZoomChartType>(null);
    const [wavesReviewOpen, setWavesReviewOpen] = useState(false);
    const [distViewMode, setDistViewMode] = useState<DistributionViewMode>("grouped");
    const [analysisMetrics, setAnalysisMetrics] = useState<AnalysisMetricsData | null>(null);
    const [analysisMetricsError, setAnalysisMetricsError] = useState<string | null>(null);
    const [statsLoading, setStatsLoading] = useState(false);
    const [metricsRetry, setMetricsRetry] = useState(0);
    const [selectedNumericField, setSelectedNumericField] = useState("");
    const [selectedCategoricalField, setSelectedCategoricalField] = useState("");
    const analysisTarget = experiment?.analysisTarget?.target;
    const [chartTab, setChartTab] = useState(analysisTarget?.kind === "proportion" ? "dist" : "mean");

    const meanChartRef = useRef<ECharts | null>(null);
    const distChartRef = useRef<ECharts | null>(null);
    const errorChartRef = useRef<ECharts | null>(null);
    const representNumericChartRef = useRef<ECharts | null>(null);
    const representCategoricalChartRef = useRef<ECharts | null>(null);
    const zoomChartRef = useRef<ECharts | null>(null);

    const samplingResultsKey = useMemo(
        () => JSON.stringify(experiment?.samplingResults ?? null),
        [experiment?.samplingResults],
    );
    const isPpsUnavailable = Boolean(experiment?.samplingResults?.pps?.unavailable);
    const samplingPolicy = useMemo(
        () => resolveSamplingPolicy(experiment?.samplingPolicy),
        [experiment?.samplingPolicy],
    );
    const isPpsDisabled = samplingPolicy.methods.pps === "disabled";
    const completedAnalysisMethods = useMemo<MethodKey[]>(
        () =>
            SAMPLING_METHODS.filter(
                (method) =>
                    samplingPolicy.methods[method] !== "disabled"
                    && isCompletedSamplingResult(experiment?.samplingResults?.[method]),
            ),
        [experiment?.samplingResults, samplingPolicy],
    );
    const hasPpsCompleted = completedAnalysisMethods.includes("pps");

    const minLength = 100;
    const maxLength = 5000;
    const reportTextLength = useMemo(() => getRichTextPlainLength(reportContent), [reportContent]);
    const isValidLength = reportTextLength >= minLength && reportTextLength <= maxLength;
    const reportLengthHint =
        reportTextLength > maxLength
            ? `已超出 ${reportTextLength - maxLength} 字，请精简后继续`
            : reportTextLength < minLength
                ? `还需至少 ${minLength - reportTextLength} 字`
                : "字数符合要求，请检查结论与数据";

    const numericFields = analysisMetrics?.numericFields ?? [];
    const categoricalFields = analysisMetrics?.categoricalFields ?? [];
    const reportedPpsMonteCarloReplicates = analysisMetrics?.ppsMonteCarloReplicates;
    const ppsMonteCarloReplicates = reportedPpsMonteCarloReplicates ?? 512;
    const ppsStandardErrorMode =
        analysisMetrics?.ppsStandardErrorMode
        ?? (typeof reportedPpsMonteCarloReplicates === "number" && reportedPpsMonteCarloReplicates > 0
            ? "monte_carlo"
            : null);
    const isPpsCensus = hasPpsCompleted && ppsStandardErrorMode === "census_exact";
    const ppsStandardErrorNotice =
        ppsStandardErrorMode === "census_exact"
            ? "PPS 本次为全体入样，每个单位的包含概率均为 1，设计标准误精确为 0；该结果未执行 Monte Carlo 重复抽样。"
            : ppsStandardErrorMode === "systematic_exact"
                ? "PPS 标准误通过遍历固定包含概率系统抽样的全部随机起点区间计算，不含有限次重复抽样的模拟误差；Hájek 比估计仍可能有偏，标准误不能保证正态区间覆盖。"
                : `PPS 标准误是 ${ppsMonteCarloReplicates} 次重复抽样的 Monte Carlo 估计（按 R−1 计算重复间标准差），仍有模拟误差。`;
    const ppsStandardErrorDescription = isPpsUnavailable
        ? "PPS 本任务按规则跳过，不计算设计标准误。"
        : ppsStandardErrorMode === "census_exact"
            ? "PPS 为全体入样，每个单位的包含概率均为 1，设计标准误精确为 0，未执行 Monte Carlo 重复抽样。"
            : ppsStandardErrorMode === "systematic_exact"
                ? "PPS 按全部随机起点区间及其概率计算 Hájek 比估计的设计标准误；比估计可能有偏。"
                : ppsStandardErrorMode === "monte_carlo"
                    ? `PPS 为 ${ppsMonteCarloReplicates} 次重复抽样的 Monte Carlo 估计（重复间标准差使用 R−1），有限重复次数会带来模拟误差。`
                    : analysisMetrics
                        ? "PPS 当前没有可计算设计标准误的完整数值字段。"
                        : "PPS 设计标准误的计算方式正在加载。";

    useEffect(() => {
        const preferred = analysisTarget?.kind === "mean" ? analysisTarget.field : "";
        setSelectedNumericField((current) => preferAnalysisField(numericFields, current, preferred));
    }, [analysisTarget, numericFields]);

    useEffect(() => {
        const preferred = analysisTarget?.kind === "proportion" ? analysisTarget.field : "";
        setSelectedCategoricalField((current) => preferAnalysisField(categoricalFields, current, preferred));
    }, [analysisTarget, categoricalFields]);

    useEffect(() => {
        if (exportType !== "all" && !completedAnalysisMethods.includes(exportType)) setExportType("all");
    }, [completedAnalysisMethods, exportType]);

    useEffect(() => {
        let cancelled = false;
        const controller = new AbortController();

        async function loadAnalysisMetrics() {
            if (!experiment?.taskId) return;
            if (!cancelled) {
                setStatsLoading(true);
                setAnalysisMetricsError(null);
            }
            try {
                const res = await experimentApi.getAnalysisMetrics(experiment.taskId, controller.signal);
                if (cancelled) return;

                if (res.success && res.data) {
                    setAnalysisMetrics(res.data);
                    setAnalysisMetricsError(null);
                    return;
                }

                const message = res.error?.message
                    ? `分析指标加载失败：${res.error.message}`
                    : "分析指标加载失败，请重试加载";
                setAnalysisMetrics(null);
                setAnalysisMetricsError(message);
                toast.error(message);
            } catch (error) {
                if (cancelled) return;
                console.error("Failed to load analysis metrics:", error);
                setAnalysisMetrics(null);
                const message = "分析指标加载失败，请重试加载";
                setAnalysisMetricsError(message);
                toast.error(message);
            } finally {
                if (!cancelled) {
                    setStatsLoading(false);
                }
            }
        }

        void loadAnalysisMetrics();

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [experiment?.taskId, samplingResultsKey, metricsRetry]);

    const {
        meanRows,
        errorRows,
        distributionRows,
        representativenessRows,
        meanSeries,
        errorSeries,
        distributionSeries,
        representSeries,
    } = useAnalysisChartData({
        analysisMetrics,
        completedAnalysisMethods,
        numericFields,
        categoricalFields,
        selectedNumericField,
        selectedCategoricalField,
    });

    const target = analysisMetrics?.target;
    const plannedConfidenceLevel = normalizeConfidenceLevel(
        String(target?.confidenceLevel ?? experiment?.samplePlan?.confidenceLevel ?? "95"),
    );
    const plannedZ = zForConfidenceLevel(plannedConfidenceLevel);
    const meanIntervalLabel = `${plannedConfidenceLevel}% 教学误差带（±${plannedZ} SE，不保证覆盖率）`;

    const selectedNumericUnit = useMemo(() => {
        if (!selectedNumericField || !target) return undefined;
        if (
            target.contract.contract.target.kind === "mean"
            && target.contract.contract.target.field === selectedNumericField
            && target.unit
        ) {
            return target.unit;
        }
        return undefined;
    }, [selectedNumericField, target]);

    const meanOption = useMemo<EChartsCoreOption>(
        () => buildMeanChartOption({
            analysisMetrics,
            completedAnalysisMethods,
            selectedNumericField,
            selectedNumericUnit,
            plannedZ,
            meanIntervalLabel,
        }),
        [analysisMetrics, completedAnalysisMethods, selectedNumericField, selectedNumericUnit, plannedZ, meanIntervalLabel],
    );

    const distOption = useMemo<EChartsCoreOption>(
        () => buildDistributionChartOption({ distViewMode, distributionRows, distributionSeries }),
        [distViewMode, distributionRows, distributionSeries],
    );

    const errorOption = useMemo<EChartsCoreOption>(
        () => buildStandardErrorChartOption({
            analysisMetrics,
            completedAnalysisMethods,
            selectedNumericField,
            selectedNumericUnit,
        }),
        [analysisMetrics, completedAnalysisMethods, selectedNumericField, selectedNumericUnit],
    );

    const representNumericOption = useMemo<EChartsCoreOption>(
        () => buildDeviationBarOption(representativenessRows.numeric, representSeries, "%"),
        [representativenessRows.numeric, representSeries],
    );

    const representCategoricalOption = useMemo<EChartsCoreOption>(
        () => buildDeviationBarOption(representativenessRows.categorical, representSeries, "百分点"),
        [representativenessRows.categorical, representSeries],
    );

    const representRadarOption = useMemo<EChartsCoreOption | null>(
        () => buildRepresentativenessRadarOption(representativenessRows, representSeries),
        [representativenessRows, representSeries],
    );

    const chartConfig = useMemo<
        Record<
            Exclude<ZoomChartType, null>,
            {
                title: string;
                rows: ChartRow[];
                series: ChartSeries[];
                option: EChartsCoreOption;
                chartRef: MutableRefObject<ECharts | null>;
                unit?: string;
                notes?: string[];
                emptyMessage: string;
                downloadFileName: string;
            }
        >
    >(
        () => ({
            mean: {
                title: "均值对比",
                rows: meanRows,
                series: meanSeries,
                option: meanOption,
                chartRef: meanChartRef,
                unit: selectedNumericUnit,
                emptyMessage: "暂无可用于均值分析的数值字段",
                downloadFileName: `mean_${sanitizeFileName(selectedNumericField)}.svg`,
            },
            dist: {
                title: "分布对比",
                rows: distributionRows,
                series: distributionSeries,
                option: distOption,
                chartRef: distChartRef,
                unit: "%",
                emptyMessage: "暂无可用于分布分析的分类字段",
                downloadFileName: `distribution_${sanitizeFileName(selectedCategoricalField)}.svg`,
            },
            error: {
                title: "设计标准误",
                rows: errorRows,
                series: errorSeries,
                option: errorOption,
                chartRef: errorChartRef,
                unit: selectedNumericUnit,
                emptyMessage: "暂无可用于标准误分析的数值字段",
                downloadFileName: `error_${sanitizeFileName(selectedNumericField)}.svg`,
            },
            representNumeric: {
                title: "数值均值相对偏差（%）",
                rows: representativenessRows.numeric,
                series: representSeries,
                option: representNumericOption,
                chartRef: representNumericChartRef,
                unit: "%",
                notes: ["数值：|估计−总体均值|/|总体均值| × 100%；总体均值为零时不展示。", DEVIATION_DISCLAIMER],
                emptyMessage: "暂无可用于均值相对偏差分析的数据",
                downloadFileName: "population-deviation-numeric.svg",
            },
            representCategorical: {
                title: "分类分布偏差（百分点）",
                rows: representativenessRows.categorical,
                series: representSeries,
                option: representCategoricalOption,
                chartRef: representCategoricalChartRef,
                unit: "百分点",
                notes: ["分类：完整类别空间上各类占比绝对差的平均（单位：百分点）。", DEVIATION_DISCLAIMER],
                emptyMessage: "暂无可用于分类分布偏差分析的数据",
                downloadFileName: "population-deviation-categorical.svg",
            },
        }),
        [
            meanRows,
            meanSeries,
            meanOption,
            selectedNumericUnit,
            distributionRows,
            distributionSeries,
            distOption,
            errorRows,
            errorSeries,
            errorOption,
            representSeries,
            representativenessRows,
            representNumericOption,
            representCategoricalOption,
            selectedNumericField,
            selectedCategoricalField,
        ],
    );

    const activeZoom = zoomChart ? chartConfig[zoomChart] : null;

    const distModeToggle = (
        <div
            role="group"
            aria-label="分布对比视图切换"
            className="inline-flex items-center gap-1 rounded-control bg-muted p-1"
        >
            <Button
                type="button"
                size="sm"
                variant={distViewMode === "grouped" ? "secondary" : "ghost"}
                className="h-8 px-2.5 text-meta"
                aria-pressed={distViewMode === "grouped"}
                data-testid="student-analysis-dist-mode-grouped"
                onClick={() => setDistViewMode("grouped")}
            >
                分组柱状
            </Button>
            <Button
                type="button"
                size="sm"
                variant={distViewMode === "stacked" ? "secondary" : "ghost"}
                className="h-8 px-2.5 text-meta"
                aria-pressed={distViewMode === "stacked"}
                data-testid="student-analysis-dist-mode-stacked"
                onClick={() => setDistViewMode("stacked")}
            >
                100% 堆叠
            </Button>
        </div>
    );

    const handleSubmit = async () => {
        if (!isValidLength || staleAnalysisReferences.length > 0 || isSubmitting || refreshRequired) return;
        setIsSubmitting(true);
        try {
            const stageNum = experiment?.currentStage === 4 ? 4 : 5;
            const success = await completeStage(stageNum, { reportContent, analysisReferences });
            if (!success) return;
            clearDraft.clear();
            onSubmit();
        } finally {
            setIsSubmitting(false);
        }
    };

    const insertBusinessReportOutline = () => {
        if (reportTextLength > 20) {
            toast.info("编辑器中已有正文内容，请直接在现有内容上补充");
            return;
        }
        const decisionText =
            experiment?.studyContract?.contract.businessDecision
            ?? experiment?.studyContract?.contract.researchQuestion
            ?? "本次商业调研课题";
        const starter = `<h3>一、商业管理问题与核心结论摘要</h3><p>围绕「${decisionText}」，本团队完成了从首轮试投探底、回收质检清洗到二轮抽样调优的闭环实证调研。最终核心结论与经营建议如下：</p><h3>二、首轮试投诊断与二轮抽样调优复盘</h3><p>首轮试投中暴露的主要非抽样误差与结构偏差包括：……；针对上述问题，我们在正式轮采取了修订问卷、代入实测无回答率与样本方差重算样本量、以及升级分层/PPS/系统抽样策略等措施，使有效回收率与标准误显著改善。</p><h3>三、主指标点估计、教学误差带与方法效率对比</h3><p>对比正式轮不同抽样方法及质检清洗前后、无回答权重校准后的点估计与 ${meanIntervalLabel}：……</p><h3>四、细分客群交叉洞察与商业落地建议</h3><p>结合客群交叉分析结果，针对不同细分客群提出以下具体定价/运营/资源配置建议，并说明模型假设边界：……</p>`;
        setReportContent(starter);
        toast.success("已插入商务决策报告结构框架，请结合左侧实测数据补充具体数值与结论");
    };

    const handleExport = async (type: MethodKey | "all") => {
        if (!experiment?.taskId || isExporting) return;
        setIsExporting(true);
        setExportError(null);
        try {
            await downloadStudentFile(`/api/student/tasks/${experiment.taskId}/export?type=${type}`, `sampling_${type}.csv`);
            setExportOpen(false);
        } catch (error) {
            console.error("Export failed:", error);
            setExportError("数据导出失败，请检查网络后重试。报告草稿已保留。");
        } finally {
            setIsExporting(false);
        }
    };

    const downloadChart = (type: Exclude<ZoomChartType, null>) => {
        const cfg = chartConfig[type];
        if (cfg.rows.length === 0) return;
        const activeInstance = zoomChart === type && zoomChartRef.current ? zoomChartRef.current : cfg.chartRef.current;
        downloadChartAsSvg({
            title: cfg.title,
            rows: cfg.rows,
            series: cfg.series,
            fileName: cfg.downloadFileName,
            unit: cfg.unit,
            notes: cfg.notes,
            echartInstance: activeInstance,
        });
    };

    const switchWorkspace = (value: string) => setWorkspace(value as AnalysisWorkspace);

    return (
        <div className="min-w-0 space-y-5" data-testid="student-stage-analysis-report">
            <Tabs value={workspace} onValueChange={switchWorkspace} className="min-w-0 space-y-5">
                <div ref={workspaceNavigationRef} className="scroll-mt-36 flex flex-wrap items-center justify-between gap-2">
                    <TabsList
                        variant="segmented"
                        aria-label="分析与报告工作区"
                        className="flex h-auto flex-wrap gap-1"
                        data-testid="student-analysis-workspace-tabs"
                    >
                        <TabsTrigger value="overview" className="min-h-10 px-3 text-label" data-testid="student-analysis-workspace-overview">
                            研究目标推断
                        </TabsTrigger>
                        <TabsTrigger value="charts" className="min-h-10 px-3 text-label" data-testid="student-analysis-section-tab-charts">
                            多维图表对比
                        </TabsTrigger>
                        <TabsTrigger value="univariate" className="min-h-10 px-3 text-label" data-testid="student-analysis-workspace-univariate">
                            客群交叉与单变量分析
                        </TabsTrigger>
                        <TabsTrigger value="report" className="min-h-10 gap-1.5 px-3 text-label" data-testid="student-analysis-workspace-report">
                            <FileText className="h-4 w-4" />
                            商业决策报告
                        </TabsTrigger>
                    </TabsList>
                    <Button type="button" variant="outline" size="sm" onClick={() => setExportOpen(true)}>
                        <Download className="h-4 w-4" />
                        导出数据
                    </Button>
                </div>

                {analysisMetricsError && (
                    <div
                        role="alert"
                        className="flex flex-wrap items-center gap-3 rounded-surface border border-destructive-border bg-destructive-muted p-4 text-label text-destructive"
                        data-testid="student-analysis-metrics-error"
                    >
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span className="min-w-0 flex-1">{analysisMetricsError}。报告草稿仍可继续编辑。</span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={statsLoading}
                            data-testid="student-analysis-metrics-retry"
                            onClick={() => setMetricsRetry((value) => value + 1)}
                        >
                            重试加载
                        </Button>
                    </div>
                )}
                {statsLoading && (
                    <p role="status" className="flex items-center gap-2 text-label text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        正在计算分析指标，可先撰写报告。
                    </p>
                )}
                {(analysisMetrics?.excludedNumericFields?.length ?? 0) > 0 && (
                    <div
                        className="rounded-surface border border-warning-border bg-warning-muted p-3 text-meta text-warning"
                        data-testid="student-analysis-invalid-numeric-warning"
                    >
                        数值字段 {analysisMetrics!.excludedNumericFields!.join("、")} 含空值、非数值或超出可靠浮点精度范围，已停止该字段的均值与标准误分析。请联系教师修正总体数据。
                    </div>
                )}

                <TabsContent value="overview" className="min-w-0 space-y-5">
                    <Card variant="elevated" className="min-w-0 gap-0 py-0">
                        <CardContent className="p-5">
                            {target ? (
                                <TargetMetricsPanel target={target} methods={completedAnalysisMethods} />
                            ) : (
                                <div className="space-y-3 py-6">
                                    <h2 className="text-section-title font-semibold">研究目标结果</h2>
                                    <p className="text-label text-muted-foreground">
                                        {statsLoading
                                            ? "正在准备目标估计与精度比较…"
                                            : "暂时没有研究目标的完整指标。可以查看已有图表和抽样记录。"}
                                    </p>
                                    <Button type="button" variant="outline" size="sm" onClick={() => setWorkspace("charts")}>
                                        查看图表探索
                                    </Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                    {target && <TargetEstimateComparisonCard target={target} methods={completedAnalysisMethods} />}
                    {(experiment?.waves?.length ?? 0) > 0 && (
                        <details
                            open={wavesReviewOpen}
                            data-testid="student-analysis-waves-section"
                            className="rounded-surface border border-outline-variant bg-surface-container-low p-5"
                        >
                            <summary
                                className="cursor-pointer text-label font-semibold text-foreground"
                                data-testid="student-analysis-workspace-waves"
                                onClick={(event) => {
                                    event.preventDefault();
                                    setWavesReviewOpen((prev) => !prev);
                                }}
                            >
                                多轮质检与校准演进复盘（共 {experiment!.waves!.length} 轮）
                            </summary>
                            {wavesReviewOpen && (
                                <div className="mt-4 min-w-0">
                                    <WaveLoopSnapshot
                                        waves={experiment?.waves ?? []}
                                        adjustmentPlan={experiment?.adjustmentPlan ?? null}
                                        analysisTarget={experiment?.analysisTarget ?? null}
                                        unitLabel={target?.unit ?? ""}
                                        confidenceLevel={plannedConfidenceLevel}
                                    />
                                </div>
                            )}
                        </details>
                    )}
                    <details className="px-5 py-2">
                        <summary className="cursor-pointer text-label font-semibold">计算口径与解释限制</summary>
                        <div className="mt-3 space-y-3 text-meta leading-relaxed text-muted-foreground">
                            <p data-testid="student-analysis-oracle-notice">
                                本实验使用完整虚拟总体演示抽样设计，因此可以对照总体真值并计算设计层面的误差。现实调查通常看不到未入样单位，需使用与抽样设计匹配的权重和方差估计。样本量、设计效应和无回答率计算均是基于页面所列假设的规划近似，不替代预调查、抽样框评估和专业统计设计。
                                {analysisMetrics && hasPpsCompleted && ppsStandardErrorMode && ppsStandardErrorNotice}
                            </p>
                            <SamplingObservationNotice nonResponseRate={experiment?.samplePlan?.nonResponseRate} />
                            <p>
                                {isPpsDisabled
                                    ? "PPS 已由教师设为不适用，不纳入方法间比较。"
                                    : isPpsUnavailable
                                        ? "没有合格的 PPS 规模变量，PPS 已按规则跳过。"
                                        : isPpsCensus
                                            ? "PPS 本次覆盖完整总体，当前结果没有抽样误差；这不代表非普查情形下也具有相同精度。"
                                            : hasPpsCompleted
                                                ? "PPS 使用可能存在小样本偏差的 Hájek 比估计。"
                                                : "本次未选择 PPS，只比较实际完成的方法。"}
                            </p>
                            <p>分布和总体对照偏差描述的是当前样本与已知虚拟总体的差异，不能单独证明无偏或整体代表性。</p>
                        </div>
                    </details>
                </TabsContent>

                <TabsContent value="charts" className="min-w-0">
                    <MultiDimChartsWorkspace
                        chartTab={chartTab}
                        setChartTab={setChartTab}
                        hasPpsCompleted={hasPpsCompleted}
                        isPpsCensus={isPpsCensus}
                        ppsStandardErrorDescription={ppsStandardErrorDescription}
                        numericFields={numericFields}
                        categoricalFields={categoricalFields}
                        selectedNumericField={selectedNumericField}
                        setSelectedNumericField={setSelectedNumericField}
                        selectedCategoricalField={selectedCategoricalField}
                        setSelectedCategoricalField={setSelectedCategoricalField}
                        selectedNumericUnit={selectedNumericUnit}
                        distModeToggle={distModeToggle}
                        representRadarOption={representRadarOption}
                        chartConfig={chartConfig}
                        onZoom={setZoomChart}
                        onDownload={downloadChart}
                    />
                </TabsContent>

                <TabsContent value="univariate" forceMount className="min-w-0 data-[state=inactive]:hidden">
                    {experiment?.taskId && (
                        <UnivariateWorkspace
                            taskId={experiment.taskId}
                            observedVersion={experiment.version}
                            completedMethods={completedAnalysisMethods}
                            waves={experiment.waves}
                            activeWaveNumber={experiment.activeWaveNumber}
                            references={analysisReferences}
                            refreshRequired={refreshRequired}
                            onReferencesChange={setAnalysisReferences}
                            onRefreshRequired={requireRefresh}
                            onStaleReferencesChange={setStaleAnalysisReferences}
                        />
                    )}
                </TabsContent>

                <TabsContent value="report" forceMount className="min-w-0 data-[state=inactive]:hidden">
                    <DecisionReportWorkspace
                        minLength={minLength}
                        maxLength={maxLength}
                        reportContent={reportContent}
                        setReportContent={setReportContent}
                        onInsertOutline={insertBusinessReportOutline}
                        target={target}
                        completedAnalysisMethods={completedAnalysisMethods}
                        samplePlan={experiment?.samplePlan ?? null}
                        samplingResults={experiment?.samplingResults ?? null}
                        populationSize={populationSize}
                        samplingPolicy={samplingPolicy}
                        onJumpOverview={() => setWorkspace("overview")}
                    />
                </TabsContent>
            </Tabs>

            <StageActions>
                <Button variant="outline" onClick={onPrev} data-testid="student-analysis-prev">
                    <ChevronLeft className="h-4 w-4" />
                    查看正式轮投放
                </Button>
                {workspace === "report" ? (
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        {staleAnalysisReferences.length > 0 && (
                            <div role="alert" className="flex flex-wrap items-center gap-2 text-meta text-warning">
                                <span>
                                    有 {staleAnalysisReferences.length} 条已引用分析来源过期。请到“客群交叉与单变量分析”明确移除或重新运行后再保存。
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2.5 text-meta"
                                    onClick={() => setWorkspace("univariate")}
                                >
                                    前往处理
                                </Button>
                            </div>
                        )}
                        <p
                            className={`text-meta ${
                                reportTextLength > maxLength
                                    ? "text-destructive"
                                    : isValidLength
                                        ? "text-success"
                                        : "text-muted-foreground"
                            }`}
                            role="status"
                            data-testid="student-analysis-length-status"
                        >
                            <span className="tabular-nums">
                                {reportTextLength} / {maxLength} 字
                            </span>{" "}
                            · {reportLengthHint}
                        </p>
                        <Button
                            type="button"
                            onClick={handleSubmit}
                            disabled={!isValidLength || staleAnalysisReferences.length > 0 || isSubmitting || refreshRequired}
                            data-testid="student-analysis-preview"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    正在保存报告…
                                </>
                            ) : (
                                <>
                                    <Send className="h-4 w-4" />
                                    保存并预览报告
                                </>
                            )}
                        </Button>
                    </div>
                ) : (
                    <Button type="button" onClick={() => setWorkspace("report")} data-testid="student-analysis-write">
                        继续：撰写报告
                        <ArrowRight className="h-4 w-4" />
                    </Button>
                )}
            </StageActions>

            <ExportSamplingDataDialog
                open={exportOpen}
                onOpenChange={setExportOpen}
                exportType={exportType}
                setExportType={setExportType}
                isExporting={isExporting}
                exportError={exportError}
                completedAnalysisMethods={completedAnalysisMethods}
                onExport={handleExport}
            />

            <ZoomChartDialog
                zoomChart={zoomChart}
                onClose={() => setZoomChart(null)}
                activeZoom={activeZoom}
                distModeToggle={distModeToggle}
                zoomChartRef={zoomChartRef}
                onDownload={downloadChart}
            />
        </div>
    );
}

export default AnalysisReport;
