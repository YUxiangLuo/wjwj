import { expect, test } from "bun:test";
import {
    attachCalculatedSampleSize,
    calculateFinitePopulationSampleSize,
    calculateSampleSizeMetrics,
    calculateMeanEstimationSampleSize,
    calculateMeanSampleSizeMetrics,
    calculateSampleSizeStepDetails,
    finitePopulationS2ToSigma2,
    finitePopulationVarianceFactor,
} from "./sample-plan";

test("basic sample size with 95% confidence and 5% margin", () => {
    const n = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
    });
    expect(n).toBeGreaterThan(200);
    expect(n).toBeLessThan(400);
});

test("design effect > 1 increases sample size without doubling after FPC", () => {
    const base = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
    });
    const withDeff = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
        designEffect: 2,
    });
    const n0 = 1.96 ** 2 * 0.25 / 0.05 ** 2;
    const expected = Math.ceil(2 * n0 * 1000 / (999 + 2 * n0));
    expect(withDeff).toBe(expected);
    expect(withDeff).toBeGreaterThan(base!);
    expect(withDeff).toBeLessThan(base! * 2);
});

test("non-response rate increases sample size", () => {
    const base = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
    });
    const withNRR = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
        nonResponseRate: 0.2,
    });
    // n / (1 - 0.2) = n / 0.8 = n * 1.25
    expect(withNRR).toBeGreaterThan(base!);
    expect(withNRR).toBeLessThanOrEqual(Math.ceil(base! / 0.8));
});

test("design effect and non-response rate combine multiplicatively", () => {
    const withBoth = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
        designEffect: 1.5,
        nonResponseRate: 0.1,
    });
    const base = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
    });
    expect(withBoth).toBeGreaterThan(base!);
    const n0 = 1.96 ** 2 * 0.25 / 0.05 ** 2;
    const nFpc = (n0 * 1.5) * 1000 / (999 + n0 * 1.5);
    const expected = Math.ceil(nFpc / 0.9);
    expect(withBoth).toBe(expected);
});

test("ST-B2 preserves raw design-effect and nonresponse steps until the final invitation rounding", () => {
    const params = {
        estimationType: "proportion" as const,
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 1000,
        designEffect: 1.5,
        nonResponseRate: 0.2,
    };
    const details = calculateSampleSizeStepDetails(params);
    expect(details.n0Raw).toBeCloseTo(384.16, 12);
    expect(details.n1Raw).toBeCloseTo(576.24, 12);
    expect(details.n2Raw).toBeCloseTo(365.8109240496686, 12);
    expect(details.n3Raw).toBeCloseTo(457.2636550620857, 12);
    expect(details.n3).toBe(458);

    const metrics = calculateSampleSizeMetrics(params);
    expect(metrics?.n).toBe(458);
    expect(metrics?.expectedCompleted).toBeCloseTo(366.4, 12);
});

test("returns null for invalid population size", () => {
    expect(calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 0,
    })).toBeNull();
    expect(calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: -10,
    })).toBeNull();
    expect(calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: NaN,
    })).toBeNull();
    expect(calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: null,
    })).toBeNull();
    expect(calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: undefined,
    })).toBeNull();
});

test("returns null for unsupported confidence level", () => {
    const result = calculateFinitePopulationSampleSize({
        confidenceLevel: "80",
        marginOfError: "5",
        populationSize: 1000,
    });
    expect(result).toBeNull();
});

test("N=200 deff=2 uses variance-equation sample size 159, not a census", () => {
    const n = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 200,
        designEffect: 2,
    });
    expect(n).toBe(159);

    const metrics = calculateSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 200,
        designEffect: 2,
    });
    expect(metrics?.n).toBe(159);
    expect(metrics?.cappedAtPopulation).toBe(false);
    expect(metrics?.precisionUnreachable).toBe(false);
    expect(metrics?.marginOfError).toBeCloseTo(0.05, 3);

    const steps = calculateSampleSizeStepDetails({
        estimationType: "proportion",
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 200,
        designEffect: 2,
        nonResponseRate: 0,
    });
    expect(steps.n3).toBe(159);
    expect(steps.n1).toBeGreaterThan(steps.n2);
    expect(steps.n2).toBe(159);
});

test("N=200 NRR=50% caps invitations at 200 and shows unreachable 5% ME", () => {
    const metrics = calculateSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 200,
        designEffect: 1,
        nonResponseRate: 0.5,
    });
    expect(metrics?.n).toBe(200);
    expect(metrics?.cappedAtPopulation).toBe(true);
    expect(metrics?.expectedCompleted).toBe(100);
    expect(metrics?.precisionUnreachable).toBe(true);
    expect(metrics?.marginOfError).toBeCloseTo(1.96 * Math.sqrt(0.25 / 100 * 100 / 199), 4);
});

