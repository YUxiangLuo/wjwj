import type { AnalysisMetricsData, TargetAnalysisMetrics } from "@/domain/experiment/analysis-types";
import type { EChartsCoreOption } from "@/components/charts/echarts-core";
import {
    CHART_FONT_FAMILY,
    buildExecutiveCategoryAxis,
    buildExecutiveGrid,
    buildExecutiveLegend,
    buildExecutiveTooltip,
    buildExecutiveValueAxis,
    getExecutiveChartTokens,
    type ExecutiveChartTokens,
} from "@/components/charts/echarts-theme";
import { formatTargetEstimate, formatTargetMargin } from "../../../components/TargetMetricsPanel";
import { formatStatistic } from "@/utils/statistic-format";
import {
    type ChartRow,
    type ChartSeries,
    METHOD_META,
    type MethodKey,
} from "../analysis-utils";

export type ZoomChartType = "mean" | "dist" | "error" | "representNumeric" | "representCategorical" | null;
export type DistributionViewMode = "grouped" | "stacked";

export const DEVIATION_DISCLAIMER = "数值相对偏差（%）与分类分布偏差（百分点）使用独立尺度，不可横比；分类分布偏差受类别总数 K 影响（增加零频类别会摊薄均值），仅作同一抽样框下不同抽样方法的横向对比参考；接近总体也不能单独证明样本无偏或具有整体代表性。";

export function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function truncateChartLabel(label: string, maxChars = 11): string {
    return label.length > maxChars ? `${label.slice(0, maxChars - 1)}…` : label;
}

export function resolveMethodColor(method: MethodKey, tokens: ExecutiveChartTokens): string {
    switch (method) {
        case "simple":
            return tokens.chart2;
        case "systematic":
            return tokens.chart3;
        case "pps":
            return tokens.chart4;
        case "stratified":
            return tokens.chart5;
    }
}

export function resolveSeriesTokenColor(colorSpec: string, tokens: ExecutiveChartTokens): string {
    switch (colorSpec) {
        case "var(--chart-1)":
            return tokens.chart1;
        case "var(--chart-2)":
            return tokens.chart2;
        case "var(--chart-3)":
            return tokens.chart3;
        case "var(--chart-4)":
            return tokens.chart4;
        case "var(--chart-5)":
            return tokens.chart5;
        case "var(--chart-6)":
            return tokens.chart6;
        case "var(--chart-7)":
            return tokens.chart7;
        case "var(--chart-8)":
            return tokens.chart8;
        default:
            return colorSpec;
    }
}

export function computeNiceStep(rawSpan: number, targetSplits = 5): number {
    const safeSpan = Number.isFinite(rawSpan) && rawSpan > 0 ? rawSpan : 1;
    const rough = safeSpan / targetSplits;
    const pow10 = 10 ** Math.floor(Math.log10(rough));
    const fraction = rough / pow10;
    let niceFraction: number;
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 2.5) niceFraction = 2.5;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
    return niceFraction * pow10;
}

export function computeValueAxisDomain(
    values: number[],
    includeZero = true,
): { min: number; max: number; interval: number } {
    const finite = values.filter((v) => Number.isFinite(v));
    if (includeZero) finite.push(0);
    if (finite.length === 0) return { min: 0, max: 1, interval: 0.2 };
    let rawMin = Math.min(...finite);
    let rawMax = Math.max(...finite);
    const span = Math.max(Math.abs(rawMax - rawMin), Math.max(Math.abs(rawMax), Math.abs(rawMin)) * 0.15, 1e-6);
    rawMin = includeZero && rawMin >= 0 ? 0 : rawMin - span * 0.1;
    rawMax = includeZero && rawMax <= 0 ? 0 : rawMax + span * 0.14;
    const step = computeNiceStep(rawMax - rawMin, 5);
    const niceMin = rawMin === 0 ? 0 : Math.floor(rawMin / step) * step;
    const niceMax = rawMax === 0 ? 0 : Math.ceil(rawMax / step) * step;
    const finalMax = niceMax <= niceMin ? niceMin + step : niceMax;
    return {
        min: Number(niceMin.toPrecision(10)),
        max: Number(finalMax.toPrecision(10)),
        interval: Number(step.toPrecision(10)),
    };
}

