import { expect, test } from "bun:test";
import { createTeaPricingDictionary, teaPricingQuestionnaire } from "@/db/seeds/tea-pricing-topic";
import { createHappinessDictionary, happinessQuestionnaire } from "@/db/seeds/happiness-topic";
import { autoBindQuestionnaireVariables } from "@/domain/fieldwork";
import { validateQuestionBindings } from "@/domain/variables/question-binding";
import type { VariableDictionary } from "@/domain/variables/types";
import { validateQuestionnaireForSubmit } from "../../experiment/submit-validation";
import { buildStageCompletionUpdates } from "../../experiment/update-service";
import { ExperimentStatus } from "@/domain/experiment/status";
import { buildRecommendedQuestionsFromMapping } from "@/teacher/components/TopicWizardDialog";
import { calculateQuestionnaireScoreSummary, getInvalidOptionQuestionIndexes } from "./questionnaire-scoring";
import { canAdvanceQuestionnaireStep, getPreviewCompletionState, smartBindQuestionnaireVariables } from "./QuestionnaireDesign";

const baseValidation = {
    title: true,
    welcomeText: true,
    endingText: true,
    questionCount: true,
    optionCount: true,
    previewCompleted: true,
};

test("questionnaire step 1 requires title and welcome text", () => {
    expect(canAdvanceQuestionnaireStep(1, { ...baseValidation, welcomeText: false })).toBe(false);
    expect(canAdvanceQuestionnaireStep(1, { ...baseValidation, title: false })).toBe(false);
    expect(canAdvanceQuestionnaireStep(1, baseValidation)).toBe(true);
});

test("questionnaire step 2 requires enough valid questions and primary target binding when present", () => {
    expect(canAdvanceQuestionnaireStep(2, { ...baseValidation, questionCount: false })).toBe(false);
    expect(canAdvanceQuestionnaireStep(2, { ...baseValidation, optionCount: false })).toBe(false);
    expect(canAdvanceQuestionnaireStep(2, { ...baseValidation, targetBindingPassed: false })).toBe(false);
    expect(canAdvanceQuestionnaireStep(2, { ...baseValidation, targetBindingPassed: true })).toBe(true);
    expect(canAdvanceQuestionnaireStep(2, baseValidation)).toBe(true);
});

test("questionnaire step 3 requires ending text", () => {
    expect(canAdvanceQuestionnaireStep(3, { ...baseValidation, endingText: false })).toBe(false);
    expect(canAdvanceQuestionnaireStep(3, baseValidation)).toBe(true);
});

test("questionnaire step 4 requires preview completion", () => {
    expect(canAdvanceQuestionnaireStep(4, { ...baseValidation, previewCompleted: false })).toBe(false);
    expect(canAdvanceQuestionnaireStep(4, baseValidation)).toBe(true);
});

test("questionnaire preview completion closes overlay and keeps content hash", () => {
    const state = getPreviewCompletionState("title|welcome|ending|questions");

    expect(state).toEqual({
        previewCompleted: true,
        previewContentHash: "title|welcome|ending|questions",
        previewOpen: false,
    });
});

test("smartBindQuestionnaireVariables binds recommended scale, numeric-unit, and missing-option questions cleanly", () => {
    const dictionary = createTeaPricingDictionary("tea-source", 1);
    const result = smartBindQuestionnaireVariables({
        questionnaire: structuredClone(teaPricingQuestionnaire),
        dictionary,
        taskId: 1,
        targetField: "最高支付意愿",
    });

    expect(result.newlyBoundCount).toBe(11);
    expect(() => validateQuestionBindings(result.questionnaire, dictionary, 1)).not.toThrow();

    const boundFields = result.questionnaire.questions.flatMap((q) =>
        (q.variableBinding?.mappings ?? []).map((m) => m.field),
    );
    expect(boundFields).toContain("最高支付意愿");
    expect(boundFields).toContain("健康低糖关注度");
    expect(boundFields).toContain("新品尝鲜意愿");
    expect(boundFields).toContain("价格敏感度");
    expect(boundFields).toContain("月均茶饮消费额");
    expect(boundFields).toContain("近一月领券核销次数");
    expect(boundFields).toContain("门店小程序体验评分");
    expect(boundFields).toContain("月均购茶频次档位");
    expect(boundFields).toContain("城市线级");
    expect(boundFields).toContain("消费场景偏好");

    const stage4Parity = autoBindQuestionnaireVariables({
        questionnaire: structuredClone(teaPricingQuestionnaire),
        dictionary,
        taskId: 1,
        targetField: "最高支付意愿",
    });
    expect(stage4Parity).toEqual(result);

    const yhDictionary = createHappinessDictionary("yh-source", 1);
    const yhBound = smartBindQuestionnaireVariables({
        questionnaire: structuredClone(happinessQuestionnaire),
        dictionary: yhDictionary,
        taskId: 1,
        targetField: "生活幸福感得分",
    });
    expect(yhBound.newlyBoundCount).toBe(11);
    expect(() => validateQuestionBindings(yhBound.questionnaire, yhDictionary, 1)).not.toThrow();
});

