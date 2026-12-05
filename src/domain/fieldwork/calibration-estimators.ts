import { parseNumericText } from "../../lib/numeric-text";
import type { AnalysisTarget } from "../../lib/analysis-target";
import type { Question } from "../../lib/questionnaire-types";
import { stratumKey } from "../statistics/sampling";
import { StableSum } from "../statistics/stable-sum";
import { addExactProduct, powerOfTwoScale, toTrimmedCategory } from "../statistics/values";
import { isValueMissingForField } from "./simulate-dispatch";

export function normalizeZero(value: number): number {
    return Object.is(value, -0) ? 0 : value;
}

export function clampProportionIfNeeded(value: number | null, target: AnalysisTarget): number | null {
    if (value === null || !Number.isFinite(value)) return null;
    if (target.kind === "proportion") {
        return normalizeZero(Math.min(1, Math.max(0, value)));
    }
    return normalizeZero(value);
}

export function readTargetIndicatorOrNumeric(
    row: Record<string, unknown>,
    target: AnalysisTarget,
    missingMap: Map<string, Set<string>>,
): number | null {
    const raw = row[target.field];
    if (isValueMissingForField(raw, target.field, missingMap)) return null;
    if (target.kind === "mean") {
        return parseNumericText(raw);
    }
    if (raw === "__NON_TARGET__") return 0;
    const category = toTrimmedCategory(raw);
    if (category === null) return null;
    return category === toTrimmedCategory(target.value) ? 1 : 0;
}

export function computeStableWeightedMean(values: number[], weights: number[]): number | null {
    if (values.length === 0 || values.length !== weights.length) return null;
    let maxWeight = 0;
    for (const w of weights) {
        if (!Number.isFinite(w) || w < 0) return null;
        if (w > maxWeight) maxWeight = w;
    }
    if (!(maxWeight > 0)) return null;
    const weightScale = powerOfTwoScale(maxWeight);

    let minimum = Infinity;
    let maximum = -Infinity;
    let valueScale = 0;
    for (const v of values) {
        if (!Number.isFinite(v)) return null;
        if (v < minimum) minimum = v;
        if (v > maximum) maximum = v;
        const abs = Math.abs(v);
        if (abs > valueScale) valueScale = abs;
    }
    if (valueScale === 0) return 0;

    const sterbenzCenter =
        (minimum > 0 && maximum <= 2 * minimum) || (maximum < 0 && minimum >= 2 * maximum)
            ? minimum
            : 0;

    let shiftedScale = 0;
    for (const v of values) {
        shiftedScale = Math.max(shiftedScale, Math.abs(v - sterbenzCenter));
    }
    if (shiftedScale === 0) return normalizeZero(sterbenzCenter);
    const pow2ShiftedScale = powerOfTwoScale(shiftedScale);

    const numerator = new StableSum();
    const unscaledNumerator = new StableSum();
    const denominator = new StableSum();
    let productUnderflow = false;

    for (let i = 0; i < values.length; i += 1) {
        const w = weights[i]! / weightScale;
        if (w <= 0) continue;
        const shifted = values[i]! - sterbenzCenter;
        const product = addExactProduct(unscaledNumerator, w, shifted);
        if (shifted !== 0 && Math.abs(product) < 2 ** -1022) productUnderflow = true;
        addExactProduct(numerator, w, shifted / pow2ShiftedScale);
        denominator.add(w);
    }

    if (!(denominator.value > 0)) return null;
    const offset = !productUnderflow && Number.isFinite(unscaledNumerator.value)
        ? unscaledNumerator.value / denominator.value
        : (numerator.value / denominator.value) * pow2ShiftedScale;
    const result = sterbenzCenter + offset;
    return Number.isFinite(result) ? normalizeZero(result) : null;
}

/**
 * Single-stage Hájek / SRS respondent point estimate and Taylor-linearized SE
 * with finite-population correction and certainty-unit awareness.
 */
