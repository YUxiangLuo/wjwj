import { useMemo } from "react";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { EChartBox } from "../EChartBox";
import type { EChartsCoreOption, ExecutiveChartOption } from "../echarts-core";
import {
    CHART_FONT_FAMILY,
    buildExecutiveCategoryAxis,
    buildExecutiveGrid,
    buildExecutiveTooltip,
    buildExecutiveValueAxis,
    getExecutiveChartTokens,
} from "../echarts-theme";
import { escapeHtml, sanitizeCount, sanitizeNullableScore } from "./portal-chart-shared";

export interface GradeAnalyticsFunnelInput {
    total: number;
    notStarted: number;
    inProgress: number;
    pendingGrading: number;
    graded: number;
    rejected: number;
}

export interface GradeAnalyticsScoresInput {
    count: number;
    average: number | null;
    median: number | null;
    componentAverages: {
        questionnaire: number | null;
        process: number | null;
        report: number | null;
    };
    bands: Array<{ label: string; count: number }>;
}

export function GradeSubmissionFunnelCard({
    funnel,
}: {
    funnel: GradeAnalyticsFunnelInput;
}) {
    const tokens = getExecutiveChartTokens();

    const metrics = useMemo(() => {
        const notStarted = sanitizeCount(funnel.notStarted);
        const inProgress = sanitizeCount(funnel.inProgress);
        const pendingGrading = sanitizeCount(funnel.pendingGrading);
        const graded = sanitizeCount(funnel.graded);
        const rejected = sanitizeCount(funnel.rejected);
        const computedTotal = notStarted + inProgress + pendingGrading + graded + rejected;
        const total = Math.max(sanitizeCount(funnel.total), computedTotal);

        const started = inProgress + pendingGrading + graded + rejected;
        const submittedTotal = pendingGrading + graded + rejected;

        const stages = [
            {
                name: "应交任务人次",
                value: total,
                overallPct: total > 0 ? 100 : 0,
                stepPct: total > 0 ? 100 : 0,
                detail: `未开始 ${notStarted} 人次 · 已进入流程 ${started} 人次`,
                color: tokens.chart2,
            },
            {
                name: "已启动实训",
                value: started,
                overallPct: total > 0 ? (started / total) * 100 : 0,
                stepPct: total > 0 ? (started / total) * 100 : 0,
                detail: `实训进行中 ${inProgress} 人次 · 已提交报告 ${submittedTotal} 人次`,
                color: tokens.chart3,
            },
            {
                name: "已提交报告",
                value: submittedTotal,
                overallPct: total > 0 ? (submittedTotal / total) * 100 : 0,
                stepPct: started > 0 ? (submittedTotal / started) * 100 : 0,
                detail: `待批改 ${pendingGrading} · 已批改 ${graded} · 已驳回 ${rejected}`,
                color: tokens.chart5,
            },
            {
                name: "已批改归档",
                value: graded,
                overallPct: total > 0 ? (graded / total) * 100 : 0,
                stepPct: submittedTotal > 0 ? (graded / submittedTotal) * 100 : 0,
                detail: `占已提交报告 ${submittedTotal > 0 ? ((graded / submittedTotal) * 100).toFixed(1) : "0.0"}%`,
                color: tokens.chart7,
            },
        ];

        const statusBreakdown = [
            { label: "未开始", count: notStarted, dotClass: "bg-chart-1" },
            { label: "进行中", count: inProgress, dotClass: "bg-chart-2" },
            { label: "待批改", count: pendingGrading, dotClass: "bg-chart-6" },
            { label: "已批改", count: graded, dotClass: "bg-chart-7" },
            { label: "已驳回", count: rejected, dotClass: "bg-chart-8" },
        ];

        return { total, stages, statusBreakdown };
    }, [funnel, tokens]);

    const funnelOption = useMemo<ExecutiveChartOption>(() => {
        const safeMax = Math.max(1, metrics.total);
        return {
            animation: false,
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "item",
                    formatter: (params: unknown) => {
                        const data = (
                            params as {
                                marker?: string;
                                data?: (typeof metrics.stages)[number];
                            }
                        )?.data;
                        if (!data) return "";
                        return [
                            `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(data.name)}</div>`,
                            `<div>累计规模：<strong>${data.value} 人次</strong></div>`,
                            `<div>占应交总人次：<strong>${data.overallPct.toFixed(1)}%</strong> · 环节转化率：<strong>${data.stepPct.toFixed(1)}%</strong></div>`,
                            `<div style="margin-top:4px;color:${tokens.mutedForeground};">${escapeHtml(data.detail)}</div>`,
                        ].join("");
                    },
                },
                tokens,
            ),
            series: [
                {
                    name: "学生任务状态转化漏斗",
                    type: "funnel",
                    left: "4%",
                    top: 12,
                    bottom: 12,
                    width: "54%",
                    min: 0,
                    max: safeMax,
                    minSize: "24%",
                    maxSize: "96%",
                    sort: "none",
                    gap: 4,
                    label: {
                        show: true,
                        position: "right",
                        color: tokens.foreground,
                        fontFamily: CHART_FONT_FAMILY,
                        fontSize: 12,
                        formatter: (params: unknown) => {
                            const data = (
                                params as { data?: (typeof metrics.stages)[number] }
                            )?.data;
                            if (!data) return "";
                            return `${data.name}  ${data.value} (${Math.round(data.overallPct)}%)`;
                        },
                    },
                    labelLine: {
                        show: true,
                        length: 10,
                        lineStyle: {
                            color: tokens.border,
                            width: 1,
                        },
                    },
                    itemStyle: {
                        borderColor: tokens.card,
                        borderWidth: 1.5,
                    },
                    data: metrics.stages.map((stage) => ({
                        ...stage,
                        itemStyle: {
                            color: stage.color,
                        },
                    })),
                },
            ],
        };
    }, [metrics.stages, metrics.total, tokens]);

    return (
        <Card className="min-w-0">
            <CardHeader className="border-b border-border pb-4">
                <CardTitle className="text-body text-foreground">学生任务状态漏斗</CardTitle>
                <p className="mt-1 text-meta text-muted-foreground">
                    同一学生参与多个实验任务时按多个人次计算，展示实训启动、提交与批改转化率。
                </p>
            </CardHeader>
            <CardContent className="space-y-3 pt-4">
                <EChartBox
                    option={funnelOption}
                    height={224}
                    fallbackWidth={420}
                    ariaLabel="学生任务状态转化漏斗图"
                    testId="teacher-grade-funnel-chart"
                    srSummary={
                        <table aria-label="学生任务状态漏斗摘要表">
                            <thead>
                                <tr>
                                    <th scope="col">转化环节</th>
                                    <th scope="col">人次</th>
                                    <th scope="col">占总人次比例</th>
                                </tr>
                            </thead>
                            <tbody>
                                {metrics.stages.map((stage) => (
                                    <tr key={stage.name}>
                                        <th scope="row">{stage.name}</th>
                                        <td>{stage.value}</td>
                                        <td>{stage.overallPct.toFixed(1)}%</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    }
                />
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    {metrics.statusBreakdown.map((item) => (
                        <div
                            key={item.label}
                            className="inline-flex items-center gap-1.5 rounded-control bg-muted px-2.5 py-1 text-meta"
                        >
                            <span
                                aria-hidden="true"
                                className={cn("h-2 w-2 shrink-0 rounded-circle", item.dotClass)}
                            />
                            <span className="text-muted-foreground">{item.label}</span>
                            <span className="font-mono font-medium tabular-nums text-foreground">
                                {item.count}
                            </span>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}

function mapScoreToHistogramAxis(score: number): number {
    const clamped = Math.max(0, Math.min(100, score));
    if (clamped < 60) {
        return 50 + (clamped / 60) * 10;
    }
    return clamped;
}

export function resolveHistogramMarkLineAlign(
    score: number,
): "left" | "center" | "right" {
    if (score > 93) return "right";
    if (score < 55) return "left";
    return "center";
}

export function GradeScoreHistogramCard({
    scores,
}: {
    scores: GradeAnalyticsScoresInput;
}) {
    const tokens = getExecutiveChartTokens();

    const normalizedBands = useMemo(() => {
        const defaultLabels = ["<60", "60–69", "70–79", "80–89", "90–100"];
        const source =
            scores.bands.length > 0
                ? scores.bands
                : defaultLabels.map((label) => ({ label, count: 0 }));
        const bandColors = [
            tokens.chart8,
            tokens.chart5,
            tokens.chart3,
            tokens.chart2,
            tokens.chart7,
        ];
        const gradedCount = Math.max(
            sanitizeCount(scores.count),
            source.reduce((sum, item) => sum + sanitizeCount(item.count), 0),
        );
        return {
            gradedCount,
            rows: source.map((item, idx) => {
                const count = sanitizeCount(item.count);
                return {
                    label: item.label,
                    count,
                    pct: gradedCount > 0 ? (count / gradedCount) * 100 : 0,
                    color: bandColors[idx % bandColors.length]!,
                };
            }),
        };
    }, [scores.bands, scores.count, tokens]);

    const average = sanitizeNullableScore(scores.average);
    const median = sanitizeNullableScore(scores.median);

    const histogramOption = useMemo<EChartsCoreOption>(() => {
        const maxBandCount = Math.max(0, ...normalizedBands.rows.map((item) => item.count));
        const yMax = Math.max(4, Math.ceil(maxBandCount * 1.25));

        const markLines: Array<Record<string, unknown>> = [];
        const bothPresent = average !== null && median !== null;
        const nearlyIdentical = bothPresent && Math.abs(average - median) < 0.1;
        const closeTogether =
            bothPresent
            && !nearlyIdentical
            && Math.abs(mapScoreToHistogramAxis(average) - mapScoreToHistogramAxis(median)) < 15;

        if (nearlyIdentical && average !== null) {
            markLines.push({
                name: "均值与中位数",
                xAxis: mapScoreToHistogramAxis(average),
                lineStyle: {
                    color: tokens.primary,
                    width: 1.75,
                    type: "dashed",
                },
                label: {
                    show: true,
                    position: "end",
                    distance: 4,
                    rotate: 0,
                    align: resolveHistogramMarkLineAlign(average),
                    color: tokens.primary,
                    fontFamily: CHART_FONT_FAMILY,
                    fontSize: 12,
                    fontWeight: 600,
                    formatter: `均值/中位 ${average.toFixed(1)}`,
                },
            });
        } else {
            if (average !== null) {
                markLines.push({
                    name: "总分均值",
                    xAxis: mapScoreToHistogramAxis(average),
                    lineStyle: {
                        color: tokens.primary,
                        width: 1.75,
                        type: "dashed",
                    },
                    label: {
                        show: true,
                        position: "end",
                        distance: closeTogether ? 20 : 4,
                        rotate: 0,
                        align: resolveHistogramMarkLineAlign(average),
                        color: tokens.primary,
                        fontFamily: CHART_FONT_FAMILY,
                        fontSize: 12,
                        fontWeight: 600,
                        formatter: `均值 ${average.toFixed(1)}`,
                    },
                });
            }
            if (median !== null) {
                markLines.push({
                    name: "总分中位数",
                    xAxis: mapScoreToHistogramAxis(median),
                    lineStyle: {
                        color: tokens.auxiliary,
                        width: 1.75,
                        type: "dashed",
                    },
                    label: {
                        show: true,
                        position: "end",
                        distance: 4,
                        rotate: 0,
                        align: resolveHistogramMarkLineAlign(median),
                        color: tokens.auxiliaryStrong,
                        fontFamily: CHART_FONT_FAMILY,
                        fontSize: 12,
                        fontWeight: 600,
                        formatter: `中位 ${median.toFixed(1)}`,
                    },
                });
            }
        }

        return {
            animation: false,
            grid: buildExecutiveGrid({
                left: 10,
                right: 16,
                top: closeTogether ? 46 : 30,
                bottom: 8,
                containLabel: true,
            }),
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "axis",
                    formatter: (params: unknown) => {
                        const list = Array.isArray(params) ? params : [params];
                        const barItem = list.find(
                            (entry) =>
                                (entry as { seriesName?: string })?.seriesName === "总分区间分布",
                        ) as
                            | { data?: (typeof normalizedBands.rows)[number] }
                            | undefined;
                        const row = barItem?.data;
                        if (!row) return "";
                        const lines = [
                            `<div style="font-weight:600;margin-bottom:4px;">分数段：${escapeHtml(row.label)} 分</div>`,
                            `<div>已批改份数：<strong>${row.count} 份</strong>（占比 ${row.pct.toFixed(1)}%）</div>`,
                        ];
                        if (average !== null || median !== null) {
                            const summaryParts: string[] = [];
                            if (average !== null) summaryParts.push(`均值 ${average.toFixed(1)}`);
                            if (median !== null) summaryParts.push(`中位数 ${median.toFixed(1)}`);
                            lines.push(
                                `<div style="margin-top:4px;color:${tokens.mutedForeground};">${summaryParts.join(" · ")}</div>`,
                            );
                        }
                        return lines.join("");
                    },
                },
                tokens,
            ),
            xAxis: [
                buildExecutiveCategoryAxis(
                    {
                        data: normalizedBands.rows.map((row) => row.label),
                        axisLabel: {
                            hideOverlap: false,
                        },
                    },
                    tokens,
                ),
                {
                    type: "value",
                    min: 50,
                    max: 100,
                    show: false,
                },
            ],
            yAxis: buildExecutiveValueAxis(
                {
                    min: 0,
                    max: yMax,
                    minInterval: 1,
                    splitNumber: 4,
                },
                tokens,
            ),
            series: [
                {
                    name: "总分区间分布",
                    type: "bar",
                    xAxisIndex: 0,
                    barMaxWidth: 38,
                    label: {
                        show: true,
                        position: "top",
                        distance: 4,
                        color: tokens.mutedForeground,
                        fontFamily: CHART_FONT_FAMILY,
                        fontSize: 12,
                        formatter: "{c}",
                    },
                    data: normalizedBands.rows.map((row) => ({
                        ...row,
                        value: row.count,
                        itemStyle: {
                            color: row.color,
                            borderRadius: [6, 6, 0, 0],
                        },
                    })),
                },
                {
                    name: "均值与中位数基准线",
                    type: "line",
                    xAxisIndex: 1,
                    data: [],
                    silent: true,
                    tooltip: { show: false },
                    markLine: {
                        silent: true,
                        symbol: ["none", "none"],
                        data: markLines,
                    },
                },
            ],
        };
    }, [average, median, normalizedBands.rows, tokens]);

    return (
        <Card className="min-w-0">
            <CardHeader className="border-b border-border pb-4">
                <CardTitle className="text-body text-foreground">已批改总分分布</CardTitle>
                <p className="mt-1 text-meta text-muted-foreground">
                    共 {normalizedBands.gradedCount} 个已批改成绩，虚线标示总分均值与中位数参考线。
                </p>
            </CardHeader>
            <CardContent className="space-y-3 pt-4">
                <EChartBox
                    option={histogramOption}
                    height={224}
                    fallbackWidth={420}
                    ariaLabel="已批改总分分布直方图"
                    testId="teacher-grade-score-histogram"
                    srSummary={
                        <table aria-label="已批改总分分布摘要表">
                            <thead>
                                <tr>
                                    <th scope="col">分数区间</th>
                                    <th scope="col">人数</th>
                                </tr>
                            </thead>
                            <tbody>
                                {normalizedBands.rows.map((row) => (
                                    <tr key={row.label}>
                                        <th scope="row">{row.label}</th>
                                        <td>{row.count}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    }
                />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-meta">
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 text-foreground">
                            <span
                                aria-hidden="true"
                                className="h-0.5 w-3.5 border-t-2 border-dashed border-primary"
                            />
                            <span className="text-muted-foreground">总分均值</span>
                            <span className="font-mono font-medium tabular-nums">
                                {average === null ? "暂无" : `${average.toFixed(1)} 分`}
                            </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-foreground">
                            <span
                                aria-hidden="true"
                                className="h-0.5 w-3.5 border-t-2 border-dashed border-auxiliary"
                            />
                            <span className="text-muted-foreground">总分中位数</span>
                            <span className="font-mono font-medium tabular-nums">
                                {median === null ? "暂无" : `${median.toFixed(1)} 分`}
                            </span>
                        </span>
                    </div>
                    <span className="tabular-nums text-muted-foreground">
                        样本量 n = {normalizedBands.gradedCount}
                    </span>
                </div>
            </CardContent>
        </Card>
    );
}