test("mean recommended sample size is capped at the population size", () => {
    const n = calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 1,
        populationSize: 80,
        populationVariance: 400,
        designEffect: 2,
        nonResponseRate: 0.2,
    });
    expect(n).toBe(80);

    const metrics = calculateMeanSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 1,
        populationSize: 80,
        populationVariance: 400,
        designEffect: 2,
        nonResponseRate: 0.2,
    });
    expect(metrics?.n).toBe(80);
    expect(metrics?.cappedAtPopulation).toBe(true);
});

test("deff = 1 does not change the result", () => {
    const base = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
    });
    const withDeff1 = calculateFinitePopulationSampleSize({
        confidenceLevel: "95",
        marginOfError: "5",
        populationSize: 1000,
        designEffect: 1,
    });
    expect(withDeff1).toBe(base);
});

// ========== calculateSampleSizeMetrics tests ==========

test("finite population variance factor uses the exact denominator-N convention", () => {
    expect(finitePopulationVarianceFactor(60, 53)).toBeCloseTo(7 / 59, 14);
    expect(finitePopulationVarianceFactor(60, 60)).toBe(0);
});

test("finite-population variance conversion avoids intermediate overflow", () => {
    expect(finitePopulationS2ToSigma2(1e306, 1000)).toBe(1e306 * 0.999);
});

test("finite-population S² is converted from denominator N−1 to denominator N", () => {
    expect(finitePopulationS2ToSigma2(50, 24)).toBeCloseTo(47.916666666666664, 14);
    expect(finitePopulationS2ToSigma2(67.128040201005, 200)).toBeCloseTo(66.7924, 10);
    expect(finitePopulationS2ToSigma2(-1, 200)).toBeNull();
});

test("metrics SE includes finite population correction", () => {
    const metrics = calculateSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 1000,
    });
    expect(metrics).not.toBeNull();
    const p = 0.5;
    const effectiveN = metrics!.expectedCompleted;
    const seWithoutFPC = Math.sqrt(p * (1 - p) / effectiveN);
    const expected = Math.sqrt(p * (1 - p) / effectiveN * ((1000 - effectiveN) / 999));
    expect(metrics!.standardError).toBeCloseTo(expected, 14);
    expect(metrics!.standardError).toBeLessThan(seWithoutFPC);
    expect(metrics!.standardError).toBeGreaterThan(0);
});

test("metrics returns valid confidence interval", () => {
    const metrics = calculateSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 10000,
    });
    expect(metrics).not.toBeNull();
    expect(metrics!.confidenceInterval!.lower).toBeGreaterThanOrEqual(0);
    expect(metrics!.confidenceInterval!.upper).toBeLessThanOrEqual(1);
    expect(metrics!.confidenceInterval!.lower).toBeLessThan(metrics!.confidenceInterval!.upper);
});

test("metrics RSE equals SE / p", () => {
    const metrics = calculateSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 5000,
        p: 0.3,
    });
    expect(metrics).not.toBeNull();
    const expectedRSE = metrics!.standardError / 0.3;
    expect(Math.abs(metrics!.relativeStandardError! - expectedRSE)).toBeLessThan(1e-10);
});

test("metrics returns null for invalid population", () => {
    expect(calculateSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 0,
    })).toBeNull();
});

// ========== calculateMeanEstimationSampleSize tests ==========

test("mean estimation: basic sample size calculation", () => {
    // n0 = Z² × σ² / e² = 1.96² × 100 / 4 = 96.04 → with FPC for N=1000
    const n = calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 1000,
        populationVariance: 100,
    });
    expect(n).not.toBeNull();
    expect(n!).toBeGreaterThan(50);
    expect(n!).toBeLessThan(200);
});

test("mean estimation: larger variance increases sample size", () => {
    const nSmall = calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 5000,
        populationVariance: 50,
    });
    const nLarge = calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 5000,
        populationVariance: 200,
    });
    expect(nSmall).not.toBeNull();
    expect(nLarge).not.toBeNull();
    expect(nLarge!).toBeGreaterThan(nSmall!);
});

