import { describe, expect, test } from "bun:test";
import {
    autoBindQuestionnaireVariables,
    DEFAULT_CLEANING_CONFIG,
    type StoredExperimentWave,
} from "../../domain/fieldwork";
import { buildPopulationNumericStats } from "../../domain/statistics/population";
import {
    createTeaPricingDictionary,
    teaPricingFieldMapping,
    teaPricingFieldworkConfig,
    teaPricingQuestionnaire,
} from "../../db/seeds/tea-pricing-topic";
import { createTeaPricingPopulation } from "../../db/seeds/dogfood-fixtures";
import { finitePopulationS2ToSigma2 } from "./sample-plan";
import { validateMeanPlanVariance } from "./submit-validation";
import {
    buildWaveDiagnosticsMap,
    getFrameFieldsFromMapping,
    getVerifiedWave1EmpiricalVariance,
    getVerifiedWave1EmpiricalVariances,
    simulateWaveDispatchForCompletedMethods,
} from "./fieldwork-wave-service";

function createMultiMethodWave1Fixture() {
    const population = createTeaPricingPopulation();
    const dictionary = createTeaPricingDictionary("tea-multi-method-test", 1);
    const { questionnaire } = autoBindQuestionnaireVariables({
        questionnaire: teaPricingQuestionnaire,
        dictionary,
        taskId: 1,
        targetField: "最高支付意愿",
    });

    // Two distinct Wave 1 subsets so simple and stratified produce distinct positive empirical variances
    const simpleIndices = Array.from({ length: 24 }, (_, i) => i); // mostly 普通会员
    const stratifiedIndices = [
        ...Array.from({ length: 8 }, (_, i) => i),           // 普通会员
        ...Array.from({ length: 8 }, (_, i) => 96 + i),      // 银卡会员
        ...Array.from({ length: 8 }, (_, i) => 180 + i),     // 黑金会员
    ];

    const baseWave: StoredExperimentWave = {
        waveNumber: 1,
        kind: "pilot",
        label: "第 1 轮 · 首轮试投",
        questionnaire,
        samplePlan: {
            estimationType: "mean",
            confidenceLevel: "95",
            marginOfError: 2,
            populationVariance: 16,
            varianceSource: "prior_estimate",
            designEffect: 1,
            nonResponseRate: 0.1,
            recommendedSize: 24,
            finalSampleSize: 24,
        },
        samplingResults: {
            simple: { completed: true, serverGenerated: true, sampleCount: simpleIndices.length, indices: simpleIndices },
            stratified: {
                completed: true,
                serverGenerated: true,
                sampleCount: stratifiedIndices.length,
                stratifyBy: "会员等级",
                layers: [
                    { name: "普通会员", count: 96, sampleCount: 8 },
                    { name: "银卡会员", count: 84, sampleCount: 8 },
                    { name: "黑金会员", count: 60, sampleCount: 8 },
                ],
                indices: stratifiedIndices,
            },
        },
        fieldwork: null,
        cleaningConfig: { ...DEFAULT_CLEANING_CONFIG },
        completedAt: "2026-11-24T02:00:00.000Z",
    };

    const dispatched = simulateWaveDispatchForCompletedMethods({
        wave: baseWave,
        population,
        fieldMapping: teaPricingFieldMapping,
        fieldworkConfig: teaPricingFieldworkConfig,
        dictionary,
        seed: 20261124,
    });
    if (!dispatched.ok) throw new Error(dispatched.message);

    const wave1: StoredExperimentWave = { ...baseWave, fieldwork: dispatched.fieldwork };
    const diagMap = buildWaveDiagnosticsMap({
        wave: wave1,
        population,
        fieldMapping: teaPricingFieldMapping,
        fieldworkConfig: teaPricingFieldworkConfig,
        dictionary,
    });

    const popStat = buildPopulationNumericStats(population, ["最高支付意愿"])["最高支付意愿"]!;
    const actualPopVariance = finitePopulationS2ToSigma2(popStat.variance, popStat.count)!;

    return { population, dictionary, wave1, diagMap, actualPopVariance };
}

