import { expect, mock, test } from "bun:test";
import { WorkerServiceError } from "../../server/worker-service";
import { createMockDb } from "../../test-utils/mock-db";

test("C-05 createSavedAnalysis maps REPLAY_MISMATCH and INVALID_SAMPLE worker errors to 409 AnalysisConflict", async () => {
    let nextWorkerError = new WorkerServiceError("REPLAY_MISMATCH", "抽样结果无法由可信设计重演", 500);
    const now = new Date();
    const dictionary = {
        source: "src-hash",
        revision: 1,
        variables: [
            { field: "id", label: "ID", unit: "", kind: "identifier" as const, categories: [], missing: [] },
            { field: "y", label: "目标", unit: "元", kind: "continuous" as const, categories: [], missing: [] },
        ],
    };
    const contextRow = {
        record: {
            id: 11,
            studentId: 2,
            taskId: 5,
            version: 3,
            samplingGeneration: 1,
            status: "in_progress",
            currentStage: 5,
            stage5CompletedAt: null,
            activeWaveNumber: 1,
            wavesData: null,
            samplingResults: {
                simple: { completed: true, serverGenerated: true, sampleCount: 2, seed: 999, indices: [0, 1] },
            },
        },
        template: {
            id: 7,
            status: 1,
            excelFilePath: "/storage/pop.csv",
            fieldMapping: { identifier: "id", numeric: ["y"], analysisTarget: { kind: "mean", field: "y" } },
            fieldworkConfig: null,
            variableDictionary: dictionary,
            variableRevision: 1,
        },
        openTime: new Date(now.getTime() - 60_000),
        deadline: new Date(now.getTime() + 3_600_000),
    };

    const { db } = createMockDb({
        select: [
            [contextRow], // ownedAnalysisContext
            [],           // existing(db)
            [contextRow], // second call: ownedAnalysisContext
            [],           // second call: existing(db)
            [contextRow], // third call: ownedAnalysisContext
            [],           // third call: existing(db)
            [contextRow], // fourth call: ownedAnalysisContext
            [],           // fourth call: existing(db)
        ],
    });
    mock.module("../../db", () => ({ db }));
    mock.module("./univariate-service", () => ({
        univariateService: {
            run: async () => {
                throw nextWorkerError;
            },
        },
    }));

    const { AnalysisConflict, createSavedAnalysis } = await import(
        `./saved-analysis-service.ts?c05=${crypto.randomUUID()}`
    ) as typeof import("./saved-analysis-service");

    const makeBody = (requestId: string) => ({
        requestId,
        observedVersion: 3,
        config: {
            question: "目标变量的总体均值估计是多少？",
            method: "simple",
            field: "y",
            weighted: false,
        },
    });

    const replayErr = await createSavedAnalysis(2, 1, 5, makeBody("req-replay-0001")).catch((e: unknown) => e);
    expect(replayErr).toBeInstanceOf(AnalysisConflict);
    expect(replayErr).toMatchObject({
        code: "REPLAY_MISMATCH",
        status: 409,
        message: "抽样结果无法由可信设计重演",
    });

    nextWorkerError = new WorkerServiceError("INVALID_SAMPLE", "样本索引或样本量无效", 500);
    const invalidSampleErr = await createSavedAnalysis(2, 1, 5, makeBody("req-sample-0002")).catch((e: unknown) => e);
    expect(invalidSampleErr).toBeInstanceOf(AnalysisConflict);
    expect(invalidSampleErr).toMatchObject({
        code: "INVALID_SAMPLE",
        status: 409,
        message: "样本索引或样本量无效",
    });

    nextWorkerError = new WorkerServiceError(
        "RESPONDENT_ITEM_MISSING",
        "有效回收答卷中该变量存在未绑定题目、受访者漏答或量程拦截缺失，不能直接套用完整抽样框设计权重；请切换为未加权描述或改用完整入样名单对照",
        500,
    );
    const respondentMissingErr = await createSavedAnalysis(2, 1, 5, makeBody("req-resp-missing-0003")).catch((e: unknown) => e);
    expect(respondentMissingErr).toBeInstanceOf(AnalysisConflict);
    expect(respondentMissingErr).toMatchObject({
        code: "RESPONDENT_ITEM_MISSING",
        status: 409,
    });

    // Unexpected infrastructure worker errors (e.g. UNIVARIATE_TIMEOUT 503) remain unmasked
    nextWorkerError = new WorkerServiceError("UNIVARIATE_TIMEOUT", "分析计算等待或计算超时，请稍后重试", 503);
    const timeoutErr = await createSavedAnalysis(2, 1, 5, makeBody("req-timeout-0004")).catch((e: unknown) => e);
    expect(timeoutErr).not.toBeInstanceOf(AnalysisConflict);
    expect(timeoutErr).toMatchObject({ code: "UNIVARIATE_TIMEOUT", status: 503 });
});