export function computeRespondentHajekEstimateAndSe(params: {
    rows: Array<Record<string, unknown>>;
    popIndices: number[];
    inclusionProbabilities?: number[];
    requireInclusionProbabilities?: boolean;
    invitedCount: number;
    target: AnalysisTarget;
    missingMap: Map<string, Set<string>>;
    populationSize: number;
    z: number;
}): { estimate: number | null; standardError: number | null; halfWidth: number | null; n: number } {
    if (params.requireInclusionProbabilities) {
        if (!params.inclusionProbabilities || params.inclusionProbabilities.length !== params.rows.length) {
            return { estimate: null, standardError: null, halfWidth: null, n: 0 };
        }
    }

    const valid: Array<{ value: number; popIdx: number; prob: number | null }> = [];
    for (let idx = 0; idx < params.rows.length; idx += 1) {
        const row = params.rows[idx]!;
        const val = readTargetIndicatorOrNumeric(row, params.target, params.missingMap);
        if (val === null || !Number.isFinite(val)) continue;
        let prob: number | null = null;
        if (params.inclusionProbabilities) {
            const rawProb = Number(params.inclusionProbabilities[idx]);
            if (!Number.isFinite(rawProb) || rawProb <= 0 || rawProb > 1) {
                return { estimate: null, standardError: null, halfWidth: null, n: 0 };
            }
            prob = rawProb;
        }
        valid.push({
            value: val,
            popIdx: params.popIndices[idx] ?? idx,
            prob,
        });
    }

    const n = valid.length;
    if (n === 0 || params.populationSize < 1) {
        return { estimate: null, standardError: null, halfWidth: null, n: 0 };
    }

    let minProb = 1;
    if (params.inclusionProbabilities) {
        minProb = valid.reduce((acc, item) => Math.min(acc, item.prob!), Infinity);
        if (!(minProb > 0) || !Number.isFinite(minProb)) {
            return { estimate: null, standardError: null, halfWidth: null, n };
        }
    }
    const probScale = params.inclusionProbabilities ? powerOfTwoScale(minProb) : 1;

    const weights = valid.map((item) => (item.prob !== null ? probScale / item.prob : 1));
    if (weights.some((w) => !Number.isFinite(w) || w <= 0)) {
        return { estimate: null, standardError: null, halfWidth: null, n };
    }

    const rawEstimate = computeStableWeightedMean(
        valid.map((item) => item.value),
        weights,
    );
    const estimate = clampProportionIfNeeded(rawEstimate, params.target);
    if (estimate === null) {
        return { estimate: null, standardError: null, halfWidth: null, n };
    }

    const uniquePopCount = new Set(valid.map((item) => item.popIdx)).size;
    if (uniquePopCount >= params.populationSize && n === uniquePopCount) {
        return { estimate, standardError: 0, halfWidth: 0, n };
    }

    if (n <= 1) {
        return { estimate, standardError: null, halfWidth: null, n };
    }

    let devScale = 0;
    for (const item of valid) {
        devScale = Math.max(devScale, Math.abs(item.value - estimate));
    }
    if (devScale === 0) {
        return { estimate, standardError: 0, halfWidth: 0, n };
    }

    const weightTotal = new StableSum();
    for (const w of weights) weightTotal.add(w);
    if (!(weightTotal.value > 0) || !Number.isFinite(weightTotal.value)) {
        return { estimate, standardError: null, halfWidth: null, n };
    }

    const globalFpc = Math.max(0, 1 - uniquePopCount / params.populationSize);
    const responseRatio = params.invitedCount > 0 ? Math.min(1, n / Math.max(n, params.invitedCount)) : 1;
    const dfFactor = n / (n - 1);

    let rootNorm = 0;
    let hasPositiveContribution = false;
    for (let i = 0; i < n; i += 1) {
        const item = valid[i]!;
        const unitFpc = item.prob !== null
            ? Math.max(0, 1 - Math.min(1, item.prob * responseRatio))
            : globalFpc;
        if (unitFpc <= 0) continue;
        const diff = item.value - estimate;
        if (diff === 0) continue;
        hasPositiveContribution = true;
        const wNorm = weights[i]! / weightTotal.value;
        const devNorm = diff / devScale;
        const term = Math.sqrt(dfFactor * unitFpc) * wNorm * devNorm;
        rootNorm = Math.hypot(rootNorm, term);
    }

    const standardError = normalizeZero(rootNorm * devScale);
    if (!Number.isFinite(standardError) || (hasPositiveContribution && standardError === 0)) {
        return { estimate, standardError: null, halfWidth: null, n };
    }
    const rawHalfWidth = normalizeZero(params.z * standardError);
    const halfWidth = Number.isFinite(rawHalfWidth) ? rawHalfWidth : null;
    return { estimate, standardError, halfWidth, n };
}

