import { isConfidenceLevel, Z_VALUES } from "@/domain/statistics/confidence-level";

/**
 * 将百分比或小数形式的误差限统一为小数比例。
 * 约定：值 >= 1 视为百分比（如 5 → 0.05），< 1 视为已是比例（如 0.05 不变）。
 * 注意：此约定无法区分 < 1 的百分比值（如 0.5% 需传入 0.005 而非 0.5）。
 */
function normalizeMarginOfError(value: number): number {
    return value >= 1 ? value / 100 : value;
}

export interface SampleSizeMetrics {
    n0: number;              // 初始样本量（无限总体）
    nDeff: number;           // n₀ × deff
    nFpc: number;            // 对 deff 调整后的样本量做有限总体校正
    n1: number;              // 预期完成样本量（与 expectedCompleted 相同，供旧 UI 读取）
    n: number;              // 计划邀请数（不超过 N）
    expectedCompleted: number;
    cappedAtPopulation: boolean;
    precisionUnreachable: boolean;
    targetMarginOfError: number;
    standardError: number;   // 按预期完成量与 deff 计算的 SE
    relativeStandardError: number;
    marginOfError: number;   // 预期误差限（绝对值）
    /** 规划假设下的预期区间，不是观测后的置信区间。 */
    confidenceInterval: {
        lower: number;
        upper: number;
    };
}

export interface DesignAdjustedSampleSize {
    n0Raw: number;
    nDeffRaw: number;
    nFpcRaw: number;
    nInviteRaw: number;
    n0: number;
    nDeff: number;
    nFpc: number;
    nInvite: number;
    expectedCompleted: number;
    cappedAtPopulation: boolean;
}

function emptyDesignAdjustedSampleSize(): DesignAdjustedSampleSize {
    return {
        n0Raw: 0,
        nDeffRaw: 0,
        nFpcRaw: 0,
        nInviteRaw: 0,
        n0: 0,
        nDeff: 0,
        nFpc: 0,
        nInvite: 0,
        expectedCompleted: 0,
        cappedAtPopulation: false,
    };
}

function normalizeDeff(deff: unknown): number {
    const value = Number(deff);
    return Number.isFinite(value) && value > 0 ? value : 1;
}

function normalizeNrr(nrr: unknown): number {
    const value = Number(nrr);
    return Number.isFinite(value) && value > 0 && value < 1 ? value : 0;
}

/**
 * 先按设计效应膨胀，再对膨胀后的目标完成量做有限总体校正，最后按无回答率换算邀请数。
 * n_fpc = n_deff × N / (N − 1 + n_deff)，与 ME² = Z² deff v / n × (N−n)/(N−1) 联立结果一致。
 */
export function applyDesignAdjustments(
    n0Raw: number,
    populationSize: number,
    deff: unknown,
    nrr: unknown,
): DesignAdjustedSampleSize {
    const N = Math.floor(populationSize);
    if (!(n0Raw > 0) || !(N > 0)) return emptyDesignAdjustedSampleSize();

    const deffValue = normalizeDeff(deff);
    const nrrValue = normalizeNrr(nrr);
    // Raw targets can exceed Number.MAX_VALUE before the finite-population
    // correction. Saturate only those display values; for any finite N the
    // corrected target is indistinguishable from N at that magnitude.
    const finiteN0Raw = Math.min(n0Raw, Number.MAX_VALUE);
    const nDeffProduct = n0Raw * deffValue;
    const nDeffRaw = nDeffProduct === 0
        ? Number.MIN_VALUE
        : Math.min(nDeffProduct, Number.MAX_VALUE);
    // For n_deff > N, divide first: n_deff*N can overflow even though
    // the finite-population result is at most N. Keep the direct form for
    // small n_deff so (N-1)/n_deff cannot overflow instead.
    const nFpcRaw = nDeffRaw <= N
        ? nDeffRaw * N / (N - 1 + nDeffRaw)
        : N / (1 + (N - 1) / nDeffRaw);
    const nInviteRaw = nrrValue > 0 ? nFpcRaw / (1 - nrrValue) : nFpcRaw;
    const nInvite = capSampleSizeAtPopulation(nInviteRaw, N);

    return {
        n0Raw: finiteN0Raw,
        nDeffRaw,
        nFpcRaw,
        nInviteRaw,
        n0: Math.ceil(finiteN0Raw),
        nDeff: Math.ceil(nDeffRaw),
        nFpc: Math.ceil(nFpcRaw),
        nInvite,
        expectedCompleted: nInvite * (1 - nrrValue),
        cappedAtPopulation: nInviteRaw > N,
    };
}