test("mean estimation: deff and NRR adjust multiplicatively", () => {
    const base = calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 10000,
        populationVariance: 100,
    });
    const adjusted = calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 10000,
        populationVariance: 100,
        designEffect: 2,
        nonResponseRate: 0.1,
    });
    expect(base).not.toBeNull();
    expect(adjusted).not.toBeNull();
    expect(adjusted!).toBeGreaterThan(base!);
    const n0 = 1.96 ** 2 * 100 / 4;
    const nFpc = (n0 * 2) * 10000 / (9999 + n0 * 2);
    expect(adjusted).toBe(Math.ceil(nFpc / 0.9));
});

test("mean estimation: returns null for invalid inputs", () => {
    expect(calculateMeanEstimationSampleSize({
        confidenceLevel: "95", marginOfError: 2,
        populationSize: 0, populationVariance: 100,
    })).toBeNull();
    expect(calculateMeanEstimationSampleSize({
        confidenceLevel: "95", marginOfError: 2,
        populationSize: 1000, populationVariance: 0,
    })).toBeNull();
    expect(calculateMeanEstimationSampleSize({
        confidenceLevel: "95", marginOfError: 0,
        populationSize: 1000, populationVariance: 100,
    })).toBeNull();
    expect(calculateMeanEstimationSampleSize({
        confidenceLevel: "80", marginOfError: 2,
        populationSize: 1000, populationVariance: 100,
    })).toBeNull();
});

test("mean estimation: infinite population approaches n0 = Z²σ²/e²", () => {
    const n = calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 10_000_000,
        populationVariance: 100,
    });
    // n0 = 1.96² × 100 / 4 = 96.04 → ceil = 97
    expect(n).toBe(97);
});

// ========== calculateMeanSampleSizeMetrics tests ==========

test("mean metrics: returns valid SE and confidence interval", () => {
    const metrics = calculateMeanSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 5000,
        populationVariance: 100,
        estimatedMean: 50,
    });
    expect(metrics).not.toBeNull();
    expect(metrics!.standardError).toBeGreaterThan(0);
    expect(metrics!.confidenceInterval!.lower).toBeLessThan(50);
    expect(metrics!.confidenceInterval!.upper).toBeGreaterThan(50);
});

test("mean metrics: RSE = SE / |mean|", () => {
    const metrics = calculateMeanSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 5000,
        populationVariance: 100,
        estimatedMean: 50,
    });
    expect(metrics).not.toBeNull();
    expect(Math.abs(metrics!.relativeStandardError! - metrics!.standardError / 50)).toBeLessThan(1e-10);
});

test("attachCalculatedSampleSize uses mean formula when estimationType=mean", () => {
    const attached = attachCalculatedSampleSize({
        estimationType: "mean",
        confidenceLevel: "95",
        marginOfError: 2,
        populationVariance: 100,
        designEffect: 1,
        nonResponseRate: 0,
    }, 5000);

    expect(attached.calculatedSampleSize).toBe(
        calculateMeanEstimationSampleSize({
            confidenceLevel: "95",
            marginOfError: 2,
            populationSize: 5000,
            populationVariance: 100,
            designEffect: 1,
            nonResponseRate: 0,
        }),
    );
});

test("attachCalculatedSampleSize keeps proportion formula as default", () => {
    const attached = attachCalculatedSampleSize({
        confidenceLevel: "95",
        marginOfError: 5,
        designEffect: 1,
        nonResponseRate: 0,
    }, 1000);

    expect(attached.calculatedSampleSize).toBe(
        calculateFinitePopulationSampleSize({
            confidenceLevel: "95",
            marginOfError: 5,
            populationSize: 1000,
            designEffect: 1,
            nonResponseRate: 0,
        }),
    );
});

test("step details expose raw values consistent with canonical formulas", () => {
    const details = calculateSampleSizeStepDetails({
        estimationType: "proportion",
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 8000,
        designEffect: 1,
        nonResponseRate: 0,
    });

    expect(details.n0Raw).toBeCloseTo(384.16, 2);
    expect(details.n1Raw).toBeCloseTo(384.16, 2);
    expect(details.n2Raw).toBeCloseTo(366.60, 2);
    expect(details.n0).toBe(385);
    expect(details.n2).toBe(367);
});

// ========== Regression tests: QA-S0-03, QA-S2-02 ==========

test("QA-S0-03: N=1 with nonResponseRate>0 returns null instead of fake zero-error census in proportion and mean planners", () => {
    // Proportion planner baseline already returns null
    expect(calculateSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 5,
        populationSize: 1,
        designEffect: 1,
        nonResponseRate: 0.2,
    })).toBeNull();

    // Mean planner must not misreport expectedCompleted=0.8 as SE=0, MOE=0 census
    expect(calculateMeanSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 1,
        populationVariance: 100,
        designEffect: 1,
        nonResponseRate: 0.2,
    })).toBeNull();

    // Complete response (nrr=0) on N=1 remains a valid singleton census
    const meanCensus = calculateMeanSampleSizeMetrics({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 1,
        populationVariance: 100,
        designEffect: 1,
        nonResponseRate: 0,
    });
    expect(meanCensus).not.toBeNull();
    expect(meanCensus!.n).toBe(1);
    expect(meanCensus!.expectedCompleted).toBe(1);
    expect(meanCensus!.standardError).toBe(0);
    expect(meanCensus!.marginOfError).toBe(0);
});