export function buildTargetEstimateComparisonOption(params: {
    target: TargetAnalysisMetrics;
    plottedMethods: MethodKey[];
}): EChartsCoreOption | null {
    const { target, plottedMethods } = params;
    if (plottedMethods.length === 0) return null;

    const kind = target.contract.contract.target.kind;
    const scaleFactor = kind === "proportion" ? 100 : 1;
    const unitSuffix = kind === "proportion" ? "%" : target.unit ? ` ${target.unit}` : "";
    const tokens = getExecutiveChartTokens();
    const popDisplay = target.populationValue * scaleFactor;
    const plannedHalf =
        target.plannedMarginOfError !== null && Number.isFinite(target.plannedMarginOfError)
            ? target.plannedMarginOfError * scaleFactor
            : null;

    const domainValues = [popDisplay];
    if (plannedHalf !== null) {
        domainValues.push(popDisplay - plannedHalf, popDisplay + plannedHalf);
    }

    const customRows = plottedMethods.map((method, idx) => {
        const metrics = target.methods[method];
        const est = metrics.estimate! * scaleFactor;
        const half =
            metrics.marginOfError !== null && Number.isFinite(metrics.marginOfError)
                ? metrics.marginOfError * scaleFactor
                : 0;
        const low = est - half;
        const high = est + half;
        domainValues.push(low, high, est);
        return {
            method,
            idx,
            est,
            low,
            high,
            half,
            sampleSize: metrics.sampleSize,
            color: resolveMethodColor(method, tokens),
        };
    });

    const domain = computeValueAxisDomain(domainValues, false);
    const popTruthLegendLabel = `虚拟总体真值 (${formatTargetEstimate(target.populationValue, kind, target.unit)})`;

    return {
        grid: buildExecutiveGrid({ left: 14, right: 28, top: 44, bottom: 14 }),
        legend: buildExecutiveLegend({
            data: [
                `${target.confidenceLevel}% 教学区间与点估计`,
                popTruthLegendLabel,
                ...(plannedHalf !== null ? ["规划允许误差带 (±E)"] : []),
            ],
        }, tokens),
        tooltip: buildExecutiveTooltip({
            trigger: "axis",
            formatter: (rawParams: unknown) => {
                const list = Array.isArray(rawParams) ? rawParams : [rawParams];
                const first = list[0] as { dataIndex?: number } | undefined;
                const row = customRows[first?.dataIndex ?? 0];
                if (!row) return "";
                const rawMetrics = target.methods[row.method];
                const estText = formatTargetEstimate(rawMetrics.estimate, kind, target.unit);
                const marginText = formatTargetMargin(rawMetrics.marginOfError, kind, target.unit);
                const popText = formatTargetEstimate(target.populationValue, kind, target.unit);
                const intervalText =
                    rawMetrics.marginOfError !== null
                        ? `[${formatStatistic(row.low, 2)}${unitSuffix}, ${formatStatistic(row.high, 2)}${unitSuffix}]`
                        : "—";
                return [
                    `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(METHOD_META[row.method].label)}（n = ${row.sampleSize ?? "—"}）</div>`,
                    `<div>点估计：<b>${escapeHtml(estText)}</b></div>`,
                    `<div>${target.confidenceLevel}% 正态教学半宽：<b>${escapeHtml(marginText)}</b></div>`,
                    `<div>教学区间范围：<b>${escapeHtml(intervalText)}</b></div>`,
                    `<div style="margin-top:4px;border-top:1px solid ${tokens.border};padding-top:4px;">虚拟总体真值对照：<b>${escapeHtml(popText)}</b></div>`,
                ].join("");
            },
        }, tokens),
        xAxis: buildExecutiveValueAxis({
            min: domain.min,
            max: domain.max,
            interval: domain.interval,
            axisLabel: {
                formatter: (val: number) =>
                    kind === "proportion" ? `${formatStatistic(val, 1)}%` : formatStatistic(val, 2),
            },
        }, tokens),
        yAxis: buildExecutiveCategoryAxis({
            inverse: true,
            data: customRows.map((r) => METHOD_META[r.method].label),
        }, tokens),
        series: [
            {
                name: `${target.confidenceLevel}% 教学区间与点估计`,
                type: "custom",
                z: 6,
                encode: { x: [1, 2, 3], y: 0 },
                data: customRows.map((r) => [r.idx, r.low, r.high, r.est]),
                renderItem: (
                    itemParams: { dataIndex: number },
                    api: {
                        value: (idx: number) => number;
                        coord: (pt: [number, number]) => [number, number];
                    },
                ) => {
                    const row = customRows[itemParams.dataIndex];
                    const strokeColor = row?.color ?? tokens.chart2;
                    const yIdx = api.value(0);
                    const lowPt = api.coord([api.value(1), yIdx]);
                    const highPt = api.coord([api.value(2), yIdx]);
                    const estPt = api.coord([api.value(3), yIdx]);
                    const capHalf = 6;
                    return {
                        type: "group",
                        children: [
                            {
                                type: "line",
                                shape: { x1: lowPt[0], y1: lowPt[1], x2: highPt[0], y2: highPt[1] },
                                style: { stroke: strokeColor, lineWidth: 2.5 },
                            },
                            {
                                type: "line",
                                shape: {
                                    x1: lowPt[0],
                                    y1: lowPt[1] - capHalf,
                                    x2: lowPt[0],
                                    y2: lowPt[1] + capHalf,
                                },
                                style: { stroke: strokeColor, lineWidth: 2 },
                            },
                            {
                                type: "line",
                                shape: {
                                    x1: highPt[0],
                                    y1: highPt[1] - capHalf,
                                    x2: highPt[0],
                                    y2: highPt[1] + capHalf,
                                },
                                style: { stroke: strokeColor, lineWidth: 2 },
                            },
                            {
                                type: "circle",
                                shape: { cx: estPt[0], cy: estPt[1], r: 6 },
                                style: {
                                    fill: strokeColor,
                                    stroke: tokens.card,
                                    lineWidth: 2,
                                },
                            },
                        ],
                    };
                },
                markLine: {
                    silent: true,
                    symbol: "none",
                    lineStyle: {
                        color: tokens.chart1,
                        width: 2,
                        type: "dashed",
                    },
                    label: { show: false },
                    data: [{ xAxis: popDisplay }],
                },
                ...(plannedHalf !== null
                    ? {
                          markArea: {
                              silent: true,
                              label: { show: false },
                              itemStyle: {
                                  color: tokens.successMuted,
                                  borderColor: tokens.successBorder,
                                  borderWidth: 1,
                                  borderType: "dashed",
                              },
                              data: [
                                  [
                                      { xAxis: popDisplay - plannedHalf },
                                      { xAxis: popDisplay + plannedHalf },
                                  ],
                              ],
                          },
                      }
                    : {}),
            },
            {
                name: popTruthLegendLabel,
                type: "line",
                data: [],
                lineStyle: { color: tokens.chart1, width: 2, type: "dashed" },
                itemStyle: { color: tokens.chart1 },
            },
            ...(plannedHalf !== null
                ? [
                      {
                          name: "规划允许误差带 (±E)",
                          type: "line",
                          data: [],
                          itemStyle: { color: tokens.success },
                      },
                  ]
                : []),
        ],
    };
}