/** 计划发放量不能超过总体；存在无回答时，向全体发放仍不等于完整普查。 */
export function capSampleSizeAtPopulation(n: number, populationSize: number): number {
    const N = Math.floor(populationSize);
    if (!Number.isFinite(n) || n <= 0) return 0;
    if (!(N > 0)) return Math.ceil(n);
    return Math.min(Math.ceil(n), N);
}

/**
 * 有限总体方差因子。这里把 p(1-p) 或 σ² 定义为分母为 N 的有限总体方差，
 * 因此精确因子为 (N-n)/(N-1)，并与 n₁=n₀/(1+(n₀-1)/N) 保持同一口径。
 * 前置条件：N === 1 时仅对完整回收（sampleSize >= 1）定义普查零方差因子；
 * 若存在无回答导致 sampleSize < 1，调用方须先拦截并返回 null，不得误判为零误差普查。
 */
export function finitePopulationVarianceFactor(populationSize: number, sampleSize: number): number {
    const N = Math.floor(populationSize);
    if (!(N > 0) || !(sampleSize > 0)) return 0;
    if (sampleSize >= N) return 0;
    if (N === 1) return 0;
    return Math.max(0, (N - sampleSize) / (N - 1));
}

/**
 * 把分母 N−1 的有限总体方差 S² 换成分母 N 的 σ²。
 * 项目的均值规划公式使用 σ² 与 (N−n)/(N−1) 这一组一致口径。
 */
export function finitePopulationS2ToSigma2(s2: number, populationCount: number): number | null {
    if (!Number.isFinite(s2) || s2 < 0 || !Number.isInteger(populationCount) || populationCount < 1) {
        return null;
    }
    if (populationCount === 1) return 0;
    const scaled = s2 * (populationCount - 1);
    return Number.isFinite(scaled) ? scaled / populationCount : s2 * ((populationCount - 1) / populationCount);
}

function parseProportionEstimationParams(params: {
    confidenceLevel: unknown;
    marginOfError: unknown;
    populationSize: number | null | undefined;
    designEffect?: unknown;
    nonResponseRate?: unknown;
    p?: number;
}) {
    const populationSize = params.populationSize;
    if (typeof populationSize !== "number" || !Number.isSafeInteger(populationSize) || populationSize < 1) return null;
    const clStr = String(params.confidenceLevel);
    if (!isConfidenceLevel(clStr)) return null;
    const rawError = Number(params.marginOfError);
    if (!Number.isFinite(rawError)) return null;
    const e = normalizeMarginOfError(rawError);
    if (!(e > 0 && e < 1)) return null;
    const p = params.p ?? 0.5;
    const rawDeff = params.designEffect ?? 1;
    const rawNrr = params.nonResponseRate ?? 0;
    if (!Number.isFinite(p) || p <= 0 || p >= 1
        || typeof rawDeff !== "number" || !Number.isFinite(rawDeff) || !(rawDeff > 0)
        || typeof rawNrr !== "number" || !Number.isFinite(rawNrr) || rawNrr < 0 || rawNrr >= 1) return null;
    return { z: Z_VALUES[clStr], e, N: populationSize, p, deff: rawDeff, nrr: rawNrr };
}

