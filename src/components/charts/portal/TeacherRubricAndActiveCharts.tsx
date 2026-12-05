import { useMemo, useState } from "react";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { EChartBox } from "../EChartBox";
import { disambiguateAxisLabels } from "../axis-label";
import type { ExecutiveChartOption } from "../echarts-core";
import {
    CHART_FONT_FAMILY,
    buildExecutiveCategoryAxis,
    buildExecutiveGrid,
    buildExecutiveLegend,
    buildExecutiveTooltip,
    buildExecutiveValueAxis,
    getExecutiveChartTokens,
} from "../echarts-theme";
import {
    escapeHtml,
    sanitizeCount,
    sanitizeNullableScore,
    sanitizeRichText,
} from "./portal-chart-shared";
import type { GradeAnalyticsScoresInput } from "./TeacherGradeCharts";

export function GradeRubricRadarBarCard({
    scores,
}: {
    scores: GradeAnalyticsScoresInput;
}) {
    const tokens = getExecutiveChartTokens();

    const dimensions = useMemo(() => {
        const items = [
            {
                key: "questionnaire",
                label: "问卷设计",
                value: sanitizeNullableScore(scores.componentAverages.questionnaire),
                color: tokens.chart2,
                dotClass: "bg-chart-2",
            },
            {
                key: "process",
                label: "实验过程",
                value: sanitizeNullableScore(scores.componentAverages.process),
                color: tokens.chart3,
                dotClass: "bg-chart-3",
            },
            {
                key: "report",
                label: "实验报告",
                value: sanitizeNullableScore(scores.componentAverages.report),
                color: tokens.chart4,
                dotClass: "bg-chart-4",
            },
        ];
        const hasAnyScore = items.some((item) => item.value !== null);
        return { items, hasAnyScore };
    }, [
        scores.componentAverages.process,
        scores.componentAverages.questionnaire,
        scores.componentAverages.report,
        tokens,
    ]);

    const overallAverage = sanitizeNullableScore(scores.average);

    const radarOption = useMemo<ExecutiveChartOption>(() => {
        return {
            animation: false,
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "item",
                    formatter: () => {
                        if (!dimensions.hasAnyScore) {
                            return "暂无已批改分项成绩";
                        }
                        return [
                            `<div style="font-weight:600;margin-bottom:4px;">三维分项平均表现</div>`,
                            ...dimensions.items.map(
                                (item) =>
                                    `<div>${escapeHtml(item.label)}：<strong>${
                                        item.value === null ? "暂无评分" : `${item.value.toFixed(1)} 分`
                                    }</strong></div>`,
                            ),
                        ].join("");
                    },
                },
                tokens,
            ),
            legend: dimensions.hasAnyScore
                ? buildExecutiveLegend(
                    {
                        top: 0,
                        right: 0,
                        data: ["分项均分", "良好基准 (80)"],
                    },
                    tokens,
                )
                : undefined,
            radar: {
                center: ["50%", "57%"],
                radius: "60%",
                splitNumber: 4,
                indicator: dimensions.items.map((item) => ({
                    name: item.label,
                    max: 100,
                })),
                axisName: {
                    color: tokens.foreground,
                    fontFamily: CHART_FONT_FAMILY,
                    fontSize: 12,
                    fontWeight: 500,
                },
                splitLine: {
                    lineStyle: {
                        color: tokens.border,
                        width: 1,
                    },
                },
                splitArea: {
                    areaStyle: {
                        color: [tokens.card, tokens.muted],
                    },
                },
                axisLine: {
                    lineStyle: {
                        color: tokens.border,
                    },
                },
            },
            series: [
                {
                    name: "三维评分雷达",
                    type: "radar",
                    symbol: "circle",
                    symbolSize: 6,
                    data: dimensions.hasAnyScore
                        ? [
                            {
                                name: "分项均分",
                                value: dimensions.items.map((item) => item.value ?? 0),
                                lineStyle: {
                                    color: tokens.primary,
                                    width: 2,
                                },
                                itemStyle: {
                                    color: tokens.primary,
                                },
                                areaStyle: {
                                    color: tokens.primary,
                                    opacity: 0.14,
                                },
                            },
                            {
                                name: "良好基准 (80)",
                                value: [80, 80, 80],
                                symbol: "none",
                                lineStyle: {
                                    color: tokens.chart1,
                                    width: 1.25,
                                    type: "dashed",
                                },
                                itemStyle: {
                                    color: tokens.chart1,
                                },
                            },
                        ]
                        : [],
                },
            ],
        };
    }, [dimensions.hasAnyScore, dimensions.items, tokens]);

    const barOption = useMemo<ExecutiveChartOption>(() => {
        return {
            animation: false,
            grid: buildExecutiveGrid({
                left: 10,
                right: 64,
                top: 30,
                bottom: 8,
                containLabel: true,
            }),
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "axis",
                    formatter: (params: unknown) => {
                        const first = Array.isArray(params) ? params[0] : params;
                        const row = (
                            first as { data?: { displayLabel?: string; rawScore?: number | null } } | undefined
                        )?.data;
                        if (!row) return "";
                        return [
                            `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(row.displayLabel ?? "")}</div>`,
                            `<div>平均得分：<strong>${
                                row.rawScore === null || row.rawScore === undefined
                                    ? "暂无已批改数据"
                                    : `${row.rawScore.toFixed(1)} 分`
                            }</strong></div>`,
                        ].join("");
                    },
                },
                tokens,
            ),
            xAxis: buildExecutiveValueAxis(
                {
                    min: 0,
                    max: 100,
                    splitNumber: 5,
                },
                tokens,
            ),
            yAxis: buildExecutiveCategoryAxis(
                {
                    inverse: true,
                    data: dimensions.items.map((item) => item.label),
                    axisLabel: {
                        color: tokens.foreground,
                        fontWeight: 500,
                        hideOverlap: false,
                    },
                },
                tokens,
            ),
            series: [
                {
                    name: "分项平均得分",
                    type: "bar",
                    z: 4,
                    barWidth: 16,
                    showBackground: true,
                    backgroundStyle: {
                        color: tokens.muted,
                        borderRadius: 6,
                    },
                    label: {
                        show: dimensions.hasAnyScore,
                        position: "right",
                        distance: 6,
                        backgroundColor: tokens.card,
                        padding: [2, 5],
                        borderRadius: 4,
                        color: tokens.foreground,
                        fontFamily: CHART_FONT_FAMILY,
                        fontSize: 12,
                        fontWeight: 600,
                        formatter: (params: unknown) => {
                            const rawScore = (
                                params as { data?: { rawScore?: number | null } }
                            )?.data?.rawScore;
                            return typeof rawScore === "number"
                                ? `${rawScore.toFixed(1)} 分`
                                : "";
                        },
                    },
                    data: dimensions.items.map((item) => ({
                        value: item.value ?? 0,
                        rawScore: item.value,
                        displayLabel: item.label,
                        itemStyle: {
                            color: item.value === null ? "transparent" : item.color,
                            borderRadius: [0, 6, 6, 0],
                        },
                    })),
                    markLine:
                        overallAverage !== null
                            ? {
                                z: 2,
                                silent: true,
                                symbol: ["none", "none"],
                                lineStyle: {
                                    color: tokens.primary,
                                    width: 1.5,
                                    type: "dashed",
                                },
                                label: {
                                    show: true,
                                    position: "start",
                                    distance: 6,
                                    align:
                                        overallAverage > 92
                                            ? "right"
                                            : overallAverage < 10
                                                ? "left"
                                                : "center",
                                    color: tokens.primary,
                                    fontFamily: CHART_FONT_FAMILY,
                                    fontSize: 12,
                                    fontWeight: 600,
                                    formatter: `总均分 ${overallAverage.toFixed(1)}`,
                                },
                                data: [{ xAxis: overallAverage }],
                            }
                            : undefined,
                },
            ],
        };
    }, [dimensions.hasAnyScore, dimensions.items, overallAverage, tokens]);

    /*
     * Keep `<Card> -> <CardHeader> -> <CardTitle>分项平均分</CardTitle>` structure intact
     * and render exact `"—"` only inside the 3 visible summary tiles when component
     * scores are null (never `"0.0 分"`).
     */
    return (
        <Card>
            <CardHeader className="border-b border-border pb-4">
                <CardTitle className="text-body text-foreground">分项平均分</CardTitle>
                <p className="mt-1 text-meta text-muted-foreground">
                    仅统计已批改记录中的问卷设计、实验过程和实验报告三维评分表现（百分制口径）。
                </p>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
                <div className="grid grid-cols-3 gap-3" role="list" aria-label="分项平均分指标汇总">
                    {dimensions.items.map((item) => (
                        <div
                            key={item.key}
                            role="listitem"
                            className="flex items-center justify-between gap-2 rounded-control border border-border bg-muted px-3.5 py-2.5"
                        >
                            <span className="inline-flex items-center gap-2 text-label font-medium text-foreground">
                                <span
                                    aria-hidden="true"
                                    className={cn("h-2.5 w-2.5 shrink-0 rounded-circle", item.dotClass)}
                                />
                                {item.label}
                            </span>
                            <span className="font-mono text-label font-semibold tabular-nums text-foreground">
                                {item.value === null ? "—" : `${item.value.toFixed(1)} 分`}
                            </span>
                        </div>
                    ))}
                </div>

                <div className="grid grid-cols-2 items-center gap-4">
                    <EChartBox
                        option={radarOption}
                        height={228}
                        fallbackWidth={360}
                        ariaLabel="三维评分结构雷达图"
                        testId="teacher-grade-rubric-radar"
                        srSummary={
                            <table aria-label="三维评分雷达摘要表">
                                <thead>
                                    <tr>
                                        <th scope="col">评分维度</th>
                                        <th scope="col">分项均分</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {dimensions.items.map((item) => (
                                        <tr key={item.key}>
                                            <th scope="row">{item.label}</th>
                                            <td>
                                                {item.value === null
                                                    ? "暂无评分"
                                                    : `${item.value.toFixed(1)} 分`}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        }
                    />
                    <EChartBox
                        option={barOption}
                        height={228}
                        fallbackWidth={380}
                        ariaLabel="三维评分分项柱状对比图"
                        testId="teacher-grade-rubric-bars"
                    />
                </div>
            </CardContent>
        </Card>
    );
}

/* ==========================================================================
 * 3. Teacher/Dashboard — Active Tasks Student Progression Structure Chart
 * ========================================================================== */

export interface ActiveTaskChartItem {
    id: number;
    templateName: string;
    className: string;
    deadline: string | null;
    total: number;
    completed: number;
    pending: number;
    rejected: number;
}

export function TeacherActiveTasksStructureCard({
    activeTasks,
    onSelectTask,
}: {
    activeTasks: readonly ActiveTaskChartItem[];
    onSelectTask?: (taskId: number) => void;
}) {
    const [mode, setMode] = useState<"percent" | "count">("percent");
    const tokens = getExecutiveChartTokens();

    const rows = useMemo(() => {
        const topicAxisLabels = disambiguateAxisLabels(
            activeTasks.map((task) => task.templateName),
            14,
        );
        const classAxisLabels = disambiguateAxisLabels(
            activeTasks.map((task) => task.className),
            14,
        );
        return activeTasks.map((task, idx) => {
            const total = sanitizeCount(task.total);
            const completed = sanitizeCount(task.completed);
            const pending = Math.min(completed, sanitizeCount(task.pending));
            const graded = Math.max(0, completed - pending);
            const rejected = sanitizeCount(task.rejected);
            const inProgressOrNotStarted = Math.max(0, total - completed - rejected);

            const safeDenom = total > 0 ? total : 1;
            const topicAxisLabel = topicAxisLabels[idx] ?? task.templateName;
            const classAxisLabel = classAxisLabels[idx] ?? task.className;
            return {
                id: task.id,
                templateName: task.templateName,
                className: task.className,
                topicAxisLabel,
                classAxisLabel,
                axisLabel: `${topicAxisLabel} · ${classAxisLabel}`,
                total,
                graded,
                pending,
                rejected,
                inProgressOrNotStarted,
                gradedPct: total > 0 ? (graded / safeDenom) * 100 : 0,
                pendingPct: total > 0 ? (pending / safeDenom) * 100 : 0,
                rejectedPct: total > 0 ? (rejected / safeDenom) * 100 : 0,
                activePct: total > 0 ? (inProgressOrNotStarted / safeDenom) * 100 : 0,
            };
        });
    }, [activeTasks]);

    const chartHeight = Math.max(220, rows.length * 52 + 68);

    const option = useMemo<ExecutiveChartOption>(() => {
        const isPercent = mode === "percent";
        const seriesDefs = [
            {
                name: "已批改完成",
                color: tokens.chart7,
                getValue: (r: (typeof rows)[number]) => (isPercent ? Number(r.gradedPct.toFixed(1)) : r.graded),
                getRaw: (r: (typeof rows)[number]) => r.graded,
                getPct: (r: (typeof rows)[number]) => r.gradedPct,
            },
            {
                name: "待批改提交",
                color: tokens.chart5,
                getValue: (r: (typeof rows)[number]) => (isPercent ? Number(r.pendingPct.toFixed(1)) : r.pending),
                getRaw: (r: (typeof rows)[number]) => r.pending,
                getPct: (r: (typeof rows)[number]) => r.pendingPct,
            },
            {
                name: "退回重做",
                color: tokens.chart8,
                getValue: (r: (typeof rows)[number]) => (isPercent ? Number(r.rejectedPct.toFixed(1)) : r.rejected),
                getRaw: (r: (typeof rows)[number]) => r.rejected,
                getPct: (r: (typeof rows)[number]) => r.rejectedPct,
            },
            {
                name: "进行中/未交",
                // Neutral slate-gray (--chart-1) guardrail so passive unsubmitted bars never collide with Teacher's Material Teal primary.
                color: tokens.chart1,
                getValue: (r: (typeof rows)[number]) =>
                    isPercent ? Number(r.activePct.toFixed(1)) : r.inProgressOrNotStarted,
                getRaw: (r: (typeof rows)[number]) => r.inProgressOrNotStarted,
                getPct: (r: (typeof rows)[number]) => r.activePct,
            },
        ];

        return {
            animation: false,
            grid: buildExecutiveGrid({
                left: 12,
                right: 20,
                top: 38,
                bottom: 8,
                containLabel: true,
            }),
            legend: buildExecutiveLegend(
                {
                    top: 2,
                    right: 4,
                    data: seriesDefs.map((s) => s.name),
                },
                tokens,
            ),
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "axis",
                    formatter: (params: unknown) => {
                        const items = Array.isArray(params) ? params : [params];
                        const firstData = (
                            items[0] as { data?: { rowIndex?: number } } | undefined
                        )?.data;
                        const row =
                            typeof firstData?.rowIndex === "number"
                                ? rows[firstData.rowIndex]
                                : undefined;
                        if (!row) return "";
                        return [
                            `<div style="font-weight:600;margin-bottom:2px;">${escapeHtml(row.templateName)}</div>`,
                            `<div style="color:${tokens.mutedForeground};margin-bottom:6px;">${escapeHtml(row.className)} · 共 ${row.total} 名学生</div>`,
                            `<div>已批改完成：<strong>${row.graded} 人</strong>（${row.gradedPct.toFixed(1)}%）</div>`,
                            `<div>待批改提交：<strong>${row.pending} 人</strong>（${row.pendingPct.toFixed(1)}%）</div>`,
                            `<div>退回重做：<strong>${row.rejected} 人</strong>（${row.rejectedPct.toFixed(1)}%）</div>`,
                            `<div>进行中/未交：<strong>${row.inProgressOrNotStarted} 人</strong>（${row.activePct.toFixed(1)}%）</div>`,
                        ].join("");
                    },
                },
                tokens,
            ),
            xAxis: buildExecutiveValueAxis(
                isPercent
                    ? {
                        min: 0,
                        max: 100,
                        axisLabel: {
                            formatter: "{value}%",
                        },
                    }
                    : {
                        min: 0,
                        minInterval: 1,
                    },
                tokens,
            ),
            yAxis: buildExecutiveCategoryAxis(
                {
                    inverse: true,
                    data: rows.map((_, idx) => String(idx)),
                    axisLabel: {
                        color: tokens.foreground,
                        fontWeight: 500,
                        hideOverlap: false,
                        formatter: (val: string) => {
                            const row = rows[Number(val)];
                            if (!row) return "";
                            return `{topic|${sanitizeRichText(row.topicAxisLabel)}}\n{cls|${sanitizeRichText(row.classAxisLabel)}}`;
                        },
                        rich: {
                            topic: {
                                color: tokens.foreground,
                                fontFamily: CHART_FONT_FAMILY,
                                fontSize: 12,
                                fontWeight: 500,
                                lineHeight: 17,
                                align: "right",
                            },
                            cls: {
                                color: tokens.mutedForeground,
                                fontFamily: CHART_FONT_FAMILY,
                                fontSize: 11,
                                fontWeight: 400,
                                lineHeight: 15,
                                align: "right",
                            },
                        },
                    },
                },
                tokens,
            ),
            series: seriesDefs.map((def) => ({
                name: def.name,
                type: "bar" as const,
                stack: "task-structure",
                barMaxWidth: 22,
                itemStyle: {
                    color: def.color,
                },
                label: {
                    show: true,
                    position: "inside" as const,
                    color: "#ffffff",
                    fontFamily: CHART_FONT_FAMILY,
                    fontSize: 12,
                    fontWeight: 600,
                    formatter: (params: unknown) => {
                        const d = (
                            params as { data?: { pct?: number; rawCount?: number } }
                        )?.data;
                        const pct = d?.pct ?? 0;
                        const raw = d?.rawCount ?? 0;
                        if (raw <= 0 || pct < 12) return "";
                        return isPercent ? `${Math.round(pct)}%` : `${raw}`;
                    },
                },
                data: rows.map((row, rowIndex) => ({
                    value: def.getValue(row),
                    rawCount: def.getRaw(row),
                    pct: def.getPct(row),
                    taskId: row.id,
                    rowIndex,
                })),
            })),
        };
    }, [mode, rows, tokens]);

    if (rows.length === 0) return null;

    return (
        <Card className="border-border bg-card" data-testid="teacher-dashboard-tasks-chart">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                    <CardTitle className="text-section-title text-foreground">
                        活跃任务学生推进结构图
                    </CardTitle>
                    <p className="mt-1 text-meta text-muted-foreground">
                        横向对比各活动任务中已批改、待批改、退回重做及进行中学生的构成比例（点击柱条进入任务详情）
                    </p>
                </div>
                <div
                    role="group"
                    aria-label="切换活跃任务图表口径"
                    className="inline-flex rounded-control border border-border bg-muted p-0.5"
                >
                    <button
                        type="button"
                        aria-pressed={mode === "percent"}
                        onClick={() => setMode("percent")}
                        className={cn(
                            "rounded-control px-3 py-1 text-meta font-medium transition-colors",
                            mode === "percent"
                                ? "bg-card text-foreground"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        100% 占比结构
                    </button>
                    <button
                        type="button"
                        aria-pressed={mode === "count"}
                        onClick={() => setMode("count")}
                        className={cn(
                            "rounded-control px-3 py-1 text-meta font-medium transition-colors",
                            mode === "count"
                                ? "bg-card text-foreground"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        学生人数对比
                    </button>
                </div>
            </CardHeader>
            <CardContent className="pt-4">
                <EChartBox
                    option={option}
                    height={chartHeight}
                    fallbackWidth={720}
                    ariaLabel="活跃任务学生推进结构堆叠柱状图"
                    testId="teacher-dashboard-tasks-echart"
                    onChartClick={(params) => {
                        if (!onSelectTask || !params || typeof params !== "object") return;
                        const taskId = (
                            params as { data?: { taskId?: unknown } }
                        ).data?.taskId;
                        if (typeof taskId === "number" && Number.isInteger(taskId) && taskId > 0) {
                            onSelectTask(taskId);
                        }
                    }}
                    srSummary={
                        <table aria-label="活跃任务学生推进结构摘要表">
                            <thead>
                                <tr>
                                    <th scope="col">任务与班级</th>
                                    <th scope="col">总人数</th>
                                    <th scope="col">已批改</th>
                                    <th scope="col">待批改</th>
                                    <th scope="col">退回重做</th>
                                    <th scope="col">进行中或未开始</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row) => (
                                    <tr key={row.id}>
                                        <th scope="row">
                                            {row.templateName}（{row.className}）
                                        </th>
                                        <td>{row.total}</td>
                                        <td>{row.graded}</td>
                                        <td>{row.pending}</td>
                                        <td>{row.rejected}</td>
                                        <td>{row.inProgressOrNotStarted}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    }
                />
            </CardContent>
        </Card>
    );
}

/* ==========================================================================
 * 4. Admin/Dashboard — Platform Teaching Resource & Operational Overview Row
 * ========================================================================== */