test("22-category proportion topic and 10+1 missing option complete Stage 1 end-to-end without deadlock", () => {
    const cats22 = Array.from({ length: 22 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`);
    const cats10 = Array.from({ length: 10 }, (_, i) => `D${String(i + 1).padStart(2, "0")}`);
    const dictionary: VariableDictionary = {
        source: "prop22-source",
        revision: 2,
        variables: [
            { field: "id", label: "编号", unit: "", kind: "identifier", categories: [], missing: [] },
            { field: "cat22", label: "主分类22", unit: "", kind: "nominal", categories: cats22.map((c) => ({ value: c, label: c })), missing: [null] },
            { field: "cat10", label: "十类辅助", unit: "", kind: "nominal", categories: cats10.map((c) => ({ value: c, label: c })), missing: [null] },
        ],
    };
    const fieldMapping = {
        identifier: "id",
        stratified: [],
        numeric: [],
        others: ["cat22", "cat10"],
        analysisTarget: { kind: "proportion" as const, field: "cat22", value: "C01" },
    };

    const generated = buildRecommendedQuestionsFromMapping({
        fieldMapping,
        excelInfo: null,
        variableDictionary: dictionary,
        existingQuestions: [],
        idPrefix: "q_gen",
    });
    const qCat22 = generated.generated.find((q) => q.content.includes("主分类22"));
    expect(qCat22?.type).toBe("single");
    expect(qCat22?.options).toEqual(cats22);

    const rawQuestionnaire = {
        title: "22类比例研究问卷",
        welcomeText: "<p>感谢参与本次22类比例商业调查问卷，预计用时两分钟，数据仅用于统计教学分析。</p>",
        endingText: "<p>问卷已全部填写完毕，衷心感谢您的认真作答与宝贵支持！</p>",
        questions: [
            qCat22!,
            { id: "q_cat10_missing", type: "single" as const, section: "main" as const, content: "请选择十类辅助（含缺失选项）", options: [...cats10, "暂不适用"] },
            { id: "q3", type: "boolean" as const, section: "screening" as const, content: "您是否为目标受访者？" },
            { id: "q4", type: "scale" as const, section: "main" as const, content: "总体满意度评分", scaleMin: 1, scaleMax: 5 },
            { id: "q5", type: "numeric" as const, section: "background" as const, content: "您的年龄（周岁）", unit: "岁", decimalPlaces: 0, numericMin: 18 },
        ],
    };

    const bound = smartBindQuestionnaireVariables({
        questionnaire: rawQuestionnaire,
        dictionary,
        taskId: 77,
        targetField: "cat22",
    });
    expect(bound.newlyBoundCount).toBe(2);
    expect(getInvalidOptionQuestionIndexes(bound.questionnaire.questions)).toEqual([]);
    expect(calculateQuestionnaireScoreSummary({
        ...bound.questionnaire,
    }).structureScore).toBe(100);
    expect(validateQuestionnaireForSubmit(bound.questionnaire)).toBeNull();
    expect(() => validateQuestionBindings(bound.questionnaire, dictionary, 77)).not.toThrow();

    const completion = buildStageCompletionUpdates({
        experimentRecord: {
            id: 10,
            taskId: 77,
            studentId: 3,
            status: ExperimentStatus.IN_PROGRESS,
            currentStage: 1,
            version: 1,
            samplingGeneration: 0,
            activeWaveNumber: 1,
            questionnaire: null,
            samplePlan: null,
            samplingResults: null,
            adjustmentPlan: null,
            wavesData: [],
            analysisReferences: [],
            submissionSnapshot: null,
            reportContent: null,
            stage1CompletedAt: null,
            stage2CompletedAt: null,
            stage3CompletedAt: null,
            stage4CompletedAt: null,
            stage5CompletedAt: null,
            submittedAt: null,
            gradedAt: null,
            scoreQuestionnaire: null,
            scoreProcess: null,
            scoreReport: null,
            totalScore: null,
            teacherComment: null,
            gradedByTeacherId: null,
            rejectReason: null,
            createdAt: new Date(),
            updatedAt: new Date(),
        },
        stage: 1,
        payload: { questionnaire: bound.questionnaire },
        populationSize: 500,
        deadlinePassed: false,
        fieldMapping,
        variableDictionary: dictionary,
    });
    expect(completion.ok).toBe(true);
});