export function calculateFinitePopulationSampleSize(params: {
    confidenceLevel: unknown;
    marginOfError: unknown;
    populationSize: number | null | undefined;
    designEffect?: unknown;
    nonResponseRate?: unknown;
    p?: number;  // 估计比例，默认为0.5（最保守估计）
}) {
    const parsed = parseProportionEstimationParams(params);
    if (!parsed) return null;
    const n0 = (Math.pow(parsed.z, 2) * parsed.p * (1 - parsed.p)) / Math.pow(parsed.e, 2);
    return applyDesignAdjustments(n0, parsed.N, parsed.deff, parsed.nrr).nInvite;
}

export function calculateSampleSizeMetrics(params: {
    confidenceLevel: unknown;
    marginOfError: unknown;
    populationSize: number | null | undefined;
    designEffect?: unknown;
    nonResponseRate?: unknown;
    p?: number;
}): SampleSizeMetrics | null {
    const parsed = parseProportionEstimationParams(params);
    if (!parsed) return null;
    const { z, e, N, p, deff, nrr } = parsed;
    const n0 = (Math.pow(z, 2) * p * (1 - p)) / Math.pow(e, 2);
    const adjusted = applyDesignAdjustments(n0, N, deff, nrr);
    const expectedCompleted = adjusted.expectedCompleted;
    // A fractional expected response count is not a singleton census. The
    // planning FPC (N-m)/(N-1) is undefined here, not a zero-error estimate.
    if (N === 1 && expectedCompleted < 1) return null;
    const fpc = finitePopulationVarianceFactor(N, expectedCompleted);
    const standardError = expectedCompleted > 0
        ? Math.sqrt(deff * p * (1 - p) / expectedCompleted * fpc)
        : 0;
    const relativeStandardError = p > 0 ? standardError / p : 0;
    const marginOfErrorAbs = z * standardError;

    return {
        n0: adjusted.n0Raw,
        nDeff: adjusted.nDeff,
        nFpc: adjusted.nFpc,
        n1: expectedCompleted,
        n: adjusted.nInvite,
        expectedCompleted,
        cappedAtPopulation: adjusted.cappedAtPopulation,
        precisionUnreachable: adjusted.cappedAtPopulation && marginOfErrorAbs > e + 1e-12,
        targetMarginOfError: e,
        standardError,
        relativeStandardError,
        marginOfError: marginOfErrorAbs,
        confidenceInterval: {
            lower: Math.max(0, p - marginOfErrorAbs),
            upper: Math.min(1, p + marginOfErrorAbs),
        },
    };
}

export function attachCalculatedSampleSize(samplePlan: Record<string, any>, populationSize: number | null | undefined) {
    if (!samplePlan?.confidenceLevel || !samplePlan?.marginOfError) {
        return samplePlan;
    }

    const estimationType = samplePlan.estimationType === "mean" ? "mean" : "proportion";
    const calculatedSampleSize = estimationType === "mean"
        ? calculateMeanEstimationSampleSize({
            confidenceLevel: samplePlan.confidenceLevel,
            marginOfError: samplePlan.marginOfError,
            populationSize,
            populationVariance: Number(samplePlan.populationVariance),
            designEffect: samplePlan.designEffect,
            nonResponseRate: samplePlan.nonResponseRate,
        })
        : calculateFinitePopulationSampleSize({
            confidenceLevel: samplePlan.confidenceLevel,
            marginOfError: samplePlan.marginOfError,
            populationSize,
            designEffect: samplePlan.designEffect,
            nonResponseRate: samplePlan.nonResponseRate,
        });

    if (calculatedSampleSize) {
        return { ...samplePlan, calculatedSampleSize };
    }

    return samplePlan;
}

// ========== 均值估计样本量计算（课件第16页） ==========

/**
 * Overflow/underflow-safe initial mean sample size n₀ = (Z · √σ² / e)².
 * Avoids squaring large or tiny margins e directly (e.g. e = 1.4e154 -> e² = Infinity).
 */
function computeMeanInitialSampleSize(z: number, sigma2: number, e: number): number {
    const ratio = (z * Math.sqrt(sigma2)) / e;
    return ratio * ratio;
}

