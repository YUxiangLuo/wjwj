import { describe, expect, test } from "bun:test";
import * as XLSX from "xlsx";
import { parseSpreadsheetFile } from "../../lib/spreadsheet";
import type { QuestionnaireData } from "../../lib/questionnaire-types";
import type { VariableDictionary } from "../variables/types";
import { calculateCrossTab } from "../variables/analysis";
import {
    autoBindQuestionnaireVariables,
    buildDictionaryMissingKeyMap,
    buildMethodFieldworkDiagnostics,
    evaluateQuestionnaireBurden,
    isValueMissingForField,
    materializeFieldworkSample,
    simulateMethodFieldwork,
    validateAdjustmentPlan,
    verifyMethodFieldworkReplay,
} from "./index";

const samplePopulation = Array.from({ length: 60 }, (_, idx) => {
    const tier = idx < 20 ? "黑卡会员" : idx < 40 ? "活跃会员" : "普通顾客";
    const wtp = idx === 0 ? 0 : tier === "黑卡会员" ? 28 + (idx % 5) : tier === "活跃会员" ? 19 + (idx % 4) : 13 + (idx % 3);
    return {
        顾客编号: `C${String(idx + 1).padStart(3, "0")}`,
        会员等级: tier,
        支付意愿: wtp,
        月消费频次: 2 + (idx % 6),
    };
});

const sampleDictionary: VariableDictionary = {
    source: "hash-demo-1",
    revision: 1,
    variables: [
        { field: "顾客编号", label: "顾客编号", unit: "", kind: "identifier", categories: [], missing: [null] },
        {
            field: "会员等级",
            label: "会员等级",
            unit: "",
            kind: "ordinal",
            categories: [
                { value: "普通顾客", label: "普通顾客" },
                { value: "活跃会员", label: "活跃会员" },
                { value: "黑卡会员", label: "黑卡会员" },
            ],
            missing: [null],
        },
        { field: "支付意愿", label: "支付意愿", unit: "元", kind: "continuous", categories: [], missing: [null] },
        { field: "月消费频次", label: "月消费频次", unit: "次", kind: "continuous", categories: [], missing: [null] },
    ],
};

const baseQuestionnaire: QuestionnaireData = {
    title: "新锐茶饮定价调研",
    welcomeText: "您好！本次匿名商业调研用于了解消费者新品支付意愿，数据严格保密且仅用于汇总统计分析。",
    endingText: "感谢您的宝贵意见！",
    questions: [
        { id: "q1", section: "main", type: "numeric", content: "您对本款新品单杯最高支付意愿是多少？", unit: "元", numericMin: 1, numericMax: 60, decimalPlaces: 0 },
        { id: "q2", section: "background", type: "single", content: "您的会员等级属于？", options: ["普通顾客", "活跃会员", "黑卡会员"] },
    ],
};

