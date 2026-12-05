import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { EChartBox } from "../EChartBox";
import type { ExecutiveChartOption } from "../echarts-core";
import {
    CHART_FONT_FAMILY,
    buildExecutiveCategoryAxis,
    buildExecutiveGrid,
    buildExecutiveTooltip,
    buildExecutiveValueAxis,
    getExecutiveChartTokens,
} from "../echarts-theme";
import {
    TASK_PROGRESS_STATUS_META,
    escapeHtml,
    extractClickedStatusKey,
    resolveStatusBucketColor,
    sanitizeCount,
    type TaskProgressFilterValue,
    type TaskProgressStatusKey,
} from "./portal-chart-shared";

/* ==========================================================================
 * 1. TaskProgressDetail — 2-Card Executive Status Donut + Pipeline Bar View
 * ========================================================================== */

export interface TaskProgressExecutiveChartsProps {
    counts: Partial<Record<TaskProgressStatusKey, number>>;
    statusFilter: TaskProgressFilterValue;
    onSelectStatusFilter: (nextFilter: TaskProgressFilterValue) => void;
}

export function TaskProgressExecutiveCharts({
    counts,
    statusFilter,
    onSelectStatusFilter,
}: TaskProgressExecutiveChartsProps) {
    const tokens = getExecutiveChartTokens();

    const buckets = useMemo(() => {
        const rows = TASK_PROGRESS_STATUS_META.map((meta) => ({
            ...meta,
            count: sanitizeCount(counts[meta.key]),
            color: resolveStatusBucketColor(meta.key, tokens),
        }));
        const total = rows.reduce((sum, item) => sum + item.count, 0);
        return {
            total,
            rows: rows.map((row) => ({
                ...row,
                pct: total > 0 ? (row.count / total) * 100 : 0,
            })),
        };
    }, [counts, tokens]);

    const activeMeta = useMemo(() => {
        if (statusFilter === "all") return null;
        if (statusFilter === "in_progress") {
            const inProgressCount = buckets.rows
                .filter((row) => row.key.startsWith("stage"))
                .reduce((sum, row) => sum + row.count, 0);
            return {
                label: "实训进行中（阶段 1–5）",
                count: inProgressCount,
            };
        }
        const matched = buckets.rows.find((row) => row.key === statusFilter);
        return matched
            ? {
                label: matched.key.startsWith("stage")
                    ? `${matched.shortLabel} · ${matched.label}`
                    : matched.label,
                count: matched.count,
            }
            : null;
    }, [buckets.rows, statusFilter]);

    const toggleBucket = (key: TaskProgressStatusKey) => {
        onSelectStatusFilter(statusFilter === key ? "all" : key);
    };

    const donutOption = useMemo<ExecutiveChartOption>(() => {
        const nonZeroSlices = buckets.rows.filter((row) => row.count > 0);
        const slices =
            nonZeroSlices.length > 0
                ? nonZeroSlices.map((row) => {
                    const isSelected =
                        statusFilter === row.key
                        || (statusFilter === "in_progress" && row.key.startsWith("stage"));
                    return {
                        value: row.count,
                        name: row.key.startsWith("stage")
                            ? `${row.shortLabel} · ${row.label}`
                            : row.label,
                        statusKey: row.key,
                        pct: row.pct,
                        selected: isSelected,
                        itemStyle: {
                            color: row.color,
                            borderColor: tokens.card,
                            borderWidth: 2,
                            borderRadius: 5,
                            opacity:
                                statusFilter === "all" || isSelected ? 1 : 0.38,
                        },
                    };
                })
                : [
                    {
                        value: 1,
                        name: "暂无学生记录",
                        pct: 0,
                        itemStyle: {
                            color: tokens.border,
                            borderColor: tokens.card,
                            borderWidth: 2,
                        },
                    },
                ];

        const centerCount = activeMeta ? activeMeta.count : buckets.total;
        const centerSubLabel = activeMeta ? "当前筛选人数" : "总人数";

        return {
            animation: false,
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "item",
                    formatter: (params: unknown) => {
                        const item = params as {
                            name?: string;
                            value?: number;
                            marker?: string;
                            data?: { pct?: number; statusKey?: TaskProgressStatusKey };
                        };
                        if (!item.data?.statusKey) {
                            return "暂无学生记录";
                        }
                        const pctText = (item.data.pct ?? 0).toFixed(1);
                        const hint =
                            statusFilter === item.data.statusKey
                                ? "再次点击恢复全部学生"
                                : "点击扇区筛选该阶段学生";
                        return [
                            `<div style="font-weight:600;margin-bottom:4px;">${item.marker ?? ""}${escapeHtml(item.name ?? "")}</div>`,
                            `<div>人数：<strong>${item.value ?? 0} 人</strong>（占比 ${pctText}%）</div>`,
                            `<div style="margin-top:4px;color:${tokens.mutedForeground};">${hint}</div>`,
                        ].join("");
                    },
                },
                tokens,
            ),
            series: [
                {
                    name: "学生实验状态分布",
                    type: "pie",
                    radius: ["56%", "80%"],
                    center: ["50%", "50%"],
                    avoidLabelOverlap: true,
                    selectedMode: false,
                    label: { show: false },
                    labelLine: { show: false },
                    emphasis: {
                        scale: true,
                        scaleSize: 5,
                    },
                    data: slices,
                },
                {
                    name: "中心汇总",
                    type: "pie",
                    radius: ["0%", "0%"],
                    center: ["50%", "50%"],
                    silent: true,
                    tooltip: { show: false },
                    label: {
                        show: true,
                        position: "center",
                        formatter: `{count|${centerCount}}\n{sub|${centerSubLabel}}`,
                        rich: {
                            count: {
                                fontSize: 24,
                                fontWeight: 700,
                                lineHeight: 28,
                                color: tokens.foreground,
                                fontFamily: CHART_FONT_FAMILY,
                            },
                            sub: {
                                fontSize: 12,
                                lineHeight: 18,
                                color: tokens.mutedForeground,
                                fontFamily: CHART_FONT_FAMILY,
                            },
                        },
                    },
                    labelLine: { show: false },
                    itemStyle: { color: "transparent" },
                    data: [{ value: Math.max(1, buckets.total), name: centerSubLabel }],
                },
            ],
        };
    }, [activeMeta, buckets.rows, buckets.total, statusFilter, tokens]);

    const pipelineOption = useMemo<ExecutiveChartOption>(() => {
        const maxCount = Math.max(1, ...buckets.rows.map((row) => row.count));
        const xAxisMax = Math.max(4, Math.ceil(maxCount * 1.28));

        return {
            animation: false,
            grid: buildExecutiveGrid({
                left: 8,
                right: 20,
                top: 10,
                bottom: 8,
                containLabel: true,
            }),
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "axis",
                    formatter: (params: unknown) => {
                        const first = Array.isArray(params) ? params[0] : params;
                        const row = (
                            first as {
                                data?: {
                                    statusKey?: TaskProgressStatusKey;
                                    shortLabel?: string;
                                    displayLabel?: string;
                                    count?: number;
                                    pct?: number;
                                };
                            } | undefined
                        )?.data;
                        if (!row?.statusKey) return "";
                        const fullTitle = row.statusKey.startsWith("stage")
                            ? `${row.shortLabel ?? ""} · ${row.displayLabel ?? ""}`
                            : (row.displayLabel ?? "");
                        const hint =
                            statusFilter === row.statusKey
                                ? "再次点击恢复全部状态"
                                : "点击柱条按此节点筛选名册";
                        return [
                            `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(fullTitle)}</div>`,
                            `<div>当前人数：<strong>${row.count ?? 0} 人</strong>（占全班 ${(row.pct ?? 0).toFixed(1)}%）</div>`,
                            `<div style="margin-top:4px;color:${tokens.mutedForeground};">${hint}</div>`,
                        ].join("");
                    },
                },
                tokens,
            ),
            xAxis: buildExecutiveValueAxis(
                {
                    min: 0,
                    max: xAxisMax,
                    minInterval: 1,
                    splitNumber: 4,
                },
                tokens,
            ),
            yAxis: buildExecutiveCategoryAxis(
                {
                    inverse: true,
                    data: buckets.rows.map((row) => row.shortLabel),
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
                    name: "各阶段学生人数",
                    type: "bar",
                    barWidth: 13,
                    showBackground: true,
                    backgroundStyle: {
                        color: tokens.muted,
                        borderRadius: 4,
                    },
                    label: {
                        show: true,
                        position: "right",
                        distance: 6,
                        color: tokens.mutedForeground,
                        fontFamily: CHART_FONT_FAMILY,
                        fontSize: 12,
                        formatter: (params: unknown) => {
                            const data = (params as { data?: { count?: number; pct?: number } })?.data;
                            const count = data?.count ?? 0;
                            const pct = Math.round(data?.pct ?? 0);
                            return `${count} 人 (${pct}%)`;
                        },
                    },
                    data: buckets.rows.map((row) => {
                        const isSelected =
                            statusFilter === row.key
                            || (statusFilter === "in_progress" && row.key.startsWith("stage"));
                        return {
                            value: row.count,
                            name: row.shortLabel,
                            statusKey: row.key,
                            shortLabel: row.shortLabel,
                            displayLabel: row.label,
                            count: row.count,
                            pct: row.pct,
                            itemStyle: {
                                color: row.color,
                                borderRadius: [0, 4, 4, 0],
                                opacity: statusFilter === "all" || isSelected ? 1 : 0.42,
                            },
                        };
                    }),
                },
            ],
        };
    }, [buckets.rows, statusFilter, tokens]);

    const srTable = (
        <table aria-label="学生实验状态分布数据表">
            <thead>
                <tr>
                    <th scope="col">阶段或状态</th>
                    <th scope="col">人数</th>
                    <th scope="col">占比</th>
                </tr>
            </thead>
            <tbody>
                {buckets.rows.map((row) => (
                    <tr key={row.key}>
                        <th scope="row">
                            {row.key.startsWith("stage") ? `${row.shortLabel} ${row.label}` : row.label}
                        </th>
                        <td>{row.count} 人</td>
                        <td>{Math.round(row.pct)}%</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );

    return (
        <div
            id="teacher-progress-charts"
            className="mt-3 grid grid-cols-[18.5rem_minmax(0,1fr)] items-stretch gap-4"
        >
            <Card className="min-w-0 gap-3 border-border bg-card py-4">
                <CardHeader className="gap-1 border-b border-border px-4 pb-3">
                    <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-label font-semibold text-foreground">
                            实验状态环形分布
                        </CardTitle>
                        <StatusBadge intent={activeMeta ? "primary" : "neutral"} className="tabular-nums">
                            {activeMeta ? "筛选中" : `共 ${buckets.total} 人`}
                        </StatusBadge>
                    </div>
                    <p className="text-meta text-muted-foreground">
                        点击环形扇区可联动筛选下方学生名册
                    </p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col items-center justify-center px-3 py-2">
                    <EChartBox
                        option={donutOption}
                        height={212}
                        fallbackWidth={264}
                        ariaLabel="学生实验状态分布环形图"
                        testId="teacher-progress-donut-chart"
                        onChartClick={(params) => {
                            const key = extractClickedStatusKey(params);
                            if (key) toggleBucket(key);
                        }}
                        srSummary={srTable}
                    />
                    {activeMeta && (
                        <div className="mt-2 flex w-full items-center justify-between gap-2 rounded-control border border-primary-border bg-primary-muted px-3 py-1.5 text-meta">
                            <span className="truncate font-medium text-primary">
                                已筛选：{activeMeta.label}
                            </span>
                            <button
                                type="button"
                                onClick={() => onSelectStatusFilter("all")}
                                className="shrink-0 font-medium text-primary underline-offset-2 hover:underline"
                            >
                                重置
                            </button>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card className="min-w-0 gap-3 border-border bg-card py-4">
                <CardHeader className="gap-1 border-b border-border px-4 pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <CardTitle className="text-label font-semibold text-foreground">
                                五阶段实训推进管道图
                            </CardTitle>
                            <p className="mt-0.5 text-meta text-muted-foreground">
                                覆盖未开始、阶段 1–5 实训节点及提交批改状态的人数与全班占比
                            </p>
                        </div>
                        {statusFilter !== "all" && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-meta"
                                onClick={() => onSelectStatusFilter("all")}
                            >
                                <RotateCcw className="mr-1 h-3.5 w-3.5" />
                                全部状态
                            </Button>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="space-y-2.5 px-4 pt-1">
                    <EChartBox
                        option={pipelineOption}
                        height={216}
                        fallbackWidth={520}
                        ariaLabel="各阶段人数与占比管道柱状图"
                        testId="teacher-progress-pipeline-chart"
                        onChartClick={(params) => {
                            const key = extractClickedStatusKey(params);
                            if (key) toggleBucket(key);
                        }}
                    />
                    <div
                        role="group"
                        aria-label="按实验阶段快速筛选"
                        className="flex flex-wrap gap-1.5 border-t border-border pt-2.5"
                    >
                        {buckets.rows.map((row) => {
                            const isActive = statusFilter === row.key;
                            const pillTitle = row.key.startsWith("stage")
                                ? `${row.shortLabel} · ${row.label}`
                                : row.label;
                            return (
                                <button
                                    key={row.key}
                                    type="button"
                                    aria-pressed={isActive}
                                    onClick={() => toggleBucket(row.key)}
                                    className={cn(
                                        "inline-flex items-center gap-1 rounded-control border px-2 py-0.5 text-meta transition-colors",
                                        isActive
                                            ? "border-primary-border bg-primary-muted font-medium text-primary"
                                            : "border-border bg-muted text-foreground hover:bg-card",
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={cn("h-2 w-2 shrink-0 rounded-circle", row.dotClass)}
                                    />
                                    <span>{pillTitle}</span>
                                    <span className="font-mono tabular-nums text-muted-foreground">
                                        {row.count} ({Math.round(row.pct)}%)
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

/* ==========================================================================
 * 2. GradeExport — Funnel + Score Histogram w/ MarkLines + Rubric Radar/Bar
 * ========================================================================== */