/** 均值估计 n₀ 及 deff → FPC → 邀请数（无副作用，无参数校验）。 */
function meanEstimationCore(z: number, sigma2: number, e: number, N: number, deff: number, nrr: number) {
    const n0 = computeMeanInitialSampleSize(z, sigma2, e);
    const adjusted = applyDesignAdjustments(n0, N, deff, nrr);
    return {
        ...adjusted,
        n0: adjusted.n0Raw,
        n: adjusted.nInvite,
    };
}

function parseMeanEstimationParams(params: {
    confidenceLevel: unknown;
    marginOfError: unknown;
    populationSize: number | null | undefined;
    populationVariance: number;
    designEffect?: unknown;
    nonResponseRate?: unknown;
}) {
    const populationSize = params.populationSize;
    if (typeof populationSize !== "number" || !Number.isSafeInteger(populationSize) || populationSize < 1) return null;
    if (!Number.isFinite(params.populationVariance) || !(params.populationVariance > 0)) return null;
    const clStr = String(params.confidenceLevel);
    if (!isConfidenceLevel(clStr)) return null;
    const z = Z_VALUES[clStr];
    const e = Number(params.marginOfError);
    if (!Number.isFinite(e) || e <= 0) return null;
    const rawDeff = params.designEffect ?? 1;
    const rawNrr = params.nonResponseRate ?? 0;
    if (
        typeof rawDeff !== "number" || !Number.isFinite(rawDeff) || !(rawDeff > 0)
        || typeof rawNrr !== "number" || !Number.isFinite(rawNrr) || rawNrr < 0 || rawNrr >= 1
    ) return null;
    return {
        z, e,
        N: populationSize,
        sigma2: params.populationVariance,
        deff: rawDeff,
        nrr: rawNrr,
    };
}

/**
 * 均值估计下的样本量计算（简单随机抽样）
 *
 * 无限总体: n₀ = Z² × σ² / e²
 * 随后先乘 deff，再做有限总体校正，最后按无回答率换算邀请数。
 *
 * 其中 σ² 为按分母 N 定义的有限总体方差估计值，e 为绝对误差限（与均值同单位）。
 */
export function calculateMeanEstimationSampleSize(params: {
    confidenceLevel: unknown;
    marginOfError: unknown;
    populationSize: number | null | undefined;
    populationVariance: number;
    designEffect?: unknown;
    nonResponseRate?: unknown;
}): number | null {
    const parsed = parseMeanEstimationParams(params);
    if (!parsed) return null;
    return meanEstimationCore(parsed.z, parsed.sigma2, parsed.e, parsed.N, parsed.deff, parsed.nrr).n;
}

export interface MeanSampleSizeMetrics {
    n0: number;
    nDeff: number;
    nFpc: number;
    n1: number;
    n: number;
    expectedCompleted: number;
    cappedAtPopulation: boolean;
    precisionUnreachable: boolean;
    targetMarginOfError: number;
    standardError: number;
    relativeStandardError: number | null;
    marginOfError: number;
    confidenceInterval: { lower: number; upper: number } | null;
}

/**
 * 均值估计的精度指标计算。
 * estimatedMean 用于计算相对标准误差和置信区间。
 */