describe("fieldwork-wave-service empirical variance verification (QA-S2-03)", () => {
    test("returns verified empirical variances for all dispatched valid Wave 1 methods and matches any method", () => {
        const { population, dictionary, wave1, diagMap, actualPopVariance } = createMultiMethodWave1Fixture();
        const simpleVar = diagMap.simple?.empiricalTargetVariance;
        const stratifiedVar = diagMap.stratified?.empiricalTargetVariance;
        expect(simpleVar).toBeGreaterThan(0);
        expect(stratifiedVar).toBeGreaterThan(0);
        expect(Math.abs(simpleVar! - stratifiedVar!) / simpleVar!).toBeGreaterThan(1e-3);

        const verifiedList = getVerifiedWave1EmpiricalVariances({
            waves: [wave1],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
            dictionary,
        });
        expect(verifiedList).toContain(simpleVar!);
        expect(verifiedList).toContain(stratifiedVar!);
        expect(verifiedList).toHaveLength(2);

        // Single-value helper preserves first-method default and can also match a non-first method when plannedVariance is supplied
        expect(getVerifiedWave1EmpiricalVariance({
            waves: [wave1],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
            dictionary,
        })).toBe(simpleVar!);
        expect(getVerifiedWave1EmpiricalVariance({
            waves: [wave1],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
            dictionary,
            plannedVariance: stratifiedVar!,
        })).toBe(stratifiedVar!);

        // End-to-end provenance check with validateMeanPlanVariance: both dispatched methods pass, population σ² with wave1_empirical fails
        expect(validateMeanPlanVariance(
            { populationVariance: simpleVar, varianceSource: "wave1_empirical" },
            "mean",
            actualPopVariance,
            { verifiedEmpiricalVariances: verifiedList },
        )).toBeNull();
        expect(validateMeanPlanVariance(
            { populationVariance: stratifiedVar, varianceSource: "wave1_empirical" },
            "mean",
            actualPopVariance,
            { verifiedEmpiricalVariances: verifiedList },
        )).toBeNull();
        expect(validateMeanPlanVariance(
            { populationVariance: actualPopVariance, varianceSource: "wave1_empirical" },
            "mean",
            actualPopVariance,
            { verifiedEmpiricalVariances: verifiedList },
        )).toMatch(/首轮实测样本方差/);
    });

    test("returns empty list and null when Wave 1 is absent or has no fieldwork", () => {
        const population = createTeaPricingPopulation();
        expect(getVerifiedWave1EmpiricalVariances({
            waves: [],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
        })).toEqual([]);
        expect(getVerifiedWave1EmpiricalVariance({
            waves: [],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
        })).toBeNull();
    });

    test("C-05 rejects tampered Wave 1 fieldwork records or mismatched sampling indices via replay verification", () => {
        const { population, dictionary, wave1 } = createMultiMethodWave1Fixture();

        const tamperedDisposition = structuredClone(wave1);
        tamperedDisposition.fieldwork!.methods.simple!.records[0]!.durationSec += 1;
        expect(getVerifiedWave1EmpiricalVariances({
            waves: [tamperedDisposition],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
            dictionary,
        })).toEqual([]);
        expect(getVerifiedWave1EmpiricalVariance({
            waves: [tamperedDisposition],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
            dictionary,
        })).toBeNull();

        const tamperedIndices = structuredClone(wave1);
        const sr = tamperedIndices.samplingResults as Record<string, { indices: number[] }>;
        sr.simple!.indices = [...sr.simple!.indices.slice(1), 239];
        expect(getVerifiedWave1EmpiricalVariances({
            waves: [tamperedIndices],
            population,
            fieldMapping: teaPricingFieldMapping,
            fieldworkConfig: teaPricingFieldworkConfig,
            dictionary,
        })).toEqual([]);
    });

    test("F-07 preserves untrimmed padded identifier key across object and JSON-string fieldMapping and resolves sampleAnomalies unitId", () => {
        const objectMapping = {
            identifier: " 编号 ",
            stratified: [" 会员等级 "],
            numeric: ["消费额"],
            analysisTarget: { kind: "mean" as const, field: "消费额" },
        };
        const jsonMapping = JSON.stringify(objectMapping);

        for (const mapping of [objectMapping, jsonMapping]) {
            const extracted = getFrameFieldsFromMapping(mapping);
            expect(extracted.identifierField).toBe(" 编号 ");
            expect(extracted.frameFields).toEqual([" 编号 ", " 会员等级 "]);
        }
        expect(getFrameFieldsFromMapping(JSON.stringify({ identifier: "   ", stratified: ["   "] }))).toEqual({
            frameFields: [],
            identifierField: undefined,
        });

        const paddedPopulation = [
            { " 编号 ": "VIP-0001", " 会员等级 ": "黑金", 消费额: 88 },
            { " 编号 ": "VIP-0002", " 会员等级 ": "普通", 消费额: 36 },
        ];
        const waveWithAnomaly: StoredExperimentWave = {
            waveNumber: 1,
            kind: "pilot",
            label: "第 1 轮 · 首轮试投",
            questionnaire: { title: "问卷", welcomeText: "欢迎", endingText: "感谢", questions: [] },
            samplePlan: { confidenceLevel: "95", finalSampleSize: 2 },
            samplingResults: {
                simple: { completed: true, serverGenerated: true, sampleCount: 2, indices: [0, 1] },
            },
            fieldwork: {
                methods: {
                    simple: {
                        method: "simple",
                        dispatchSeed: 42,
                        dispatchedAt: "2026-12-01T00:00:00.000Z",
                        invitedCount: 2,
                        records: [
                            { populationIndex: 0, disposition: "refused", durationSec: 0, answeredQuestionCount: 0 },
                            { populationIndex: 1, disposition: "valid_complete", durationSec: 90, answeredQuestionCount: 5 },
                        ],
                    },
                },
            },
            cleaningConfig: { ...DEFAULT_CLEANING_CONFIG },
            completedAt: null,
        };

        for (const mapping of [objectMapping, jsonMapping]) {
            const diagMap = buildWaveDiagnosticsMap({
                wave: waveWithAnomaly,
                population: paddedPopulation,
                fieldMapping: mapping,
                fieldworkConfig: teaPricingFieldworkConfig,
            });
            expect(diagMap.simple?.sampleAnomalies).toHaveLength(1);
            expect(diagMap.simple?.sampleAnomalies[0]?.unitId).toBe("VIP-0001");
        }
    });
});
