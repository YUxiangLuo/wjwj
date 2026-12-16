import { expect, test } from "bun:test";
import * as XLSX from "xlsx";
import { createTeaPricingPopulation, createYouthHappinessPopulation } from "./dogfood-fixtures";
import {
    createHappinessDictionary,
    happinessFieldMapping,
    happinessQuestionnaire,
    happinessVariables,
} from "./happiness-topic";
import { buildHappinessWorkbook } from "./happiness-materials";
import {
    buildTeaPricingWorkbook,
    createTeaPricingDictionary,
    teaPricingFieldMapping,
    teaPricingQuestionnaire,
    teaPricingVariables,
} from "./tea-pricing-topic";
import { validateDictionary, interpretNumeric } from "../../domain/variables/dictionary";
import { parseSpreadsheetFile } from "../../lib/spreadsheet";
import { validateRecommendQuestionsPayload } from "../../lib/validate-question";
import { validateMappedPopulationData } from "../../teacher/topic/validation";

test("the seeded youth-happiness flagship workbook and mapping satisfy the real publication contract", async () => {
    const parsed = await parseSpreadsheetFile(buildHappinessWorkbook(createYouthHappinessPopulation()), "youth-happiness.xlsx", {
        numericFields: happinessFieldMapping.numeric,
    });
    expect(validateMappedPopulationData(parsed, happinessFieldMapping)).toBeNull();
    expect(parsed.rows.filter(row => row.青年商业配套满意度 === null || row.青年商业配套满意度 === "")).toHaveLength(22);
});

test("the youth-happiness workbook keeps a parseable population first and supplies a codebook and brief", async () => {
    const bytes = buildHappinessWorkbook(createYouthHappinessPopulation());
    const workbook = XLSX.read(bytes, { type: "buffer" });
    expect(workbook.SheetNames).toEqual(["总体数据", "变量说明", "调查说明"]);
    const parsed = await parseSpreadsheetFile(bytes, "youth-happiness.xlsx", { preserveRawValues: true });
    expect(parsed.rowCount).toBe(240);
    expect(parsed.columns).toEqual(happinessVariables.map(variable => variable.field));
    const dictionary = validateDictionary(createHappinessDictionary("test-source"), parsed.rows, "test-source");
    expect(dictionary.variables).toHaveLength(14);
    const leisureHours = dictionary.variables.find(variable => variable.field === "每周线下减压活动时长")!;
    expect(interpretNumeric(0, leisureHours)).toBe(0);
    const amenityScore = dictionary.variables.find(variable => variable.field === "青年商业配套满意度")!;
    expect(amenityScore.kind).toBe("ordinal");
    expect(amenityScore.missing).toEqual([null]);
    expect(parsed.rows.filter(row => row.青年商业配套满意度 === null)).toHaveLength(22);
    expect(XLSX.utils.sheet_to_json(workbook.Sheets["变量说明"]!)).toHaveLength(14);
});

test("youth-happiness recommendations cover screening, a directly measured 0-10 happiness target, joy spending, and an explicit nonuser option", () => {
    const result = validateRecommendQuestionsPayload(happinessQuestionnaire.questions);
    expect(result).toBeNull();
    expect(happinessQuestionnaire.questions).toHaveLength(14);
    expect(happinessQuestionnaire.questions.filter(question => question.section === "screening")).toHaveLength(2);
    expect(happinessQuestionnaire.questions.find(question => question.id === "hq2")).toMatchObject({
        type: "numeric",
        numericMin: 0,
        numericMax: 10,
        unit: "分",
        decimalPlaces: 1,
    });
    expect(happinessQuestionnaire.questions.find(question => question.id === "hq15")).toMatchObject({
        type: "numeric",
        unit: "元/月",
        decimalPlaces: 1,
    });
    expect(happinessQuestionnaire.questions.find(question => question.id === "hq14")?.options).toContain("近3个月未体验过");
});

test("the retained tea-pricing workbook and mapping also remain publishable and self-consistent", async () => {
    const bytes = buildTeaPricingWorkbook(createTeaPricingPopulation());
    const parsed = await parseSpreadsheetFile(bytes, "tea-pricing.xlsx", {
        numericFields: teaPricingFieldMapping.numeric,
        preserveRawValues: true,
    });
    expect(validateMappedPopulationData(parsed, teaPricingFieldMapping)).toBeNull();
    expect(parsed.columns).toEqual(teaPricingVariables.map(variable => variable.field));
    const dictionary = validateDictionary(createTeaPricingDictionary("tea-source"), parsed.rows, "tea-source");
    expect(dictionary.variables).toHaveLength(14);
    expect(validateRecommendQuestionsPayload(teaPricingQuestionnaire.questions)).toBeNull();
});
