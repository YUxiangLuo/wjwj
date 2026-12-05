import { expect, test } from "bun:test";
import { truncateCategoricalDistributions } from "./distributions";
import { calculateUnivariate } from "../variables/analysis";
import { calculateDesignWeights } from "../variables/design-weights";
import type { VariableDefinition } from "../variables/types";
import {
    calculateFinitePopulationSampleSize,
    calculateSampleSizeMetrics,
} from "../../student/experiment/sample-plan";

const continuous: VariableDefinition = {
    field: "x", label: "值", unit: "", kind: "continuous", categories: [], missing: [],
};

test("proportion planning rejects non-finite or out-of-domain parameters", () => {
    const base = { confidenceLevel: "95", marginOfError: 5, populationSize: 100 };
    for (const marginOfError of [0, -1, 100, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(calculateFinitePopulationSampleSize({ ...base, marginOfError })).toBeNull();
        expect(calculateSampleSizeMetrics({ ...base, marginOfError })).toBeNull();
    }
    for (const p of [0, 1, -0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(calculateFinitePopulationSampleSize({ ...base, p })).toBeNull();
        expect(calculateSampleSizeMetrics({ ...base, p })).toBeNull();
    }
    for (const designEffect of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(calculateFinitePopulationSampleSize({ ...base, designEffect })).toBeNull();
        expect(calculateSampleSizeMetrics({ ...base, designEffect })).toBeNull();
    }
    for (const nonResponseRate of [-0.01, 1, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(calculateFinitePopulationSampleSize({ ...base, nonResponseRate })).toBeNull();
        expect(calculateSampleSizeMetrics({ ...base, nonResponseRate })).toBeNull();
    }
    for (const populationSize of [1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(calculateFinitePopulationSampleSize({ ...base, populationSize })).toBeNull();
        expect(calculateSampleSizeMetrics({ ...base, populationSize })).toBeNull();
    }
});

test("proportion planning is symmetric in p and monotone in precision and confidence", () => {
    const sampleSize = (p: number, marginOfError = 5, confidenceLevel = "95") =>
        calculateFinitePopulationSampleSize({ populationSize: 10_000, confidenceLevel, marginOfError, p })!;
    for (const p of [0.01, 0.1, 0.25, 0.4]) {
        expect(sampleSize(p)).toBe(sampleSize(1 - p));
        expect(sampleSize(p)).toBeLessThanOrEqual(sampleSize(0.5));
    }
    for (const p of [0.01, 0.1, 0.5, 0.9, 0.99]) {
        expect(sampleSize(p, 2)).toBeGreaterThanOrEqual(sampleSize(p, 5));
        expect(sampleSize(p, 5, "99")).toBeGreaterThanOrEqual(sampleSize(p, 5, "95"));
        expect(sampleSize(p, 5, "95")).toBeGreaterThanOrEqual(sampleSize(p, 5, "90"));
    }
});

test("stratified weights verify population counts and sampled counts, not only layer names", () => {
    const population = [{ g: "A" }, { g: "A" }, { g: "B" }];
    expect(() => calculateDesignWeights({
        method: "stratified", stratifyBy: "g",
        layers: [{ name: "A", count: 100, sampleCount: 1 }, { name: "B", count: 1, sampleCount: 1 }],
    }, population, [0, 2])).toThrow(/总体|分层设计/);
    expect(() => calculateDesignWeights({
        method: "stratified", stratifyBy: "g",
        layers: [{ name: "A", count: 2, sampleCount: 1 }, { name: "B", count: 1, sampleCount: 1 }],
    }, population, [0, 1])).toThrow(/样本|分层设计/);
});

test("a sample cannot count the same population unit more than once", () => {
    const population = [{ x: 0 }, { x: 10 }];
    expect(() => calculateUnivariate({ population, indices: [0, 0], variable: continuous, weighted: false }))
        .toThrow(/重复/);
    expect(() => calculateDesignWeights({ method: "simple", populationSize: 2, sampleCount: 2 }, population, [0, 0]))
        .toThrow(/重复/);
});

test("category preservation cannot break the twenty-bucket display contract", () => {
    const population = Object.fromEntries(Array.from({ length: 21 }, (_, index) => [`C${index}`, 100 / 21]));
    const preserved = Array.from({ length: 20 }, (_, index) => `C${index}`);
    const result = truncateCategoricalDistributions(population, {
        simple: population, systematic: population, pps: population, stratified: population,
    }, preserved)!;
    expect(Object.keys(result.population)).toHaveLength(20);
    expect(Object.values(result.population).reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 12);
    for (const distribution of Object.values(result.methods)) {
        expect(Object.keys(distribution)).toHaveLength(20);
        expect(Object.values(distribution).reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 12);
    }
});