export function calculateMeanSampleSizeMetrics(params: {
    confidenceLevel: unknown;
    marginOfError: unknown;
    populationSize: number | null | undefined;
    populationVariance: number;
    designEffect?: unknown;
    nonResponseRate?: unknown;
    estimatedMean?: number;
}): MeanSampleSizeMetrics | null {
    const parsed = parseMeanEstimationParams(params);
    if (!parsed) return null;
    const { z, sigma2, N, deff, nrr } = parsed;

    const adjusted = meanEstimationCore(z, sigma2, parsed.e, N, deff, nrr);
    const deffValue = normalizeDeff(deff);
    const expectedCompleted = adjusted.expectedCompleted;
    // A fractional expected response count is not a singleton census. The
    // planning FPC (N-m)/(N-1) is undefined here, not a zero-error estimate.
    if (Math.floor(N) === 1 && expectedCompleted < 1) return null;
    const fpc = finitePopulationVarianceFactor(N, expectedCompleted);
    const standardError = expectedCompleted > 0
        ? Math.sqrt(sigma2) * Math.sqrt((deffValue / expectedCompleted) * fpc)
        : 0;

    const mean = params.estimatedMean;
    const hasMean = typeof mean === "number" && Number.isFinite(mean);
    const relativeStandardError = hasMean && mean !== 0 ? standardError / Math.abs(mean) : null;
    const marginOfErrorAbs = z * standardError;

    return {
        n0: adjusted.n0,
        nDeff: adjusted.nDeff,
        nFpc: adjusted.nFpc,
        n1: expectedCompleted,
        n: adjusted.nInvite,
        expectedCompleted,
        cappedAtPopulation: adjusted.cappedAtPopulation,
        precisionUnreachable: adjusted.cappedAtPopulation && marginOfErrorAbs > parsed.e + 1e-12,
        targetMarginOfError: parsed.e,
        standardError,
        relativeStandardError,
        marginOfError: marginOfErrorAbs,
        confidenceInterval: hasMean ? {
            lower: mean - marginOfErrorAbs,
            upper: mean + marginOfErrorAbs,
        } : null,
    };
}

// ========== 四步法中间步骤（课件第18页，供 UI 展示用） ==========

export interface SampleSizeSteps {
    n0: number; // Step 1: 初始样本量
    n1: number; // Step 2: 设计效应调整后
    n2: number; // Step 3: 有限总体校正后
    n3: number; // Step 4: 邀请数（封顶后）
    formulaLabel: string;
}

export interface SampleSizeStepDetails extends SampleSizeSteps {
    n0Raw: number;
    n1Raw: number;
    n2Raw: number;
    n3Raw: number;
}

export function calculateSampleSizeStepDetails(params: {
    estimationType: "proportion" | "mean";
    confidenceLevel: unknown;
    marginOfError: number;
    populationSize: number;
    populationVariance?: number;
    designEffect: number;
    nonResponseRate: number;
}): SampleSizeStepDetails {
    const clStr = String(params.confidenceLevel);
    const z = isConfidenceLevel(clStr) ? Z_VALUES[clStr] : 1.96;
    const N = params.populationSize;
    const deff = params.designEffect;
    const nrr = params.nonResponseRate;

    let n0Raw: number;
    let formulaLabel: string;

    if (params.estimationType === "mean") {
        const sigma2 = params.populationVariance ?? 0;
        const e = params.marginOfError;
        if (!Number.isFinite(e) || e <= 0 || !Number.isFinite(sigma2) || sigma2 <= 0) {
            return { n0Raw: 0, n1Raw: 0, n2Raw: 0, n3Raw: 0, n0: 0, n1: 0, n2: 0, n3: 0, formulaLabel: "Z²σ²/e²" };
        }
        n0Raw = computeMeanInitialSampleSize(z, sigma2, e);
        formulaLabel = "Z²σ²/e²";
    } else {
        const E = normalizeMarginOfError(params.marginOfError);
        if (E <= 0) {
            return { n0Raw: 0, n1Raw: 0, n2Raw: 0, n3Raw: 0, n0: 0, n1: 0, n2: 0, n3: 0, formulaLabel: "Z²p(1-p)/E²" };
        }
        n0Raw = (z * z * 0.25) / (E * E);
        formulaLabel = "Z²p(1-p)/E²";
    }

    const adjusted = applyDesignAdjustments(n0Raw, N, deff, nrr);

    return {
        n0Raw: adjusted.n0Raw,
        n1Raw: adjusted.nDeffRaw,
        n2Raw: adjusted.nFpcRaw,
        n3Raw: adjusted.nInviteRaw,
        n0: adjusted.n0,
        n1: adjusted.nDeff,
        n2: adjusted.nFpc,
        n3: adjusted.nInvite,
        formulaLabel,
    };
}
