import { useMemo } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { EChartBox } from "../EChartBox";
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
import { escapeHtml, sanitizeCount } from "./portal-chart-shared";

export interface AdminPlatformStatsInput {
    currentSemester: string;
    teacherCount: number;
    classCount: number;
    studentCount: number;
    pendingItems: number;
}

function computeNiceIntegerAxisScale(rawMax: number, targetSplits = 5): { max: number; interval: number } {
    const safeMax = Math.max(4, Math.ceil(rawMax));
    const roughStep = safeMax / targetSplits;
    const pow10 = 10 ** Math.floor(Math.log10(Math.max(1, roughStep)));
    const fraction = roughStep / pow10;
    let niceFraction: number;
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 2.5 && pow10 >= 10) niceFraction = 2.5;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
    const interval = Math.max(1, Math.round(niceFraction * pow10));
    const max = Math.ceil(safeMax / interval) * interval;
    return { max, interval };
}

export function AdminPlatformOverviewCharts({
    stats,
}: {
    stats: AdminPlatformStatsInput;
}) {
    const tokens = getExecutiveChartTokens();

    const normalized = useMemo(() => {
        const teacherCount = sanitizeCount(stats.teacherCount);
        const classCount = sanitizeCount(stats.classCount);
        const studentCount = sanitizeCount(stats.studentCount);
        const pendingItems = sanitizeCount(stats.pendingItems);
        const totalAccounts = teacherCount + studentCount;

        const avgClassSize =
            classCount > 0 ? `${(studentCount / classCount).toFixed(1)} 人/班` : "—";
        const studentTeacherRatio =
            teacherCount > 0 ? `1 : ${(studentCount / teacherCount).toFixed(1)}` : "—";
        const pendingPerTeacher =
            teacherCount > 0 ? `${(pendingItems / teacherCount).toFixed(1)} 份/师` : "—";

        return {
            semesterLabel: stats.currentSemester?.trim() || "未设置",
            teacherCount,
            classCount,
            studentCount,
            pendingItems,
            totalAccounts,
            avgClassSize,
            studentTeacherRatio,
            pendingPerTeacher,
        };
    }, [stats]);

    const resourceScaleOption = useMemo<ExecutiveChartOption>(() => {
        const items = [
            { displayLabel: "注册实训学生", value: normalized.studentCount, unit: "人", color: tokens.chart2 },
            { displayLabel: "实验教学班级", value: normalized.classCount, unit: "个", color: tokens.chart4 },
            { displayLabel: "在册授课教师", value: normalized.teacherCount, unit: "人", color: tokens.chart3 },
            { displayLabel: "待批改提交队列", value: normalized.pendingItems, unit: "份", color: tokens.chart5 },
        ];
        const maxVal = Math.max(4, ...items.map((item) => item.value));
        const xAxisScale = computeNiceIntegerAxisScale(maxVal * 1.24);

        return {
            animation: false,
            grid: buildExecutiveGrid({
                left: 10,
                right: 64,
                top: 12,
                bottom: 8,
                containLabel: true,
            }),
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "axis",
                    formatter: (params: unknown) => {
                        const first = Array.isArray(params) ? params[0] : params;
                        const row = (first as { data?: (typeof items)[number] } | undefined)?.data;
                        if (!row) return "";
                        return [
                            `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(row.displayLabel)}</div>`,
                            `<div>当前规模：<strong>${row.value} ${row.unit}</strong></div>`,
                            `<div style="margin-top:4px;color:${tokens.mutedForeground};">当前教学学期：${escapeHtml(normalized.semesterLabel)}</div>`,
                        ].join("");
                    },
                },
                tokens,
            ),
            xAxis: buildExecutiveValueAxis(
                {
                    min: 0,
                    max: xAxisScale.max,
                    interval: xAxisScale.interval,
                    minInterval: 1,
                },
                tokens,
            ),
            yAxis: buildExecutiveCategoryAxis(
                {
                    inverse: true,
                    data: items.map((item) => item.displayLabel),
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
                    name: "平台教学资源规模",
                    type: "bar",
                    barWidth: 16,
                    showBackground: true,
                    backgroundStyle: {
                        color: tokens.muted,
                        borderRadius: 6,
                    },
                    label: {
                        show: true,
                        position: "right",
                        distance: 8,
                        color: tokens.foreground,
                        fontFamily: CHART_FONT_FAMILY,
                        fontSize: 12,
                        fontWeight: 600,
                        formatter: (params: unknown) => {
                            const row = (params as { data?: (typeof items)[number] })?.data;
                            return row ? `${row.value} ${row.unit}` : "";
                        },
                    },
                    data: items.map((item) => ({
                        ...item,
                        itemStyle: {
                            color: item.color,
                            borderRadius: [0, 6, 6, 0],
                        },
                    })),
                },
            ],
        };
    }, [normalized, tokens]);

    const roleBreakdownOption = useMemo<ExecutiveChartOption>(() => {
        const hasAccounts = normalized.totalAccounts > 0;
        const slices = hasAccounts
            ? [
                {
                    name: "注册实训学生",
                    value: normalized.studentCount,
                    pct: (normalized.studentCount / normalized.totalAccounts) * 100,
                    itemStyle: {
                        color: tokens.chart2,
                        borderColor: tokens.card,
                        borderWidth: 2,
                        borderRadius: 5,
                    },
                },
                {
                    name: "在册授课教师",
                    value: normalized.teacherCount,
                    pct: (normalized.teacherCount / normalized.totalAccounts) * 100,
                    itemStyle: {
                        color: tokens.chart3,
                        borderColor: tokens.card,
                        borderWidth: 2,
                        borderRadius: 5,
                    },
                },
            ]
            : [
                {
                    name: "暂无注册账户",
                    value: 1,
                    pct: 0,
                    itemStyle: {
                        color: tokens.border,
                        borderColor: tokens.card,
                        borderWidth: 2,
                    },
                },
            ];

        return {
            animation: false,
            legend: buildExecutiveLegend(
                {
                    bottom: 0,
                    top: "auto",
                    left: "center",
                    right: "auto",
                    data: hasAccounts ? ["注册实训学生", "在册授课教师"] : [],
                },
                tokens,
            ),
            tooltip: buildExecutiveTooltip(
                {
                    trigger: "item",
                    formatter: (params: unknown) => {
                        const item = params as {
                            name?: string;
                            value?: number;
                            data?: { pct?: number };
                        };
                        if (!hasAccounts) return "暂无注册账户数据";
                        return [
                            `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(item.name ?? "")}</div>`,
                            `<div>账号数量：<strong>${item.value ?? 0} 人</strong>（占比 ${(item.data?.pct ?? 0).toFixed(1)}%）</div>`,
                            `<div style="margin-top:4px;color:${tokens.mutedForeground};">师生配置比：${escapeHtml(normalized.studentTeacherRatio)}</div>`,
                        ].join("");
                    },
                },
                tokens,
            ),
            series: [
                {
                    name: "平台角色账户构成",
                    type: "pie",
                    radius: ["52%", "76%"],
                    center: ["50%", "45%"],
                    label: { show: false },
                    labelLine: { show: false },
                    data: slices,
                },
                {
                    name: "账户总数",
                    type: "pie",
                    radius: ["0%", "0%"],
                    center: ["50%", "45%"],
                    silent: true,
                    tooltip: { show: false },
                    label: {
                        show: true,
                        position: "center",
                        formatter: `{count|${normalized.totalAccounts}}\n{sub|师生总账号}`,
                        rich: {
                            count: {
                                fontSize: 22,
                                fontWeight: 700,
                                lineHeight: 26,
                                color: tokens.foreground,
                                fontFamily: CHART_FONT_FAMILY,
                            },
                            sub: {
                                fontSize: 12,
                                lineHeight: 16,
                                color: tokens.mutedForeground,
                                fontFamily: CHART_FONT_FAMILY,
                            },
                        },
                    },
                    labelLine: { show: false },
                    itemStyle: { color: "transparent" },
                    data: [{ value: Math.max(1, normalized.totalAccounts), name: "师生总账号" }],
                },
            ],
        };
    }, [normalized, tokens]);

    return (
        <section
            aria-label="平台教学资源与实验运行概览"
            data-testid="admin-dashboard-analytics"
            className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,27rem),1fr))] gap-4"
        >
            <Card className="min-w-0 gap-3 py-4">
                <CardHeader className="border-b border-border pb-3">
                    <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-section-title font-semibold text-foreground">
                            平台教学资源规模概览
                        </CardTitle>
                        <StatusBadge intent="primary" className="tabular-nums">
                            {normalized.semesterLabel}
                        </StatusBadge>
                    </div>
                    <p className="text-meta text-muted-foreground">
                        对比全平台在册教师、授课班级、注册学生与待批改实验负载规模
                    </p>
                </CardHeader>
                <CardContent className="space-y-3 pt-1">
                    <EChartBox
                        option={resourceScaleOption}
                        height={212}
                        fallbackWidth={420}
                        ariaLabel="平台教学资源规模横向柱状图"
                        testId="admin-dashboard-resource-chart"
                        srSummary={
                            <table aria-label="平台教学资源规模摘要表">
                                <thead>
                                    <tr>
                                        <th scope="col">指标</th>
                                        <th scope="col">数值</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <th scope="row">注册实训学生</th>
                                        <td>{normalized.studentCount} 人</td>
                                    </tr>
                                    <tr>
                                        <th scope="row">实验教学班级</th>
                                        <td>{normalized.classCount} 个</td>
                                    </tr>
                                    <tr>
                                        <th scope="row">在册授课教师</th>
                                        <td>{normalized.teacherCount} 人</td>
                                    </tr>
                                    <tr>
                                        <th scope="row">待批改提交队列</th>
                                        <td>{normalized.pendingItems} 份</td>
                                    </tr>
                                </tbody>
                            </table>
                        }
                    />
                    <div className="grid grid-cols-3 gap-2 border-t border-border pt-3 text-meta">
                        <div className="rounded-control bg-muted px-3 py-2">
                            <span className="block text-muted-foreground">平均班额</span>
                            <span className="mt-0.5 block font-mono font-semibold tabular-nums text-foreground">
                                {normalized.avgClassSize}
                            </span>
                        </div>
                        <div className="rounded-control bg-muted px-3 py-2">
                            <span className="block text-muted-foreground">师生配置比</span>
                            <span className="mt-0.5 block font-mono font-semibold tabular-nums text-foreground">
                                {normalized.studentTeacherRatio}
                            </span>
                        </div>
                        <div className="rounded-control bg-muted px-3 py-2">
                            <span className="block text-muted-foreground">师均待审量</span>
                            <span className="mt-0.5 block font-mono font-semibold tabular-nums text-foreground">
                                {normalized.pendingPerTeacher}
                            </span>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Card className="min-w-0 gap-3 py-4">
                <CardHeader className="border-b border-border pb-3">
                    <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-section-title font-semibold text-foreground">
                            角色构成与批改队列状态
                        </CardTitle>
                        <StatusBadge
                            intent={normalized.pendingItems > 0 ? "warning" : "success"}
                            className="tabular-nums"
                        >
                            {normalized.pendingItems > 0
                                ? `待审 ${normalized.pendingItems} 份`
                                : "队列已清空"}
                        </StatusBadge>
                    </div>
                    <p className="text-meta text-muted-foreground">
                        展示平台教学与实训账号角色占比及当前全校实验批改积压状态
                    </p>
                </CardHeader>
                <CardContent className="space-y-3 pt-1">
                    <EChartBox
                        option={roleBreakdownOption}
                        height={212}
                        fallbackWidth={420}
                        ariaLabel="平台角色账号构成环形图"
                        testId="admin-dashboard-role-chart"
                        srSummary={
                            <table aria-label="平台角色账号构成摘要表">
                                <thead>
                                    <tr>
                                        <th scope="col">角色</th>
                                        <th scope="col">人数</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <th scope="row">注册实训学生</th>
                                        <td>{normalized.studentCount} 人</td>
                                    </tr>
                                    <tr>
                                        <th scope="row">在册授课教师</th>
                                        <td>{normalized.teacherCount} 人</td>
                                    </tr>
                                </tbody>
                            </table>
                        }
                    />
                    <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-meta">
                        <div className="min-w-0 rounded-control bg-muted px-3 py-2">
                            <span className="block text-muted-foreground">实训学生占比</span>
                            <span className="mt-0.5 block font-mono font-semibold tabular-nums text-foreground">
                                {normalized.totalAccounts > 0
                                    ? `${((normalized.studentCount / normalized.totalAccounts) * 100).toFixed(1)}%`
                                    : "—"}
                            </span>
                        </div>
                        <div className="min-w-0 rounded-control bg-muted px-3 py-2">
                            <span className="block text-muted-foreground">待批改队列</span>
                            <span className="mt-0.5 block font-mono font-semibold tabular-nums text-foreground">
                                {normalized.pendingItems} 份
                            </span>
                        </div>
                    </div>
                </CardContent>
            </Card>
        </section>
    );
}

