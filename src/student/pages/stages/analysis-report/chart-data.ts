import { useMemo } from "react";
import type { AnalysisMetricsData } from "@/domain/experiment/analysis-types";
import {
    type ChartRow,
    type ChartSeries,
    METHOD_META,
    type MethodKey,
    POPULATION_SERIES,
} from "../analysis-utils";

export function useAnalysisChartData(params: {
    analysisMetrics: AnalysisMetricsData | null;
    completedAnalysisMethods: MethodKey[];
    numericFields: string[];
    categoricalFields: string[];
    selectedNumericField: string;
    selectedCategoricalField: string;
}) {
    const {
        analysisMetrics,
        completedAnalysisMethods,
        numericFields,
        categoricalFields,
        selectedNumericField,
        selectedCategoricalField,
    } = params;

    const meanRows = useMemo<ChartRow[]>(() => {
        const fieldMetrics = selectedNumericField ? analysisMetrics?.numeric[selectedNumericField] : null;
        if (!fieldMetrics) return [];

        const populationMean = Number.isFinite(fieldMetrics.populationMean) ? fieldMetrics.populationMean : null;
        return completedAnalysisMethods.reduce<ChartRow[]>((rows, method) => {
            const estimate = fieldMetrics.methods[method].estimate;
            if (estimate !== null) {
                rows.push({
                    label: METHOD_META[method].label,
                    values: populationMean === null ? { value: estimate } : { value: estimate, population: populationMean },
                });
            }
            return rows;
        }, []);
    }, [analysisMetrics, completedAnalysisMethods, selectedNumericField]);

    const errorRows = useMemo<ChartRow[]>(() => {
        const fieldMetrics = selectedNumericField ? analysisMetrics?.numeric[selectedNumericField] : null;
        if (!fieldMetrics) return [];

        return completedAnalysisMethods.reduce<ChartRow[]>((rows, method) => {
            const standardError = fieldMetrics.methods[method].standardError;
            if (standardError !== null) {
                rows.push({ label: METHOD_META[method].label, values: { value: standardError } });
            }
            return rows;
        }, []);
    }, [analysisMetrics, completedAnalysisMethods, selectedNumericField]);

    const distributionRows = useMemo(() => {
        const fieldMetrics = selectedCategoricalField ? analysisMetrics?.categorical[selectedCategoricalField] : null;
        if (!fieldMetrics) return [];

        const categories = Array.from(
            new Set([
                ...Object.keys(fieldMetrics.population),
                ...completedAnalysisMethods.flatMap((method) => Object.keys(fieldMetrics.methods[method])),
            ]),
        ).sort((left, right) => left.localeCompare(right, "zh-CN"));

        return categories.map((category) => ({
            label: category,
            values: Object.fromEntries([
                ...completedAnalysisMethods.map((method) => [method, fieldMetrics.methods[method][category] ?? 0]),
                ["population", fieldMetrics.population[category] ?? 0],
            ]) as Record<string, number>,
        }));
    }, [analysisMetrics, completedAnalysisMethods, selectedCategoricalField]);

    const representativenessRows = useMemo(() => {
        const rows: ChartRow[] = [];
        const categoricalRows: ChartRow[] = [];

        for (const field of numericFields) {
            const fieldMetrics = analysisMetrics?.numeric[field];
            if (!fieldMetrics || fieldMetrics.populationMean === 0) continue;

            const values: Record<string, number> = {};
            let hasValue = false;

            for (const method of completedAnalysisMethods) {
                const estimate = fieldMetrics.methods[method].estimate;
                if (estimate === null) continue;
                values[method] =
                    (Math.abs(estimate - fieldMetrics.populationMean) / Math.abs(fieldMetrics.populationMean)) * 100;
                hasValue = true;
            }

            if (hasValue) {
                rows.push({ label: `${field}（均值偏差）`, values });
            }
        }

        for (const field of categoricalFields) {
            const fieldMetrics = analysisMetrics?.categorical[field];
            if (!fieldMetrics) continue;

            const values: Record<string, number> = {};
            let hasValue = false;

            for (const method of completedAnalysisMethods) {
                const representativeness = fieldMetrics.representativeness[method];
                if (representativeness === null) continue;
                values[method] = representativeness;
                hasValue = true;
            }

            if (hasValue) {
                categoricalRows.push({ label: `${field}（分布偏差）`, values });
            }
        }

        return { numeric: rows, categorical: categoricalRows };
    }, [analysisMetrics, categoricalFields, completedAnalysisMethods, numericFields]);

    const methodSeries = useMemo<ChartSeries[]>(
        () =>
            completedAnalysisMethods.map((key) => ({
                key,
                label: METHOD_META[key].label,
                color: METHOD_META[key].color,
            })),
        [completedAnalysisMethods],
    );

    const meanSeries = useMemo<ChartSeries[]>(() => {
        const estimateSeries: ChartSeries = {
            key: "value",
            label: selectedNumericField ? `${selectedNumericField} 估计均值` : "估计均值",
            color: "var(--chart-2)",
        };
        const hasPopulation = meanRows.some((row) => Object.prototype.hasOwnProperty.call(row.values, "population"));
        return hasPopulation ? [estimateSeries, { ...POPULATION_SERIES, label: "总体真值" }] : [estimateSeries];
    }, [meanRows, selectedNumericField]);

    const errorSeries = useMemo<ChartSeries[]>(
        () => [{ key: "value", label: `${selectedNumericField || "字段"} 设计标准误`, color: "var(--chart-5)" }],
        [selectedNumericField],
    );

    const distributionSeries = useMemo<ChartSeries[]>(() => {
        const fieldMetrics = selectedCategoricalField ? analysisMetrics?.categorical[selectedCategoricalField] : null;
        if (!fieldMetrics) {
            return methodSeries;
        }
        return [
            ...completedAnalysisMethods.map((key) => ({
                key,
                label: METHOD_META[key].label,
                color: METHOD_META[key].color,
            })),
            POPULATION_SERIES,
        ];
    }, [analysisMetrics, completedAnalysisMethods, methodSeries, selectedCategoricalField]);

    const representSeries = useMemo<ChartSeries[]>(() => {
        const availableMethodKeys = completedAnalysisMethods.filter((method) =>
            [...representativenessRows.numeric, ...representativenessRows.categorical].some((row) =>
                Object.prototype.hasOwnProperty.call(row.values, method),
            ),
        );

        return availableMethodKeys.map((key) => ({
            key,
            label: METHOD_META[key].label,
            color: METHOD_META[key].color,
        }));
    }, [completedAnalysisMethods, representativenessRows]);

    return {
        meanRows,
        errorRows,
        distributionRows,
        representativenessRows,
        meanSeries,
        errorSeries,
        distributionSeries,
        representSeries,
    };
}