/**
 * Stratified / Post-stratified respondent estimator:
 * Calibration weights w_i^* = d_i * N_h / (sum_{j in R_h} d_j) = d_i / \hat{\phi}_{h(i)}.
 * Fails closed (`estimate: null`) if any non-empty population stratum has 0 valid target observations (\hat{\phi}_h = 0).
 * Variance is computed strictly within strata around each stratum mean \hat{\mu}_h with stratum-specific FPC (1 - m_h / N_h).
 */
export function computeStratifiedRespondentEstimateAndSe(params: {
    rows: Array<Record<string, unknown>>;
    popIndices: number[];
    population: Array<Record<string, unknown>>;
    baseWeights?: number[];
    stratumField: string;
    strataSpecs: Array<{ key: string; frameCount: number }>;
    target: AnalysisTarget;
    missingMap: Map<string, Set<string>>;
    populationSize: number;
    z: number;
}): {
    estimate: number | null;
    standardError: number | null;
    halfWidth: number | null;
    n: number;
    hasEmptyStratum: boolean;
} {
    const activeSpecs = params.strataSpecs.filter((s) => s.frameCount > 0);
    const coveredTotal = activeSpecs.reduce((acc, s) => acc + s.frameCount, 0);
    if (
        activeSpecs.length === 0
        || params.populationSize < 1
        || coveredTotal !== params.populationSize
        || params.popIndices.length !== params.rows.length
        || (params.baseWeights && params.baseWeights.length !== params.rows.length)
    ) {
        return { estimate: null, standardError: null, halfWidth: null, n: 0, hasEmptyStratum: false };
    }

    const buckets = new Map<string, Array<{ value: number; popIdx: number; weight: number }>>();
    for (const spec of activeSpecs) {
        buckets.set(spec.key, []);
    }

    let totalValidN = 0;
    for (let idx = 0; idx < params.rows.length; idx += 1) {
        const row = params.rows[idx]!;
        const popIdx = params.popIndices[idx];
        if (popIdx === undefined || popIdx < 0 || popIdx >= params.population.length) continue;
        const frameRow = params.population[popIdx];
        if (!frameRow) continue;
        const sKey = stratumKey(frameRow[params.stratumField]);
        const bucket = buckets.get(sKey);
        if (!bucket) continue;

        const val = readTargetIndicatorOrNumeric(row, params.target, params.missingMap);
        if (val === null || !Number.isFinite(val)) continue;

        const dWeight = params.baseWeights ? Number(params.baseWeights[idx]) : 1;
        if (!Number.isFinite(dWeight) || dWeight <= 0) {
            return { estimate: null, standardError: null, halfWidth: null, n: 0, hasEmptyStratum: false };
        }
        bucket.push({
            value: val,
            popIdx,
            weight: dWeight,
        });
        totalValidN += 1;
    }

    if (totalValidN === 0) {
        return { estimate: null, standardError: null, halfWidth: null, n: 0, hasEmptyStratum: true };
    }

    const strataMeans: Array<{ frameCount: number; mean: number }> = [];
    const unscaledTotal = new StableSum();
    let unscaledOverflow = false;
    let maxAbsMean = 0;
    let totalSe = 0;
    let seAvailable = true;

    for (const spec of activeSpecs) {
        const items = buckets.get(spec.key) ?? [];
        const mh = items.length;
        if (mh === 0) {
            return { estimate: null, standardError: null, halfWidth: null, n: totalValidN, hasEmptyStratum: true };
        }

        const stratumMean = computeStableWeightedMean(
            items.map((it) => it.value),
            items.map((it) => it.weight),
        );
        if (stratumMean === null) {
            return { estimate: null, standardError: null, halfWidth: null, n: totalValidN, hasEmptyStratum: true };
        }

        strataMeans.push({ frameCount: spec.frameCount, mean: stratumMean });
        const absMean = Math.abs(stratumMean);
        if (absMean > maxAbsMean) maxAbsMean = absMean;
        const stratumSum = spec.frameCount * stratumMean;
        if (!Number.isFinite(stratumSum)) {
            unscaledOverflow = true;
        } else {
            addExactProduct(unscaledTotal, spec.frameCount, stratumMean);
        }

        const Wh = spec.frameCount / params.populationSize;

        const uniqueInStratum = new Set(items.map((it) => it.popIdx)).size;
        if (uniqueInStratum >= spec.frameCount && mh === uniqueInStratum) {
            continue;
        }
        if (mh < 2) {
            seAvailable = false;
            continue;
        }

        const fpcH = Math.max(0, 1 - uniqueInStratum / spec.frameCount);
        if (fpcH <= 0) continue;

        let devScale = 0;
        for (const it of items) {
            devScale = Math.max(devScale, Math.abs(it.value - stratumMean));
        }
        if (devScale === 0) continue;

        const maxItemWeight = items.reduce((acc, it) => Math.max(acc, it.weight), 0);
        const wScale = powerOfTwoScale(maxItemWeight);
        const wTotal = new StableSum();
        const scaledWeights = items.map((it) => {
            const sw = it.weight / wScale;
            wTotal.add(sw);
            return sw;
        });
        if (!(wTotal.value > 0)) {
            seAvailable = false;
            continue;
        }

        const dfH = mh / (mh - 1);
        let rootH = 0;
        for (let i = 0; i < mh; i += 1) {
            const wNorm = scaledWeights[i]! / wTotal.value;
            const devNorm = (items[i]!.value - stratumMean) / devScale;
            rootH = Math.hypot(rootH, Math.sqrt(dfH * fpcH) * wNorm * devNorm);
        }
        const seH = rootH * devScale;
        const weightedSeH = Wh * seH;
        if (!Number.isFinite(seH) || !Number.isFinite(weightedSeH) || rootH === 0 || seH === 0 || weightedSeH === 0) {
            seAvailable = false;
            continue;
        }
        totalSe = Math.hypot(totalSe, weightedSeH);
    }

    let rawOverallEstimate: number;
    if (maxAbsMean === 0) {
        rawOverallEstimate = 0;
    } else if (!unscaledOverflow && Number.isFinite(unscaledTotal.value)) {
        rawOverallEstimate = unscaledTotal.value / params.populationSize;
    } else {
        const countScale = powerOfTwoScale(params.populationSize);
        const meanScale = powerOfTwoScale(maxAbsMean);
        const scaledTotal = new StableSum();
        for (const item of strataMeans) {
            addExactProduct(scaledTotal, item.frameCount / countScale, item.mean / meanScale);
        }
        rawOverallEstimate = (scaledTotal.value / (params.populationSize / countScale)) * meanScale;
    }

    const estimate = clampProportionIfNeeded(rawOverallEstimate, params.target);
    if (estimate === null) {
        return { estimate: null, standardError: null, halfWidth: null, n: totalValidN, hasEmptyStratum: false };
    }

    if (!seAvailable || !Number.isFinite(totalSe)) {
        return { estimate, standardError: null, halfWidth: null, n: totalValidN, hasEmptyStratum: false };
    }
    const standardError = normalizeZero(totalSe);
    const rawHalfWidth = normalizeZero(params.z * standardError);
    const halfWidth = Number.isFinite(rawHalfWidth) ? rawHalfWidth : null;
    return { estimate, standardError, halfWidth, n: totalValidN, hasEmptyStratum: false };
}

export function hasInvertedRange(question: Question): boolean {
    if (question.type !== "numeric") return false;
    const min = typeof question.numericMin === "number" && Number.isFinite(question.numericMin) ? question.numericMin : undefined;
    const max = typeof question.numericMax === "number" && Number.isFinite(question.numericMax) ? question.numericMax : undefined;
    return min !== undefined && max !== undefined && min > max;
}