test("QA-S2-02: parseMeanEstimationParams rejects non-finite populationVariance while preserving legacy deff/nrr fallback", () => {
    for (const badVariance of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
        expect(calculateMeanEstimationSampleSize({
            confidenceLevel: "95",
            marginOfError: 2,
            populationSize: 1000,
            populationVariance: badVariance,
        })).toBeNull();
        expect(calculateMeanSampleSizeMetrics({
            confidenceLevel: "95",
            marginOfError: 2,
            populationSize: 1000,
            populationVariance: badVariance,
        })).toBeNull();
    }

    // Omitted deff and nrr default cleanly to deff=1, nrr=0
    expect(calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 2,
        populationSize: 1000,
        populationVariance: 100,
    })).toBe(88);
});

test("V-10 O-STAT-02 mean sample size planning avoids e^2 overflow/underflow and validates deff/nrr parity", () => {
    // Large-scale topic: y = [0, 1e153, 2e153, 1.5e153], sigma2 = 5.46875e305, e = 1.4e154
    // Exact n0 = (1.96 * sqrt(5.46875e305) / 1.4e154)^2 = 0.01071875 -> recommendedSize = 1
    const sigma2 = 5.46875e305;
    const e = 1.4e154;
    const base = {
        confidenceLevel: "95",
        marginOfError: e,
        populationSize: 4,
        populationVariance: sigma2,
        designEffect: 1,
        nonResponseRate: 0,
    };
    expect(calculateMeanEstimationSampleSize(base)).toBe(1);

    const steps = calculateSampleSizeStepDetails({ ...base, estimationType: "mean" });
    expect(steps.n0Raw).toBeCloseTo(0.01071875, 12);
    expect(steps.n0).toBe(1);
    expect(steps.n1).toBe(1);
    expect(steps.n2).toBe(1);
    expect(steps.n3).toBe(1);

    const metrics = calculateMeanSampleSizeMetrics(base)!;
    expect(metrics).not.toBeNull();
    expect(metrics.n0).toBeCloseTo(0.01071875, 12);
    expect(metrics.n).toBe(1);
    expect(Number.isFinite(metrics.standardError)).toBe(true);
    expect(Number.isFinite(metrics.marginOfError)).toBe(true);

    // Tiny-scale topic where e*e would underflow to 0: sigma2 = 1e-300, e = 1e-150 -> n0 = 1.96^2 = 3.8416
    const tinySteps = calculateSampleSizeStepDetails({
        estimationType: "mean",
        confidenceLevel: "95",
        marginOfError: 1e-150,
        populationSize: 1000,
        populationVariance: 1e-300,
        designEffect: 1,
        nonResponseRate: 0,
    });
    expect(tinySteps.n0Raw).toBeCloseTo(3.8416, 12);
    expect(tinySteps.n3).toBe(4);
    expect(calculateMeanEstimationSampleSize({
        confidenceLevel: "95",
        marginOfError: 1e-150,
        populationSize: 1000,
        populationVariance: 1e-300,
        designEffect: 1,
        nonResponseRate: 0,
    })).toBe(4);

    // Parity with parseProportionEstimationParams: invalid deff/nrr/populationSize return null
    const validBase = { confidenceLevel: "95", marginOfError: 2, populationSize: 1000, populationVariance: 100 };
    for (const designEffect of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, "2"]) {
        expect(calculateMeanEstimationSampleSize({ ...validBase, designEffect })).toBeNull();
        expect(calculateMeanSampleSizeMetrics({ ...validBase, designEffect })).toBeNull();
    }
    for (const nonResponseRate of [-0.1, 1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "0.1"]) {
        expect(calculateMeanEstimationSampleSize({ ...validBase, nonResponseRate })).toBeNull();
        expect(calculateMeanSampleSizeMetrics({ ...validBase, nonResponseRate })).toBeNull();
    }
    for (const populationSize of [1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(calculateMeanEstimationSampleSize({ ...validBase, populationSize })).toBeNull();
        expect(calculateMeanSampleSizeMetrics({ ...validBase, populationSize })).toBeNull();
    }
});