describe("Business statistics fieldwork simulation & quality control engine", () => {
    test("autoBindQuestionnaireVariables binds matching questions and evaluates burden", () => {
        const { questionnaire, newlyBoundCount } = autoBindQuestionnaireVariables({
            questionnaire: baseQuestionnaire,
            dictionary: sampleDictionary,
            taskId: 7,
            targetField: "支付意愿",
        });
        expect(newlyBoundCount).toBe(2);
        const burden = evaluateQuestionnaireBurden(questionnaire, sampleDictionary, { kind: "mean", field: "支付意愿" });
        expect(burden.primaryTargetBound).toBe(true);
        expect(burden.unboundVariables).toEqual(["月消费频次"]);
        expect(burden.welcomeHasPurposeAndPrivacy).toBe(true);
    });

    test("simulateMethodFieldwork is deterministic, replayable, and detects numeric range blocking on 0 values", () => {
        const { questionnaire } = autoBindQuestionnaireVariables({
            questionnaire: baseQuestionnaire,
            dictionary: sampleDictionary,
            taskId: 7,
        });
        const indices = Array.from({ length: 40 }, (_, i) => i);
        const config = {
            version: 1 as const,
            preset: "stratum_differential" as const,
            baseUnitNonResponseRate: 0.15,
            stratumField: "会员等级",
            stratumNonResponseRates: { 黑卡会员: 0.45, 活跃会员: 0.15, 普通顾客: 0.08 },
            baseSpeederRate: 0.12,
            baseStraightlinerRate: 0.08,
            baseItemSkipRate: 0.02,
            contactCostPerUnit: 5,
            incentiveCostPerComplete: 15,
        };

        const run1 = simulateMethodFieldwork({
            method: "simple",
            population: samplePopulation,
            indices,
            questionnaire,
            dictionary: sampleDictionary,
            analysisTarget: { kind: "mean", field: "支付意愿" },
            fieldworkConfig: config,
            dispatchSeed: 20261121,
            dispatchedAt: "2026-11-21T10:00:00.000Z",
        });
        const run2 = simulateMethodFieldwork({
            method: "simple",
            population: samplePopulation,
            indices,
            questionnaire,
            dictionary: sampleDictionary,
            analysisTarget: { kind: "mean", field: "支付意愿" },
            fieldworkConfig: config,
            dispatchSeed: 20261121,
            dispatchedAt: "2026-11-21T10:00:00.000Z",
        });

        expect(run1).toEqual(run2);
        expect(verifyMethodFieldworkReplay({
            stored: run1,
            population: samplePopulation,
            indices,
            questionnaire,
            dictionary: sampleDictionary,
            analysisTarget: { kind: "mean", field: "支付意愿" },
            fieldworkConfig: config,
        })).toBe(true);

        // Masking check: unbound field 月消费频次 should be null on respondent rows
        const materialized = materializeFieldworkSample({
            population: samplePopulation,
            samplingIndices: indices,
            fieldworkResult: run1,
            questionnaire,
            dictionary: sampleDictionary,
            frameFields: ["顾客编号", "会员等级"],
            analysisTarget: { kind: "mean", field: "支付意愿" },
        });
        expect(materialized.cleanedRows.length).toBeGreaterThan(0);
        expect(materialized.cleanedRows[0]!.月消费频次).toBeNull();

        const diagnostics = buildMethodFieldworkDiagnostics({
            method: "simple",
            population: samplePopulation,
            samplingIndices: indices,
            fieldworkResult: run1,
            fieldworkConfig: config,
            questionnaire,
            dictionary: sampleDictionary,
            frameFields: ["顾客编号", "会员等级"],
            identifierField: "顾客编号",
            analysisTarget: { kind: "mean", field: "支付意愿" },
        });
        expect(diagnostics.invitedCount).toBe(40);
        expect(diagnostics.cleanedValidCount).toBeLessThanOrEqual(diagnostics.completedRawCount);
        // Question 1 had numericMin=1 while population row 0 has 支付意愿=0 -> range conflict flagged!
        expect(diagnostics.questionDiagnostics[0]!.warnings.some((w) => w.includes("数值上下限拦截"))).toBe(true);
        expect(diagnostics.estimates.length).toBeGreaterThanOrEqual(3);
    });

    test("calculateCrossTab computes subgroup means across customer tiers", () => {
        const indices = Array.from({ length: 60 }, (_, i) => i);
        const result = calculateCrossTab({
            rows: samplePopulation,
            indices,
            variable: sampleDictionary.variables[2]!,
            groupVariable: sampleDictionary.variables[1]!,
            weighted: false,
        });
        expect(result.kind).toBe("crosstab");
        expect(result.groups).toHaveLength(3);
        const blackCard = result.groups.find((g) => g.groupLabel === "黑卡会员")!;
        const regular = result.groups.find((g) => g.groupLabel === "普通顾客")!;
        expect(blackCard.mean!).toBeGreaterThan(regular.mean!);
    });

    test("validateAdjustmentPlan enforces structured closed-loop reflection", () => {
        expect(validateAdjustmentPlan({ identifiedIssues: [], plannedActions: ["revise_questionnaire"], rationale: "需要修改问卷长度以提升回答率并重抽" })).toContain("至少勾选 1 项");
        expect(validateAdjustmentPlan({
            identifiedIssues: ["stratum_response_bias", "careless_responses"],
            plannedActions: ["upgrade_sampling_design", "recalibrate_sample_size"],
            rationale: "首轮试投中黑卡会员有效应答率偏低且存在闪电废卷，二轮剔除废卷并按会员等级分层补量。",
        })).toBeNull();
    });

    test("verifyMethodFieldworkReplay accepts PostgreSQL jsonb reordered object keys", () => {
        const { questionnaire } = autoBindQuestionnaireVariables({
            questionnaire: baseQuestionnaire,
            dictionary: sampleDictionary,
            taskId: 7,
        });
        const indices = Array.from({ length: 20 }, (_, i) => i);
        const simulated = simulateMethodFieldwork({
            method: "simple",
            population: samplePopulation,
            indices,
            questionnaire,
            dictionary: sampleDictionary,
            analysisTarget: { kind: "mean", field: "支付意愿" },
            dispatchSeed: 20261122,
            dispatchedAt: "2026-11-21T10:00:00.000Z",
        });
        const reorderedRecords = simulated.records.map((rec) => {
            const entries = Object.entries(rec).sort(([a], [b]) => a.length - b.length || a.localeCompare(b));
            return Object.fromEntries(entries) as typeof rec;
        });
        expect(verifyMethodFieldworkReplay({
            stored: { ...simulated, records: reorderedRecords },
            population: samplePopulation,
            indices,
            questionnaire,
            dictionary: sampleDictionary,
            analysisTarget: { kind: "mean", field: "支付意愿" },
        })).toBe(true);
    });

    test("QA-S1-04 full_invited_benchmark keeps standardError and halfWidth null when exact finite-population PPS SE is unavailable", () => {
        // Case 1: Unresolvable PPS probability frame (size=[1, 1, 1e-20], n=2 -> preparePPSSampling returns null)
        const unresolvedPop = [
            { id: "U1", grp: "A", y: 10, size: 1 },
            { id: "U2", grp: "A", y: 20, size: 1 },
            { id: "U3", grp: "B", y: 30, size: 1e-20 },
        ];
        const q: QuestionnaireData = {
            title: "PPS精确SE不可用基准",
            welcomeText: baseQuestionnaire.welcomeText,
            endingText: baseQuestionnaire.endingText,
            questions: [{ id: "q1", type: "numeric", content: "y", unit: "" }],
        };
        const diag1 = buildMethodFieldworkDiagnostics({
            method: "pps",
            population: unresolvedPop,
            samplingIndices: [0, 1],
            inclusionProbabilities: [0.9999999, 0.9999999],
            sizeField: "size",
            fieldworkResult: {
                method: "pps",
                dispatchSeed: 1,
                dispatchedAt: "2026-11-24T00:00:00.000Z",
                invitedCount: 2,
                records: [
                    { populationIndex: 0, disposition: "valid_complete", durationSec: 40, answeredQuestionCount: 1 },
                    { populationIndex: 1, disposition: "valid_complete", durationSec: 40, answeredQuestionCount: 1 },
                ],
            },
            questionnaire: q,
            frameFields: ["id", "grp"],
            identifierField: "id",
            analysisTarget: { kind: "mean", field: "y" },
            confidenceLevel: "95",
        });
        const bench1 = diag1.estimates.find((e) => e.key === "full_invited_benchmark")!;
        expect(bench1.estimate).toBe(15);
        expect(bench1.standardError).toBeNull();
        expect(bench1.halfWidth).toBeNull();
        // Respondent Taylor SE remains available on cleaned_design, proving full_invited_benchmark did NOT fall back to it.
        expect(diag1.estimates.find((e) => e.key === "cleaned_design")?.standardError).not.toBeNull();

        // Case 2: PPS frame prepares, but exact SE for target field is unrepresentable (standardErrors.__target__ === null)
        const unrepresentableFieldPop = [
            { id: "U1", grp: "A", y: 0, size: 1e-200 },
            { id: "U2", grp: "A", y: 1e-200, size: 1 },
            { id: "U3", grp: "B", y: 1e100, size: 1 },
        ];
        const diag2 = buildMethodFieldworkDiagnostics({
            method: "pps",
            population: unrepresentableFieldPop,
            samplingIndices: [1, 2],
            inclusionProbabilities: [0.5, 0.5],
            sizeField: "size",
            fieldworkResult: {
                method: "pps",
                dispatchSeed: 2,
                dispatchedAt: "2026-11-24T00:00:00.000Z",
                invitedCount: 2,
                records: [
                    { populationIndex: 1, disposition: "valid_complete", durationSec: 40, answeredQuestionCount: 1 },
                    { populationIndex: 2, disposition: "valid_complete", durationSec: 40, answeredQuestionCount: 1 },
                ],
            },
            questionnaire: q,
            frameFields: ["id", "grp"],
            identifierField: "id",
            analysisTarget: { kind: "mean", field: "y" },
            confidenceLevel: "95",
        });
        const bench2 = diag2.estimates.find((e) => e.key === "full_invited_benchmark")!;
        expect(bench2.estimate).not.toBeNull();
        expect(bench2.standardError).toBeNull();
        expect(bench2.halfWidth).toBeNull();
    });

    test("V-15 fieldwork stratum diagnostics and stratified/calibrated estimators read frame stratum rather than questionnaire-overwritten rows", () => {
        const population = [
            ...Array.from({ length: 10 }, (_, i) => ({ id: `A${i}`, grp: "A", y: i === 0 ? 1000 : 10 })),
            ...Array.from({ length: 10 }, (_, i) => ({ id: `B${i}`, grp: "B", y: 100 })),
        ];
        const questionnaire: QuestionnaireData = {
            title: "V-15 回归问卷",
            welcomeText: baseQuestionnaire.welcomeText,
            endingText: baseQuestionnaire.endingText,
            questions: [
                {
                    id: "q1",
                    type: "numeric",
                    content: "y",
                    variableBinding: { taskId: 1, source: "s", revision: 1, signature: "sig1", mappings: [{ field: "y", answers: [] }] },
                },
                {
                    id: "q2",
                    type: "single",
                    content: "grp",
                    options: ["A", "B"],
                    variableBinding: {
                        taskId: 1,
                        source: "s",
                        revision: 1,
                        signature: "sig2",
                        mappings: [{ field: "grp", answers: [{ answer: "A", value: "A" }, { answer: "B", value: "B" }] }],
                    },
                },
            ],
        };

        // Case 1: Stratified sampling where A0 (y=1000) skips bound stratum question "grp"
        const stratifiedIndices = [0, 1, 2, 3, 10, 11, 12, 13];
        const stratifiedRecords = stratifiedIndices.map((popIdx, idx) => ({
            populationIndex: popIdx,
            disposition: "valid_complete" as const,
            skippedFields: idx === 0 ? ["grp"] : [],
            rangeBlockedFields: [],
            durationSec: 120,
            answeredQuestionCount: 2,
        }));
        const stratDiag = buildMethodFieldworkDiagnostics({
            method: "stratified",
            samplingIndices: stratifiedIndices,
            stratifyBy: "grp",
            layers: [
                { name: "A", count: 10, sampleCount: 4 },
                { name: "B", count: 10, sampleCount: 4 },
            ],
            population,
            frameFields: ["id", "grp"],
            identifierField: "id",
            analysisTarget: { kind: "mean", field: "y" },
            questionnaire,
            fieldworkConfig: null,
            fieldworkResult: {
                method: "stratified",
                dispatchSeed: 1,
                dispatchedAt: "2026-12-03T00:00:00.000Z",
                invitedCount: stratifiedIndices.length,
                records: stratifiedRecords,
            },
            cleaningConfig: { removeSpeeders: true, removeStraightliners: true, requirePrimaryTargetValid: true },
            confidenceLevel: "95",
        });

        expect(stratDiag.cleanedValidCount).toBe(8);
        expect(stratDiag.strata.reduce((sum, s) => sum + s.validCount, 0)).toBe(stratDiag.cleanedValidCount);
        expect(stratDiag.strata.reduce((sum, s) => sum + s.validSharePct, 0)).toBeCloseTo(100, 12);
        expect(stratDiag.strata.find((s) => s.stratum === "A")?.validCount).toBe(4);
        expect(stratDiag.strata.find((s) => s.stratum === "B")?.validCount).toBe(4);
        // True stratified mean: 0.5 * ((1000 + 10 + 10 + 10) / 4) + 0.5 * 100 = 178.75
        for (const key of ["cleaned_design", "uncleaned_raw", "nonresponse_calibrated"] as const) {
            const est = stratDiag.estimates.find((e) => e.key === key)!;
            expect(est.sampleSize).toBe(8);
            expect(est.estimate).toBeCloseTo(178.75, 12);
        }

        // Case 2: Careless override corrupting bound stratum "grp" on an uncleaned speeder row must not move unit to wrong stratum
        const carelessRecords = stratifiedIndices.map((popIdx, idx) => ({
            populationIndex: popIdx,
            disposition: idx === 0 ? ("careless_speeder" as const) : ("valid_complete" as const),
            skippedFields: idx === 1 ? ["grp"] : [],
            carelessOverrides: idx === 0 ? { grp: "B", y: 200 } : undefined,
            durationSec: idx === 0 ? 10 : 120,
            answeredQuestionCount: 2,
        }));
        const carelessDiag = buildMethodFieldworkDiagnostics({
            method: "stratified",
            samplingIndices: stratifiedIndices,
            stratifyBy: "grp",
            layers: [
                { name: "A", count: 10, sampleCount: 4 },
                { name: "B", count: 10, sampleCount: 4 },
            ],
            population,
            frameFields: ["id", "grp"],
            identifierField: "id",
            analysisTarget: { kind: "mean", field: "y" },
            questionnaire,
            fieldworkConfig: null,
            fieldworkResult: {
                method: "stratified",
                dispatchSeed: 2,
                dispatchedAt: "2026-12-03T00:00:00.000Z",
                invitedCount: stratifiedIndices.length,
                records: carelessRecords,
            },
            cleaningConfig: { removeSpeeders: true, removeStraightliners: true, requirePrimaryTargetValid: true },
            confidenceLevel: "95",
        });
        // Uncleaned keeps A0 in frame stratum A with careless y=200: 0.5 * ((200+10+10+10)/4) + 0.5 * 100 = 78.75
        const uncleaned = carelessDiag.estimates.find((e) => e.key === "uncleaned_raw")!;
        expect(uncleaned.sampleSize).toBe(8);
        expect(uncleaned.estimate).toBeCloseTo(78.75, 12);
        // Cleaned removes speeder A0, keeps A1 (skipped grp) in A -> A has 3 valid (all y=10), B has 4 valid (y=100) -> 55
        expect(carelessDiag.cleanedValidCount).toBe(7);
        expect(carelessDiag.strata.reduce((sum, s) => sum + s.validCount, 0)).toBe(7);
        expect(carelessDiag.strata.reduce((sum, s) => sum + s.validSharePct, 0)).toBeCloseTo(100, 12);
        const cleaned = carelessDiag.estimates.find((e) => e.key === "cleaned_design")!;
        expect(cleaned.sampleSize).toBe(7);
        expect(cleaned.estimate).toBeCloseTo(55, 12);

        // Case 3: SRS with post-stratified calibration retains respondents who skipped bound stratum question
        const srsDiag = buildMethodFieldworkDiagnostics({
            method: "simple",
            samplingIndices: stratifiedIndices,
            population,
            frameFields: ["id", "grp"],
            identifierField: "id",
            analysisTarget: { kind: "mean", field: "y" },
            questionnaire,
            fieldworkConfig: { stratumField: "grp" },
            fieldworkResult: {
                method: "simple",
                dispatchSeed: 3,
                dispatchedAt: "2026-12-03T00:00:00.000Z",
                invitedCount: stratifiedIndices.length,
                records: stratifiedRecords,
            },
            cleaningConfig: { removeSpeeders: true, removeStraightliners: true, requirePrimaryTargetValid: true },
            confidenceLevel: "95",
        });
        expect(srsDiag.cleanedValidCount).toBe(8);
        expect(srsDiag.strata.reduce((sum, s) => sum + s.validCount, 0)).toBe(8);
        expect(srsDiag.strata.reduce((sum, s) => sum + s.validSharePct, 0)).toBeCloseTo(100, 12);
        const srsCal = srsDiag.estimates.find((e) => e.key === "nonresponse_calibrated")!;
        expect(srsCal.sampleSize).toBe(8);
        expect(srsCal.estimate).toBeCloseTo(178.75, 12);
    });

    test("V-08 O-STAT-04 CSV and XLSX declared missing codes produce identical zero range-blocking and 100% answer rate in fieldwork", async () => {
        const csvText = [
            "id,y,aux_num,cat_code",
            "U1,10,0,1",
            "U2,20,2,2",
            "U3,30,9,1",
            "U4,40,21,2",
            "U5,50,-1,99",
            "U6,60,-1,01",
        ].join("\n");
        const xlsxSheet = XLSX.utils.aoa_to_sheet([
            ["id", "y", "aux_num", "cat_code"],
            ["U1", 10, 0, 1],
            ["U2", 20, 2, 2],
            ["U3", 30, 9, 1],
            ["U4", 40, 21, 2],
            ["U5", 50, -1, 99],
            ["U6", 60, -1, "01"],
        ]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, xlsxSheet, "Data");
        const xlsxBuffer = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

        const csvDesign = await parseSpreadsheetFile(new TextEncoder().encode(csvText).buffer, "v08.csv", {
            numericFields: ["y", "aux_num"],
        });
        const xlsxDesign = await parseSpreadsheetFile(xlsxBuffer, "v08.xlsx", {
            numericFields: ["y", "aux_num"],
        });

        const csvDict: VariableDictionary = {
            source: "csv-src",
            revision: 1,
            variables: [
                { field: "id", label: "ID", unit: "", kind: "identifier", categories: [], missing: [null, ""] },
                { field: "y", label: "主指标", unit: "元", kind: "continuous", categories: [], missing: [null, ""] },
                { field: "aux_num", label: "辅助数值", unit: "次", kind: "continuous", categories: [], missing: ["-1", "", null] },
                { field: "cat_code", label: "分类编码", unit: "", kind: "nominal", categories: [{ value: "1", label: "一" }, { value: "2", label: "二" }, { value: "01", label: "零一" }], missing: ["99", "", null] },
            ],
        };
        const xlsxDict: VariableDictionary = {
            source: "xlsx-src",
            revision: 1,
            variables: [
                { field: "id", label: "ID", unit: "", kind: "identifier", categories: [], missing: [null] },
                { field: "y", label: "主指标", unit: "元", kind: "continuous", categories: [], missing: [null] },
                { field: "aux_num", label: "辅助数值", unit: "次", kind: "continuous", categories: [], missing: [-1, null] },
                { field: "cat_code", label: "分类编码", unit: "", kind: "nominal", categories: [{ value: 1, label: "一" }, { value: 2, label: "二" }, { value: "01", label: "零一" }], missing: [99, null] },
            ],
        };

        const csvMissingMap = buildDictionaryMissingKeyMap(csvDict);
        const xlsxMissingMap = buildDictionaryMissingKeyMap(xlsxDict);
        expect(isValueMissingForField(-1, "aux_num", csvMissingMap)).toBe(true);
        expect(isValueMissingForField(-1, "aux_num", xlsxMissingMap)).toBe(true);
        expect(isValueMissingForField("-1.0", "aux_num", xlsxMissingMap)).toBe(true);
        expect(isValueMissingForField(0, "aux_num", csvMissingMap)).toBe(false);
        expect(isValueMissingForField("99", "cat_code", xlsxMissingMap)).toBe(true);
        expect(isValueMissingForField(99, "cat_code", csvMissingMap)).toBe(true);
        // Leading-zero categorical "01" must NOT match missing code "1"
        const catLeadingZeroMap = buildDictionaryMissingKeyMap({
            source: "s",
            revision: 1,
            variables: [{ field: "c", label: "c", unit: "", kind: "nominal", categories: [{ value: "01", label: "01" }], missing: ["1"] }],
        });
        expect(isValueMissingForField("01", "c", catLeadingZeroMap)).toBe(false);

        const zeroNoiseConfig = {
            version: 1 as const,
            preset: "balanced" as const,
            baseUnitNonResponseRate: 0,
            baseSpeederRate: 0,
            baseStraightlinerRate: 0,
            baseItemSkipRate: 0,
            contactCostPerUnit: 1,
            incentiveCostPerComplete: 1,
        };
        const makeQ = (dict: VariableDictionary): QuestionnaireData => ({
            title: "V-08 缺失码一致性问卷",
            welcomeText: baseQuestionnaire.welcomeText,
            endingText: baseQuestionnaire.endingText,
            questions: [
                {
                    id: "q_y",
                    section: "main",
                    type: "numeric",
                    content: "主指标",
                    unit: "元",
                    numericMin: 0,
                    variableBinding: { taskId: 1, source: dict.source, revision: 1, signature: "s1", mappings: [{ field: "y", answers: [] }] },
                },
                {
                    id: "q_aux",
                    section: "main",
                    type: "numeric",
                    content: "辅助数值",
                    unit: "次",
                    numericMin: 0,
                    variableBinding: { taskId: 1, source: dict.source, revision: 1, signature: "s2", mappings: [{ field: "aux_num", answers: [] }] },
                },
            ],
        });

        const indices = [0, 1, 2, 3, 4, 5];
        for (const [label, rows, dict] of [
            ["csv", csvDesign.rows, csvDict],
            ["xlsx", xlsxDesign.rows, xlsxDict],
        ] as const) {
            const q = makeQ(dict);
            const fw = simulateMethodFieldwork({
                method: "simple",
                population: rows,
                indices,
                questionnaire: q,
                dictionary: dict,
                analysisTarget: { kind: "mean", field: "y" },
                fieldworkConfig: zeroNoiseConfig,
                dispatchSeed: 42,
                dispatchedAt: "2026-12-03T00:00:00.000Z",
            });
            const diag = buildMethodFieldworkDiagnostics({
                method: "simple",
                population: rows,
                samplingIndices: indices,
                fieldworkResult: fw,
                fieldworkConfig: zeroNoiseConfig,
                questionnaire: q,
                dictionary: dict,
                frameFields: ["id"],
                identifierField: "id",
                analysisTarget: { kind: "mean", field: "y" },
            });
            const auxDiag = diag.questionDiagnostics.find((d) => d.questionId === "q_aux")!;
            expect(auxDiag.rangeBlockedCount, label).toBe(0);
            expect(auxDiag.answerRatePct, label).toBe(100);
            expect(auxDiag.warnings, label).toEqual([]);
        }
    });

    test("cross-stratum post-stratification uses differential fieldwork stratumField when stratified by another variable and fails closed on invalid layers", () => {
        const crossPop: Array<Record<string, unknown>> = [];
        for (let i = 0; i < 60; i += 1) {
            const tier = i % 3 === 2 ? "黑金会员" : "普通会员";
            const city = i % 2 === 0 ? "一线" : "二线";
            const y = tier === "黑金会员" ? 40 : 10;
            crossPop.push({ id: `M${i + 1}`, tier, city, y });
        }
        const crossDict: VariableDictionary = {
            source: "cross-src",
            revision: 1,
            variables: [
                { field: "id", label: "ID", unit: "", kind: "identifier", categories: [], missing: [null] },
                { field: "tier", label: "会员等级", unit: "", kind: "ordinal", categories: [{ value: "普通会员", label: "普通会员" }, { value: "黑金会员", label: "黑金会员" }], missing: [null] },
                { field: "city", label: "城市线级", unit: "", kind: "nominal", categories: [{ value: "一线", label: "一线" }, { value: "二线", label: "二线" }], missing: [null] },
                { field: "y", label: "支付意愿", unit: "元", kind: "continuous", categories: [], missing: [null] },
            ],
        };
        const crossQ: QuestionnaireData = {
            title: "跨层校准测试问卷",
            welcomeText: baseQuestionnaire.welcomeText,
            endingText: baseQuestionnaire.endingText,
            questions: [
                {
                    id: "q_y",
                    section: "main",
                    type: "numeric",
                    content: "支付意愿",
                    unit: "元",
                    numericMin: 0,
                    variableBinding: { taskId: 1, source: "cross-src", revision: 1, signature: "s_y", mappings: [{ field: "y", answers: [] }] },
                },
            ],
        };
        const diffConfig = {
            version: 1 as const,
            preset: "stratum_differential" as const,
            baseUnitNonResponseRate: 0.25,
            stratumField: "tier",
            stratumNonResponseRates: { 普通会员: 0.65, 黑金会员: 0.05 },
            baseSpeederRate: 0,
            baseStraightlinerRate: 0,
            baseItemSkipRate: 0,
            contactCostPerUnit: 2,
            incentiveCostPerComplete: 10,
        };
        // Stratified sample by `city` (10 from 一线, 20 from 二线 -> unequal design weights 30/10=3 and 30/20=1.5)
        const indices: number[] = [];
        let c1 = 0;
        let c2 = 0;
        crossPop.forEach((row, idx) => {
            if (row.city === "一线" && c1 < 10) {
                indices.push(idx);
                c1 += 1;
            } else if (row.city === "二线" && c2 < 20) {
                indices.push(idx);
                c2 += 1;
            }
        });

        const fw = simulateMethodFieldwork({
            method: "stratified",
            population: crossPop,
            indices,
            questionnaire: crossQ,
            dictionary: crossDict,
            analysisTarget: { kind: "mean", field: "y" },
            fieldworkConfig: diffConfig,
            dispatchSeed: 20261207,
            dispatchedAt: "2026-12-07T00:00:00.000Z",
        });

        const diag = buildMethodFieldworkDiagnostics({
            method: "stratified",
            population: crossPop,
            samplingIndices: indices,
            stratifyBy: "city",
            layers: [
                { name: "一线", count: 30, sampleCount: 10 },
                { name: "二线", count: 30, sampleCount: 20 },
            ],
            fieldworkResult: fw,
            fieldworkConfig: diffConfig,
            questionnaire: crossQ,
            dictionary: crossDict,
            frameFields: ["id", "tier", "city"],
            identifierField: "id",
            analysisTarget: { kind: "mean", field: "y" },
        });

        expect(diag.stratumField).toBe("tier");
        expect(diag.strata.map((s) => s.stratum)).toEqual(["普通会员", "黑金会员"]);
        const cleaned = diag.estimates.find((e) => e.key === "cleaned_design")!;
        const calibrated = diag.estimates.find((e) => e.key === "nonresponse_calibrated")!;
        expect(calibrated.label).toContain("按tier事后分层");
        // True population mean is (40*10 + 20*40)/60 = 20; cross-stratum calibration recovers exact stratum mean 20!
        expect(cleaned.estimate).toBeGreaterThan(22);
        expect(calibrated.estimate).toBeCloseTo(20, 10);

        // Fail-closed when cross-stratum layers are missing or incomplete
        const brokenDiag = buildMethodFieldworkDiagnostics({
            method: "stratified",
            population: crossPop,
            samplingIndices: indices,
            stratifyBy: "city",
            layers: [{ name: "一线", count: 30, sampleCount: 10 }],
            fieldworkResult: fw,
            fieldworkConfig: diffConfig,
            questionnaire: crossQ,
            dictionary: crossDict,
            frameFields: ["id", "tier", "city"],
            identifierField: "id",
            analysisTarget: { kind: "mean", field: "y" },
        });
        expect(brokenDiag.estimates.find((e) => e.key === "nonresponse_calibrated")?.estimate).toBeNull();
    });
});