test("UX-02 createSavedAnalysis allows Stage 5 editable experiments after stage5CompletedAt is set (preview -> return), while blocking submitted/graded/stages 1..4", async () => {
    const now = new Date();
    const { canonicalJson } = await import("../../server/variable-source");
    const dictionary = {
        source: "src-hash",
        revision: 1,
        variables: [
            { field: "id", label: "ID", unit: "", kind: "identifier" as const, categories: [], missing: [] },
            { field: "y", label: "目标", unit: "元", kind: "continuous" as const, categories: [], missing: [] },
        ],
    };
    const makeContext = (recordOverrides: Record<string, unknown>) => ({
        record: {
            id: 12,
            studentId: 2,
            taskId: 5,
            version: 4,
            samplingGeneration: 1,
            status: "in_progress",
            currentStage: 5,
            stage5CompletedAt: new Date(now.getTime() - 30_000),
            activeWaveNumber: 1,
            wavesData: null,
            samplingResults: {
                simple: { completed: true, serverGenerated: true, sampleCount: 2, seed: 999, indices: [0, 1] },
            },
            ...recordOverrides,
        },
        template: {
            id: 7,
            status: 1,
            excelFilePath: "/storage/pop.csv",
            fieldMapping: { identifier: "id", numeric: ["y"], analysisTarget: { kind: "mean", field: "y" } },
            fieldworkConfig: null,
            variableDictionary: dictionary,
            variableRevision: 1,
        },
        openTime: new Date(now.getTime() - 60_000),
        deadline: new Date(now.getTime() + 3_600_000),
    });

    const inProgressAfterPreview = makeContext({ status: "in_progress", currentStage: 5, stage5CompletedAt: now });
    const rejectedAfterPreview = makeContext({ status: "rejected", currentStage: 5, stage5CompletedAt: now });
    const submittedStage5 = makeContext({ status: "submitted", currentStage: 5, stage5CompletedAt: now });
    const gradedStage5 = makeContext({ status: "graded", currentStage: 5, stage5CompletedAt: now });
    const stage4Editable = makeContext({ status: "in_progress", currentStage: 4, stage5CompletedAt: null });

    const savedRow = (id: number, requestId: string) => ({
        id,
        experimentId: 12,
        waveNumber: 1,
        requestId,
        requestFingerprint: "fp",
        samplingGeneration: 1,
        source: "src-hash",
        dictionaryRevision: 1,
        config: { question: "返回修改后继续执行单变量分析是否可用？", method: "simple", field: "y", weighted: false },
        variable: dictionary.variables[1],
        result: { kind: "numeric", sampleCount: 2, validCount: 2, missingCount: 0, weighted: false, mean: 10, sampleStandardDeviation: 1, min: 9, max: 11, q1: 9.5, median: 10, q3: 10.5 },
        evidence: { source: "src-hash" },
        algorithmVersion: "univariate-design-v1",
        createdAt: now,
    });

    const { db } = createMockDb({
        select: [
            // 1. in_progress + stage5CompletedAt !== null (allowed)
            [inProgressAfterPreview], [], [inProgressAfterPreview], [], [],
            // 2. rejected + stage5CompletedAt !== null (allowed)
            [rejectedAfterPreview], [], [rejectedAfterPreview], [], [],
            // 3. submitted + stage5 (blocked)
            [submittedStage5], [],
            // 4. graded + stage5 (blocked)
            [gradedStage5], [],
            // 5. in_progress + stage4 (blocked)
            [stage4Editable], [],
        ],
        insert: [
            [savedRow(101, "req-ux02-0001")],
            [savedRow(102, "req-ux02-0002")],
        ],
    });
    mock.module("../../db", () => ({ db }));
    mock.module("../../server/variable-source", () => ({
        canonicalJson,
        readVariableSource: async () => ({ source: "src-hash" }),
    }));
    mock.module("./univariate-service", () => ({
        univariateService: {
            run: async () => ({
                result: savedRow(101, "req-ux02-0001").result,
                evidence: { source: "src-hash" },
                algorithmVersion: "univariate-design-v1",
            }),
        },
    }));

    const { AnalysisConflict, createSavedAnalysis } = await import(
        `./saved-analysis-service.ts?ux02=${crypto.randomUUID()}`
    ) as typeof import("./saved-analysis-service");

    const makeBody = (requestId: string) => ({
        requestId,
        observedVersion: 4,
        config: {
            question: "返回修改后继续执行单变量分析是否可用？",
            method: "simple",
            field: "y",
            weighted: false,
        },
    });

    const savedInProgress = await createSavedAnalysis(2, 1, 5, makeBody("req-ux02-0001"));
    expect(savedInProgress.id).toBe(101);
    expect(savedInProgress.stale).toBe(false);

    const savedRejected = await createSavedAnalysis(2, 1, 5, makeBody("req-ux02-0002"));
    expect(savedRejected.id).toBe(102);

    for (const [label, requestId] of [
        ["submitted", "req-ux02-0003"],
        ["graded", "req-ux02-0004"],
        ["stage 4", "req-ux02-0005"],
    ] as const) {
        const err = await createSavedAnalysis(2, 1, 5, makeBody(requestId)).catch((e: unknown) => e);
        expect(err, label).toBeInstanceOf(AnalysisConflict);
        expect(err, label).toMatchObject({ code: "EXPERIMENT_LOCKED", status: 409 });
    }
});
