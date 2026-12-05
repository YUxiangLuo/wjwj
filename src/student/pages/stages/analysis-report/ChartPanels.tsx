import { useMemo, type MutableRefObject, type ReactNode } from "react";
import { Download, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EChartBox } from "@/components/charts/EChartBox";
import type { ECharts, EChartsCoreOption } from "@/components/charts/echarts-core";
import type { TargetAnalysisMetrics } from "@/domain/experiment/analysis-types";
import { formatStatistic } from "@/utils/statistic-format";
import { formatTargetMargin } from "../../../components/TargetMetricsPanel";
import type { ChartRow, ChartSeries, MethodKey } from "../analysis-utils";
import { chartScale } from "../chart-scale";
import { buildTargetEstimateComparisonOption } from "./chart-options";

export function ChartRowsSrSummary({
    rows,
    series,
    unit = "",
}: {
    rows: ChartRow[];
    series: ChartSeries[];
    unit?: string;
}) {
    const scale = useMemo(() => {
        const values = rows.flatMap((row) => series.map((s) => row.values[s.key] ?? 0));
        return chartScale(values);
    }, [rows, series]);

    return (
        <div>
            {rows.map((row) => (
                <div key={row.label}>
                    <span>{`${row.label} 明细`}</span>
                    {series.map((s) => {
                        const value = row.values[s.key] ?? 0;
                        const widthPercent = scale.range > 0 ? (Math.abs(value) / scale.range) * 100 : 0;
                        return (
                            <div key={`${row.label}-${s.key}`}>
                                <span>{s.label}</span>
                                <span
                                    aria-hidden="true"
                                    style={{
                                        width: `${Math.max(0, Math.min(100, widthPercent))}%`,
                                        backgroundColor: s.color,
                                    }}
                                />
                                <span>
                                    {formatStatistic(value, 2)}
                                    {unit}
                                </span>
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

export function TargetEstimateComparisonCard({
    target,
    methods,
}: {
    target: TargetAnalysisMetrics;
    methods: MethodKey[];
}) {
    const kind = target.contract.contract.target.kind;

    const plottedMethods = useMemo(
        () =>
            methods.filter((m) => {
                const est = target.methods[m]?.estimate;
                return est !== null && est !== undefined && Number.isFinite(est);
            }),
        [methods, target.methods],
    );

    const option = useMemo<EChartsCoreOption | null>(
        () => buildTargetEstimateComparisonOption({ target, plottedMethods }),
        [plottedMethods, target],
    );

    if (!option) return null;

    const chartHeight = Math.max(208, 84 + plottedMethods.length * 42);

    return (
        <Card className="min-w-0 gap-0 rounded-surface border-border bg-card py-0" data-testid="student-target-comparison-chart">
            <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                        <h3 className="text-subheading font-semibold text-foreground">
                            跨抽样方法目标点估计与 {target.confidenceLevel}% 教学区间森林图
                        </h3>
                        <p className="mt-0.5 text-meta text-muted-foreground">
                            圆点表示各方法点估计，水平须线为正态近似教学区间，虚线标注虚拟总体真值
                            {target.plannedMarginOfError !== null
                                ? `，浅绿底纹带表示真值周围 ${formatTargetMargin(target.plannedMarginOfError, kind, target.unit)} 规划容差走廊`
                                : ""}
                        </p>
                    </div>
                </div>
                <EChartBox
                    option={option}
                    height={chartHeight}
                    fallbackWidth={720}
                    ariaLabel="跨抽样方法目标估计与教学误差带对比森林图"
                />
            </CardContent>
        </Card>
    );
}

export function ChartTabPanel({
    title,
    description,
    rows,
    series,
    option,
    unit,
    height = 300,
    emptyMessage,
    chartRef,
    onZoom,
    onDownload,
    fieldSelector,
    extraControls,
}: {
    title: string;
    description: string;
    rows: ChartRow[];
    series: ChartSeries[];
    option: EChartsCoreOption;
    unit?: string;
    height?: number;
    emptyMessage: string;
    chartRef?: MutableRefObject<ECharts | null>;
    onZoom: () => void;
    onDownload: () => void;
    fieldSelector?: ReactNode;
    extraControls?: ReactNode;
}) {
    const firstPeriodIdx = description.indexOf("。");
    const leadDescription = firstPeriodIdx >= 0 ? description.slice(0, firstPeriodIdx + 1) : description;
    const detailDescription = firstPeriodIdx >= 0 ? description.slice(firstPeriodIdx + 1).trim() : "";

    return (
        <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    {fieldSelector}
                    {extraControls}
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        aria-label="放大图表"
                        title="放大图表"
                        variant="outline"
                        size="icon-sm"
                        disabled={rows.length === 0}
                        onClick={onZoom}
                    >
                        <Maximize2 className="w-4 h-4" />
                    </Button>
                    <Button
                        type="button"
                        aria-label="下载图表 SVG"
                        title="下载图表 SVG"
                        variant="outline"
                        size="icon-sm"
                        disabled={rows.length === 0}
                        onClick={onDownload}
                    >
                        <Download className="w-4 h-4" />
                    </Button>
                </div>
            </div>
            {rows.length === 0 ? (
                <div className="flex h-72 items-center justify-center rounded-surface border border-dashed border-border bg-muted text-label text-muted-foreground">
                    {emptyMessage}
                </div>
            ) : (
                <div className="rounded-surface border border-border bg-card p-4">
                    <EChartBox
                        option={option}
                        height={height}
                        fallbackWidth={720}
                        ariaLabel={title}
                        chartRef={chartRef}
                        srSummary={<ChartRowsSrSummary rows={rows} series={series} unit={unit} />}
                    />
                </div>
            )}
            <div className="space-y-2">
                <p className="text-meta leading-relaxed text-muted-foreground">{leadDescription}</p>
                {detailDescription.length > 0 && (
                    <details className="rounded-control border border-outline-variant bg-surface-container-low px-3.5 py-2 text-meta text-muted-foreground">
                        <summary className="cursor-pointer font-medium text-foreground">
                            查看统计口径与偏差边界说明
                        </summary>
                        <p className="mt-1.5 leading-relaxed">{detailDescription}</p>
                    </details>
                )}
            </div>
        </div>
    );
}

export function FieldSelect({
    value,
    onChange,
    fields,
    placeholder,
}: {
    value: string;
    onChange: (v: string) => void;
    fields: string[];
    placeholder: string;
}) {
    return (
        <Select value={value} onValueChange={onChange}>
            <SelectTrigger aria-label={placeholder} className="w-64 max-w-full bg-card border-input text-foreground">
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent className="bg-card border-border text-foreground">
                {fields.map((field) => (
                    <SelectItem key={field} value={field}>
                        {field}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
