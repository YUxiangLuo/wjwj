import type { SamplePlanData } from "@/domain/experiment/types";
import { attachCalculatedSampleSize } from "./sample-plan";

export type SamplePlanEstimationType = "proportion" | "mean";

export function normalizeSamplePlanEstimationType(value: unknown): SamplePlanEstimationType {
    return value === "mean" ? "mean" : "proportion";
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
    const estimationType = normalizeSamplePlanEstimationType(data.estimationType);
    const marginOfError = toFiniteNumber(data.marginOfError);
    const finalSampleSize = toFiniteNumber(data.finalSampleSize);
    const recommendedSize = toFiniteNumber(data.recommendedSize)
        ?? toFiniteNumber(data.calculatedSampleSize)
        ?? finalSampleSize;
    const designEffect = toFiniteNumber(data.designEffect);
    const nonResponseRate = toFiniteNumber(data.nonResponseRate);
    const populationVariance = toFiniteNumber(data.populationVariance);

    if (!confidenceLevel || marginOfError == null || finalSampleSize == null || finalSampleSize <= 0) {
        return null;
    }

    return {
        ...data,
        estimationType,
        confidenceLevel,
        marginOfError,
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