export function buildMeanChartOption(params: {
    analysisMetrics: AnalysisMetricsData | null;
    completedAnalysisMethods: MethodKey[];
    selectedNumericField: string;
    selectedNumericUnit?: string;
    plannedZ: number;
    meanIntervalLabel: string;
}): EChartsCoreOption {
    const {
        analysisMetrics,
        completedAnalysisMethods,
        selectedNumericField,
        selectedNumericUnit,
        plannedZ,
        meanIntervalLabel,
    } = params;
    const tokens = getExecutiveChartTokens();
    const fieldMetrics = selectedNumericField ? analysisMetrics?.numeric[selectedNumericField] : null;
    if (!fieldMetrics) return {};

    const popMean = Number.isFinite(fieldMetrics.populationMean) ? fieldMetrics.populationMean : null;
    const unitStr = selectedNumericUnit ? ` ${selectedNumericUnit}` : "";
    const entries = completedAnalysisMethods
        .map((method) => {
            const m = fieldMetrics.methods[method];
            if (m.estimate === null) return null;
            const se = m.standardError;
            const ciHalf = se !== null && Number.isFinite(se) ? plannedZ * se : null;
            return {
                method,
                label: METHOD_META[method].label,
                estimate: m.estimate,
                se,
                low: ciHalf !== null ? m.estimate - ciHalf : null,
                high: ciHalf !== null ? m.estimate + ciHalf : null,
                color: resolveMethodColor(method, tokens),
            };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

    const domainValues = entries.flatMap((e) => [
        e.estimate,
        ...(e.low !== null ? [e.low] : []),
        ...(e.high !== null ? [e.high] : []),
    ]);
    if (popMean !== null) domainValues.push(popMean);
    const domain = computeValueAxisDomain(domainValues, true);

    const ciWhiskers = entries
        .map((e, idx) => (e.low !== null && e.high !== null ? [idx, e.low, e.high, e.estimate] : null))
        .filter((x): x is [number, number, number, number] => x !== null);
    const popLegendLabel =
        popMean !== null ? `真值参考线 (${formatStatistic(popMean, 2)}${unitStr})` : null;

    return {
        grid: buildExecutiveGrid({ left: 16, right: 24, top: 44, bottom: 14 }),
        legend: buildExecutiveLegend({
            data: [
                "样本均值估计",
                ...(ciWhiskers.length > 0 ? [meanIntervalLabel] : []),
                ...(popLegendLabel ? [popLegendLabel] : []),
            ],
        }, tokens),
        tooltip: buildExecutiveTooltip({
            trigger: "axis",
            formatter: (rawParams: unknown) => {
                const list = Array.isArray(rawParams) ? rawParams : [rawParams];
                const first = list[0] as { dataIndex?: number } | undefined;
                const item = entries[first?.dataIndex ?? 0];
                if (!item) return "";
                const ciLine =
                    item.low !== null && item.high !== null
                        ? `<div>${escapeHtml(meanIntervalLabel)}：<b>[${formatStatistic(item.low, 2)}, ${formatStatistic(item.high, 2)}]${escapeHtml(unitStr)}</b>（SE = ${formatStatistic(item.se ?? 0, 3)}）</div>`
                        : "";
                const popLine =
                    popMean !== null
                        ? `<div>虚拟总体均值：<b>${formatStatistic(popMean, 2)}${escapeHtml(unitStr)}</b></div>`
                        : "";
                return [
                    `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(item.label)} · ${escapeHtml(selectedNumericField)}</div>`,
                    `<div>估计均值：<b>${formatStatistic(item.estimate, 2)}${escapeHtml(unitStr)}</b></div>`,
                    ciLine,
                    popLine,
                ].join("");
            },
        }, tokens),
        xAxis: buildExecutiveCategoryAxis({
            data: entries.map((e) => e.label),
        }, tokens),
        yAxis: buildExecutiveValueAxis({
            min: domain.min,
            max: domain.max,
            interval: domain.interval,
            name: selectedNumericUnit ? `均值（${selectedNumericUnit}）` : undefined,
            nameGap: 12,
            nameTextStyle: { align: "left" },
        }, tokens),
        series: [
            {
                name: "样本均值估计",
                type: "bar",
                barMaxWidth: 50,
                data: entries.map((e) => ({
                    value: e.estimate,
                    itemStyle: {
                        color: e.color,
                        borderRadius: e.estimate >= 0 ? [6, 6, 0, 0] : [0, 0, 6, 6],
                    },
                })),
                ...(popMean !== null
                    ? {
                          markLine: {
                              silent: true,
                              symbol: "none",
                              lineStyle: {
                                  color: tokens.chart1,
                                  width: 2,
                                  type: "dashed",
                              },
                              label: { show: false },
                              data: [{ yAxis: popMean }],
                          },
                      }
                    : {}),
            },
            ...(popLegendLabel
                ? [
                      {
                          name: popLegendLabel,
                          type: "line",
                          data: [],
                          lineStyle: { color: tokens.chart1, width: 2, type: "dashed" },
                          itemStyle: { color: tokens.chart1 },
                      },
                  ]
                : []),
            ...(ciWhiskers.length > 0
                ? [
                      {
                          name: meanIntervalLabel,
                          type: "custom",
                          z: 8,
                          encode: { x: 0, y: [1, 2, 3] },
                          data: ciWhiskers,
                          renderItem: (
                              _params: unknown,
                              api: {
                                  value: (idx: number) => number;
                                  coord: (pt: [number, number]) => [number, number];
                              },
                          ) => {
                              const xIdx = api.value(0);
                              const lowPt = api.coord([xIdx, api.value(1)]);
                              const highPt = api.coord([xIdx, api.value(2)]);
                              const estPt = api.coord([xIdx, api.value(3)]);
                              const capHalf = 7;
                              return {
                                  type: "group",
                                  children: [
                                      {
                                          type: "line",
                                          shape: { x1: lowPt[0], y1: lowPt[1], x2: highPt[0], y2: highPt[1] },
                                          style: { stroke: tokens.foreground, lineWidth: 2 },
                                      },
                                      {
                                          type: "line",
                                          shape: {
                                              x1: highPt[0] - capHalf,
                                              y1: highPt[1],
                                              x2: highPt[0] + capHalf,
                                              y2: highPt[1],
                                          },
                                          style: { stroke: tokens.foreground, lineWidth: 2 },
                                      },
                                      {
                                          type: "line",
                                          shape: {
                                              x1: lowPt[0] - capHalf,
                                              y1: lowPt[1],
                                              x2: lowPt[0] + capHalf,
                                              y2: lowPt[1],
                                          },
                                          style: { stroke: tokens.foreground, lineWidth: 2 },
                                      },
                                      {
                                          type: "circle",
                                          shape: { cx: estPt[0], cy: estPt[1], r: 3.5 },
                                          style: {
                                              fill: tokens.card,
                                              stroke: tokens.foreground,
                                              lineWidth: 2,
                                          },
                                      },
                                  ],
                              };
                          },
                      },
                  ]
                : []),
        ],
    };
}

export function buildDistributionChartOption(params: {
    distViewMode: DistributionViewMode;
    distributionRows: ChartRow[];
    distributionSeries: ChartSeries[];
}): EChartsCoreOption {
    const { distViewMode, distributionRows, distributionSeries } = params;
    const tokens = getExecutiveChartTokens();
    if (distributionRows.length === 0) return {};

    if (distViewMode === "stacked") {
        const methodColumns = distributionSeries.map((s) => ({
            key: s.key,
            label: s.key === "population" ? "总体真值" : s.label,
        }));

        return {
            grid: buildExecutiveGrid({ left: 14, right: 20, top: 42, bottom: 14 }),
            legend: buildExecutiveLegend({
                type: "scroll",
                data: distributionRows.map((r) => truncateChartLabel(r.label, 12)),
            }, tokens),
            tooltip: buildExecutiveTooltip({
                trigger: "axis",
                formatter: (rawParams: unknown) => {
                    const list = Array.isArray(rawParams) ? rawParams : [rawParams];
                    const first = list[0] as { dataIndex?: number } | undefined;
                    const col = methodColumns[first?.dataIndex ?? 0];
                    if (!col) return "";
                    const lines = distributionRows.map((row, idx) => {
                        const val = row.values[col.key] ?? 0;
                        const color = tokens.palette[idx % tokens.palette.length]!;
                        return (
                            `<div style="display:flex;justify-content:space-between;gap:14px;">`
                            + `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${color};margin-right:6px;"></span>${escapeHtml(row.label)}</span>`
                            + `<b>${formatStatistic(val, 2)}%</b>`
                            + `</div>`
                        );
                    });
                    return [`<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(col.label)} · 100% 构成</div>`, ...lines].join("");
                },
            }, tokens),
            xAxis: buildExecutiveCategoryAxis({
                data: methodColumns.map((c) => c.label),
            }, tokens),
            yAxis: buildExecutiveValueAxis({
                min: 0,
                max: 100,
                axisLabel: { formatter: "{value}%" },
            }, tokens),
            series: distributionRows.map((row, cIdx) => ({
                name: truncateChartLabel(row.label, 12),
                type: "bar",
                stack: "dist-100",
                barMaxWidth: 54,
                itemStyle: {
                    color: tokens.palette[cIdx % tokens.palette.length],
                    borderRadius: cIdx === distributionRows.length - 1 ? [5, 5, 0, 0] : [0, 0, 0, 0],
                },
                data: methodColumns.map((col) => Number((row.values[col.key] ?? 0).toFixed(3))),
            })),
        };
    }

    return {
        grid: buildExecutiveGrid({ left: 14, right: 20, top: 42, bottom: 16 }),
        legend: buildExecutiveLegend({
            data: distributionSeries.map((s) => (s.key === "population" ? "总体真值" : s.label)),
        }, tokens),
        tooltip: buildExecutiveTooltip({
            trigger: "axis",
            formatter: (rawParams: unknown) => {
                const list = Array.isArray(rawParams) ? rawParams : [rawParams];
                const first = list[0] as { dataIndex?: number } | undefined;
                const row = distributionRows[first?.dataIndex ?? 0];
                if (!row) return "";
                const lines = distributionSeries.map((s) => {
                    const color = resolveSeriesTokenColor(s.color, tokens);
                    const label = s.key === "population" ? "总体真值" : s.label;
                    const val = row.values[s.key] ?? 0;
                    return (
                        `<div style="display:flex;justify-content:space-between;gap:14px;">`
                        + `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${color};margin-right:6px;"></span>${escapeHtml(label)}</span>`
                        + `<b>${formatStatistic(val, 2)}%</b>`
                        + `</div>`
                    );
                });
                return [`<div style="font-weight:600;margin-bottom:4px;">类别：${escapeHtml(row.label)}</div>`, ...lines].join("");
            },
        }, tokens),
        xAxis: buildExecutiveCategoryAxis({
            data: distributionRows.map((r) => truncateChartLabel(r.label, 10)),
            axisLabel: {
                rotate: distributionRows.length > 6 ? 22 : 0,
            },
        }, tokens),
        yAxis: buildExecutiveValueAxis({
            min: 0,
            axisLabel: { formatter: "{value}%" },
        }, tokens),
        series: distributionSeries.map((s) => ({
            name: s.key === "population" ? "总体真值" : s.label,
            type: "bar",
            barMaxWidth: 28,
            itemStyle: {
                color: resolveSeriesTokenColor(s.color, tokens),
                borderRadius: [4, 4, 0, 0],
            },
            data: distributionRows.map((r) => Number((r.values[s.key] ?? 0).toFixed(3))),
        })),
    };
}

export function buildStandardErrorChartOption(params: {
    analysisMetrics: AnalysisMetricsData | null;
    completedAnalysisMethods: MethodKey[];
    selectedNumericField: string;
    selectedNumericUnit?: string;
}): EChartsCoreOption {
    const { analysisMetrics, completedAnalysisMethods, selectedNumericField, selectedNumericUnit } = params;
    const tokens = getExecutiveChartTokens();
    const fieldMetrics = selectedNumericField ? analysisMetrics?.numeric[selectedNumericField] : null;
    if (!fieldMetrics) return {};

    const srsSe = fieldMetrics.methods.simple?.standardError ?? null;
    const unitStr = selectedNumericUnit ? ` ${selectedNumericUnit}` : "";

    const ranked = completedAnalysisMethods
        .map((method) => {
            const se = fieldMetrics.methods[method].standardError;
            if (se === null) return null;
            let relCallout = "";
            if (se === 0) {
                relCallout = "（精确无抽样误差）";
            } else if (method !== "simple" && srsSe !== null && srsSe > 0) {
                const deltaPct = ((se - srsSe) / srsSe) * 100;
                if (Math.abs(deltaPct) < 0.5) {
                    relCallout = `（较简单随机 ${deltaPct >= 0 ? "+" : ""}${deltaPct.toFixed(1)}%）`;
                } else {
                    relCallout = `（较简单随机 ${deltaPct <= 0 ? `${deltaPct.toFixed(0)}%` : `+${deltaPct.toFixed(0)}%`}）`;
                }
            }
            return {
                method,
                label: METHOD_META[method].label,
                se,
                relCallout,
                color: resolveMethodColor(method, tokens),
            };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => a.se - b.se);

    const maxSe = Math.max(...ranked.map((r) => r.se), 0);
    const domain = computeValueAxisDomain([maxSe === 0 ? 1 : maxSe * 1.4], true);

    return {
        grid: buildExecutiveGrid({ left: 14, right: 28, top: 24, bottom: 26 }),
        tooltip: buildExecutiveTooltip({
            trigger: "axis",
            formatter: (rawParams: unknown) => {
                const list = Array.isArray(rawParams) ? rawParams : [rawParams];
                const first = list[0] as { dataIndex?: number } | undefined;
                const item = ranked[first?.dataIndex ?? 0];
                if (!item) return "";
                return [
                    `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(item.label)}（精度排名 #${(first?.dataIndex ?? 0) + 1}）</div>`,
                    `<div>设计标准误 SE：<b>${formatStatistic(item.se, 4)}${escapeHtml(unitStr)}</b> ${escapeHtml(item.relCallout)}</div>`,
                ].join("");
            },
        }, tokens),
        xAxis: buildExecutiveValueAxis({
            min: 0,
            max: domain.max,
            interval: domain.interval,
            name: selectedNumericUnit ? `设计标准误（${selectedNumericUnit}）` : "设计标准误",
            nameLocation: "middle",
            nameGap: 26,
        }, tokens),
        yAxis: buildExecutiveCategoryAxis({
            inverse: true,
            data: ranked.map((r) => r.label),
        }, tokens),
        series: [
            {
                name: "精度棒线",
                type: "bar",
                barWidth: 8,
                data: ranked.map((r) => ({
                    value: r.se,
                    itemStyle: {
                        color: r.color,
                        borderRadius: [0, 4, 4, 0],
                    },
                })),
            },
            {
                name: "设计标准误",
                type: "scatter",
                symbolSize: 15,
                z: 5,
                data: ranked.map((r) => ({
                    value: r.se,
                    itemStyle: {
                        color: r.color,
                        borderColor: tokens.card,
                        borderWidth: 2.5,
                    },
                })),
                label: {
                    show: true,
                    position: "right",
                    distance: 8,
                    formatter: (labelParams: unknown) => {
                        const p = labelParams as { dataIndex?: number };
                        const item = ranked[p.dataIndex ?? 0];
                        if (!item) return "";
                        return `${formatStatistic(item.se, 3)}${unitStr}${item.relCallout}`;
                    },
                    color: tokens.foreground,
                    fontFamily: CHART_FONT_FAMILY,
                    fontSize: 12,
                    fontWeight: 500,
                },
            },
        ],
    };
}

export function buildDeviationBarOption(rows: ChartRow[], series: ChartSeries[], unitLabel: string): EChartsCoreOption {
    const tokens = getExecutiveChartTokens();
    if (rows.length === 0 || series.length === 0) return {};

    return {
        grid: buildExecutiveGrid({ left: 16, right: 24, top: 44, bottom: 16 }),
        legend: buildExecutiveLegend({
            data: series.map((s) => s.label),
        }, tokens),
        tooltip: buildExecutiveTooltip({
            trigger: "axis",
            formatter: (rawParams: unknown) => {
                const list = Array.isArray(rawParams) ? rawParams : [rawParams];
                const first = list[0] as { dataIndex?: number } | undefined;
                const row = rows[first?.dataIndex ?? 0];
                if (!row) return "";
                const lines = series.map((s) => {
                    const color = resolveSeriesTokenColor(s.color, tokens);
                    const val = row.values[s.key] ?? 0;
                    return (
                        `<div style="display:flex;justify-content:space-between;gap:14px;">`
                        + `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${color};margin-right:6px;"></span>${escapeHtml(s.label)}</span>`
                        + `<b>${formatStatistic(val, 2)}${escapeHtml(unitLabel)}</b>`
                        + `</div>`
                    );
                });
                return [`<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(row.label)}</div>`, ...lines].join("");
            },
        }, tokens),
        xAxis: buildExecutiveCategoryAxis({
            data: rows.map((r) => truncateChartLabel(r.label.replace(/（(?:均值|分布)偏差）$/, ""), 11)),
            axisLabel: {
                rotate: rows.length > 5 ? 20 : 0,
            },
        }, tokens),
        yAxis: buildExecutiveValueAxis({
            min: 0,
            name: `偏差（${unitLabel}）`,
            nameGap: 12,
            nameTextStyle: {
                align: "left",
            },
        }, tokens),
        series: series.map((s) => ({
            name: s.label,
            type: "bar",
            barMaxWidth: 32,
            itemStyle: {
                color: resolveSeriesTokenColor(s.color, tokens),
                borderRadius: [4, 4, 0, 0],
            },
            data: rows.map((r) => Number((r.values[s.key] ?? 0).toFixed(4))),
        })),
    };
}

export function buildRepresentativenessRadarOption(
    representativenessRows: { numeric: ChartRow[]; categorical: ChartRow[] },
    representSeries: ChartSeries[],
): EChartsCoreOption | null {
    const combined = [
        ...representativenessRows.numeric.map((row) => ({ ...row, unit: "%" })),
        ...representativenessRows.categorical.map((row) => ({ ...row, unit: "百分点" })),
    ];
    if (combined.length < 3 || representSeries.length === 0) return null;

    const tokens = getExecutiveChartTokens();
    const radarMetrics = combined.slice(0, 8);
    const indicators = radarMetrics.map((metric) => {
        const maxObserved = Math.max(...representSeries.map((s) => metric.values[s.key] ?? 0), 0);
        const spokeMax = Math.max(5, Number((maxObserved * 1.25).toPrecision(3)));
        const cleanName = truncateChartLabel(metric.label.replace(/（(?:均值|分布)偏差）$/, ""), 9);
        return {
            name: `${cleanName} (${metric.unit})`,
            max: spokeMax,
        };
    });

    return {
        legend: buildExecutiveLegend({
            data: representSeries.map((s) => s.label),
        }, tokens),
        tooltip: buildExecutiveTooltip({
            trigger: "item",
            formatter: (rawParams: unknown) => {
                const p = rawParams as { name?: string; dataIndex?: number };
                const seriesItem = representSeries[p.dataIndex ?? 0];
                if (!seriesItem) return "";
                const lines = radarMetrics.map((m) => {
                    const val = m.values[seriesItem.key] ?? 0;
                    return (
                        `<div style="display:flex;justify-content:space-between;gap:14px;">`
                        + `<span>${escapeHtml(m.label)}</span>`
                        + `<b>${formatStatistic(val, 2)}${escapeHtml(m.unit)}</b>`
                        + `</div>`
                    );
                });
                return [`<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(seriesItem.label)} · 多变量偏差轮廓</div>`, ...lines].join("");
            },
        }, tokens),
        radar: {
            center: ["50%", "60%"],
            radius: "50%",
            splitNumber: 4,
            indicator: indicators,
            axisName: {
                color: tokens.mutedForeground,
                fontFamily: CHART_FONT_FAMILY,
                fontSize: 12,
            },
            splitLine: {
                lineStyle: { color: tokens.border },
            },
            splitArea: {
                areaStyle: { color: [tokens.card, tokens.background] },
            },
            axisLine: {
                lineStyle: { color: tokens.border },
            },
        },
        series: [
            {
                name: "多变量总体偏差轮廓",
                type: "radar",
                symbolSize: 6,
                data: representSeries.map((s) => {
                    const color = resolveSeriesTokenColor(s.color, tokens);
                    return {
                        name: s.label,
                        value: radarMetrics.map((m) => Number((m.values[s.key] ?? 0).toFixed(3))),
                        lineStyle: { color, width: 2 },
                        itemStyle: { color },
                        areaStyle: { color, opacity: 0.12 },
                    };
                }),
            },
        ],
    };
}
