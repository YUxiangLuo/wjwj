import type { SamplePlanData } from "@/domain/experiment/types";
import { attachCalculatedSampleSize } from "./sample-plan";

export type SamplePlanEstimationType = "proportion" | "mean";
export type SamplePlanAdvancedSource = "cost" | "multivar" | "cv" | "cluster";

const ADVANCED_SOURCE_LABELS: Record<SamplePlanAdvancedSource, string> = {
    cost: "成本权衡",
    multivar: "多变量规划",
    cv: "CV-based计算",
    cluster: "整群抽样",
};

export function normalizeSamplePlanEstimationType(value: unknown): SamplePlanEstimationType {
    return value === "mean" ? "mean" : "proportion";
}

export function normalizeSamplePlanAdvancedSource(value: unknown): SamplePlanAdvancedSource | undefined {
    return value === "cost" || value === "multivar" || value === "cv" || value === "cluster"
        ? value
        : undefined;
}

function toFiniteNumber(value: unknown): number | null {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

export function normalizeSamplePlanData(
    samplePlan: unknown,
    populationSize?: number | null,
): SamplePlanData | null {
    if (!samplePlan || typeof samplePlan !== "object") {
        return null;
    }

    const hydrated = attachCalculatedSampleSize(samplePlan as Record<string, any>, populationSize);
    const data = (hydrated ?? samplePlan) as Record<string, unknown>;

    const confidenceLevel = typeof data.confidenceLevel === "string"
        ? data.confidenceLevel
        : String(data.confidenceLevel ?? "");
    const { advancedPlanSource: _ignoredAdvancedSource, ...restData } = data;
    const estimationType = normalizeSamplePlanEstimationType(data.estimationType);
    const marginOfError = toFiniteNumber(data.marginOfError);
    const finalSampleSize = toFiniteNumber(data.finalSampleSize);
    const recommendedSize = toFiniteNumber(data.recommendedSize)
        ?? toFiniteNumber(data.calculatedSampleSize)
        ?? finalSampleSize;
    const designEffect = toFiniteNumber(data.designEffect);
    const nonResponseRate = toFiniteNumber(data.nonResponseRate);
    const populationVariance = toFiniteNumber(data.populationVariance);
    const advancedPlanSource = normalizeSamplePlanAdvancedSource(data.advancedPlanSource);

    if (!confidenceLevel || marginOfError == null || finalSampleSize == null || finalSampleSize <= 0) {
        return null;
    }

    return {
        ...restData,
        estimationType,
        confidenceLevel,
        marginOfError,
        ...(advancedPlanSource ? { advancedPlanSource } : {}),
        ...(estimationType === "mean" && populationVariance != null && populationVariance > 0
            ? { populationVariance }
            : {}),
        designEffect: designEffect != null && designEffect > 0 ? designEffect : 1,
        nonResponseRate: nonResponseRate != null && nonResponseRate >= 0 && nonResponseRate < 1 ? nonResponseRate : 0,
        recommendedSize: recommendedSize != null && recommendedSize > 0
            ? Math.round(recommendedSize)
            : Math.round(finalSampleSize),
        finalSampleSize: Math.round(finalSampleSize),
    } as SamplePlanData;
}

export function getEstimationTypeLabel(value: unknown): string {
    return normalizeSamplePlanEstimationType(value) === "mean" ? "均值估计" : "比例估计";
}

export function getMarginOfErrorLabel(value: unknown): string {
    return normalizeSamplePlanEstimationType(value) === "mean" ? "绝对误差限" : "允许误差";
}

export function getSamplePlanVarianceLabel(varianceSource: unknown): string {
    if (varianceSource === "wave1_empirical") return "首轮实测样本方差 s²";
    if (varianceSource === "prior_estimate") return "先验预估方差 σ₀²";
    return "总体方差 σ²";
}

export function getAdvancedPlanSourceLabel(value: unknown): string | null {
    const source = normalizeSamplePlanAdvancedSource(value);
    return source ? ADVANCED_SOURCE_LABELS[source] : null;
}

export function formatMarginOfError(
    marginOfError: number,
    estimationType: unknown,
    options?: { meanSuffix?: string },
): string {
    if (normalizeSamplePlanEstimationType(estimationType) === "mean") {
        return `±${Number(marginOfError.toPrecision(6))}${options?.meanSuffix ?? ""}`;
    }
    return `±${marginOfError} 个百分点`;
}

/** Preserve parameter magnitude and useful precision without floating-point tails. */
export function formatSamplePlanNumber(value: number): string {
    if (!Number.isFinite(value)) return "—";
    if (value === Number.MAX_VALUE) return "≥1.79769e+308";
    return Number(value.toPrecision(6)).toString();
}
