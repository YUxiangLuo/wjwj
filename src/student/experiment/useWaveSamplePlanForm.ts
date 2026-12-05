import { useMemo } from "react";
import { calculateSampleSizeStepDetails } from "./sample-plan";
import { getFinalSampleSizeBounds } from "./final-sample-bounds";

export function parseStrictNumber(raw: string): number {
    const trimmed = raw.trim();
    if (!trimmed) return Number.NaN;
    return Number(trimmed);
}

export function parseStrictInteger(raw: string): number {
    const trimmed = raw.trim();
    if (!trimmed || !/^-?\d+$/.test(trimmed)) return Number.NaN;
    return Number.parseInt(trimmed, 10);
}

export function parseOptionalSeed(raw: string): number | undefined | null {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (!/^-?\d+$/.test(trimmed)) return null;
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(parsed) ? parsed : null;
}

export function useWaveSamplePlanForm(params: {
    mode: "pilot" | "formal";
    estimationType: "mean" | "proportion";
    confidenceLevel: string;
    marginOfErrorInput: string;
    designEffectInput: string;
    nonResponsePctInput: string;
    customFinalSizeInput: string | null;
    populationSize: number;
    minimumSampleSize?: number;
    activeVariance: number | null | undefined;
    varianceValidationError: string | null;
}) {
    const {
        mode,
        estimationType,
        confidenceLevel,
        marginOfErrorInput,
        designEffectInput,
        nonResponsePctInput,
        customFinalSizeInput,
        populationSize: N,
        minimumSampleSize = 1,
        activeVariance,
        varianceValidationError,
    } = params;

    const marginOfError = parseStrictNumber(marginOfErrorInput);
    const designEffect = parseStrictNumber(designEffectInput);
    const nonResponsePct = parseStrictNumber(nonResponsePctInput);

    const safeNrrFraction = Number.isFinite(nonResponsePct)
        ? Math.min(
            0.5,
            Math.max(
                0,
                mode === "pilot"
                    ? Number((nonResponsePct / 100).toFixed(4))
                    : Number((nonResponsePct / 100).toPrecision(12)),
            ),
        )
        : mode === "pilot"
            ? 0.1
            : 0.2;

    const stepDetails = useMemo(() => calculateSampleSizeStepDetails({
        estimationType,
        confidenceLevel,
        marginOfError: Number.isFinite(marginOfError) && marginOfError > 0 ? marginOfError : 1,
        populationSize: N,
        populationVariance: activeVariance ?? 100,
        designEffect: Number.isFinite(designEffect) && designEffect >= 0.5 && designEffect <= 5 ? designEffect : 1,
        nonResponseRate: safeNrrFraction,
    }), [estimationType, confidenceLevel, marginOfError, N, activeVariance, designEffect, safeNrrFraction]);

    const bounds = useMemo(() => getFinalSampleSizeBounds(N, minimumSampleSize), [N, minimumSampleSize]);
    const recommendedSize = Math.max(bounds.min, Math.min(bounds.max, stepDetails.n3 || bounds.min));
    const effectiveFinalSize = customFinalSizeInput === null
        ? recommendedSize
        : parseStrictInteger(customFinalSizeInput);
    const isFinalSizeValid = Number.isSafeInteger(effectiveFinalSize)
        && effectiveFinalSize >= bounds.min
        && effectiveFinalSize <= bounds.max;

    const planValidationError = useMemo<string | null>(() => {
        if (!Number.isFinite(marginOfError) || marginOfError <= 0) {
            return mode === "pilot" ? "请输入大于 0 的试投允许误差限" : "请输入大于 0 的正式轮目标误差限";
        }
        if (estimationType === "proportion" && (marginOfError < 1 || marginOfError > 10)) {
            return mode === "pilot" ? "比例估计允许误差限 E 需在 1%–10% 之间" : "比例估计目标误差限 E 需在 1%–10% 之间";
        }
        if (!Number.isFinite(nonResponsePct) || nonResponsePct < 0 || nonResponsePct > 50) {
            return mode === "pilot" ? "先验预估无回答率需在 0%–50% 之间" : "预期无回答/损耗率需在 0%–50% 之间";
        }
        if (estimationType === "mean" && varianceValidationError) {
            return varianceValidationError;
        }
        if (!Number.isFinite(designEffect) || designEffect < 0.5 || designEffect > 5) {
            return "设计效应 deff 需在 0.5–5 之间";
        }
        if (!isFinalSizeValid) {
            return mode === "pilot"
                ? `首轮试投发放量需为 ${bounds.min}–${bounds.max.toLocaleString()} 之间的整数`
                : `正式轮发放样本量需为 ${bounds.min}–${bounds.max.toLocaleString()} 之间的整数`;
        }
        return null;
    }, [marginOfError, mode, estimationType, nonResponsePct, varianceValidationError, designEffect, isFinalSizeValid, bounds]);

    return {
        marginOfError,
        designEffect,
        nonResponsePct,
        safeNrrFraction,
        bounds,
        stepDetails,
        recommendedSize,
        effectiveFinalSize,
        isFinalSizeValid,
        planValidationError,
    };
}
