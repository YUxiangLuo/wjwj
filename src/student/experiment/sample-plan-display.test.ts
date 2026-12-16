import { expect, test } from "bun:test";
import {
    formatMarginOfError,
    formatSamplePlanNumber,
    getSamplePlanVarianceLabel,
    normalizeSamplePlanData,
} from "./sample-plan-display";

test("margin labels distinguish percentage points from absolute mean error", () => {
    expect(formatMarginOfError(5, "proportion")).toBe("±5 个百分点");
    expect(formatMarginOfError(2.5, "mean", { meanSuffix: " 分钟" })).toBe("±2.5 分钟");
    expect(formatMarginOfError(5, undefined)).toBe("±5 个百分点");
});

test("sample-plan numbers retain useful precision without floating-point tails", () => {
    expect(formatSamplePlanNumber(66.79239999999999)).toBe("66.7924");
    expect(formatSamplePlanNumber(0.25)).toBe("0.25");
    expect(formatSamplePlanNumber(0.000002)).toBe("0.000002");
    expect(formatSamplePlanNumber(100)).toBe("100");
    expect(formatSamplePlanNumber(Number.MAX_VALUE)).toBe("≥1.79769e+308");
});

test("normalizeSamplePlanData backfills legacy proportion sample plans", () => {
    const normalized = normalizeSamplePlanData({
        confidenceLevel: "95",
        marginOfError: 5,
        recommendedSize: 370,
        finalSampleSize: 400,
    }, 10_000);

    expect(normalized).toMatchObject({
        estimationType: "proportion",
        confidenceLevel: "95",
        marginOfError: 5,
        designEffect: 1,
        nonResponseRate: 0,
        recommendedSize: 370,
        finalSampleSize: 400,
    });
});

test("normalizeSamplePlanData keeps calculatedSampleSize while backfilling defaults", () => {
    const normalized = normalizeSamplePlanData({
        confidenceLevel: "95",
        marginOfError: 5,
        finalSampleSize: 50,
        calculatedSampleSize: 132,
    }, 200) as Record<string, unknown> | null;

    expect(normalized).toMatchObject({
        estimationType: "proportion",
        designEffect: 1,
        nonResponseRate: 0,
        recommendedSize: 132,
        finalSampleSize: 50,
        calculatedSampleSize: 132,
    });
});

test("normalizeSamplePlanData preserves valid advanced plan source and drops invalid values", () => {
    const normalized = normalizeSamplePlanData({
        confidenceLevel: "95",
        marginOfError: 5,
        recommendedSize: 370,
        finalSampleSize: 400,
        advancedPlanSource: "cv",
    }, 10_000);

    expect(normalized).toMatchObject({
        advancedPlanSource: "cv",
    });

    const invalid = normalizeSamplePlanData({
        confidenceLevel: "95",
        marginOfError: 5,
        recommendedSize: 370,
        finalSampleSize: 400,
        advancedPlanSource: "metrics",
    }, 10_000) as Record<string, unknown> | null;

    expect(invalid?.advancedPlanSource).toBeUndefined();
});

test("getSamplePlanVarianceLabel distinguishes empirical s², prior σ₀², and population σ²", () => {
    expect(getSamplePlanVarianceLabel("wave1_empirical")).toBe("首轮实测样本方差 s²");
    expect(getSamplePlanVarianceLabel("prior_estimate")).toBe("先验预估方差 σ₀²");
    expect(getSamplePlanVarianceLabel("population")).toBe("总体方差 σ²");
    expect(getSamplePlanVarianceLabel(undefined)).toBe("总体方差 σ²");
});
