import { expect, mock, test } from "bun:test";
import { createMockDb } from "../../test-utils/mock-db";
import type { StoredExperimentWave } from "../../domain/fieldwork";

const sampleWave: StoredExperimentWave = {
    waveNumber: 2,
    kind: "main",
    label: "第 2 轮 · 调优正式投放",
    questionnaire: {
        title: "茶饮定价调研",
        welcomeText: "欢迎参与本次匿名问卷调查，预计耗时两分钟。",
        endingText: "感谢您的认真填答，祝您生活愉快！",
        questions: [],
    },
    samplePlan: { confidenceLevel: "95", marginOfError: 3, designEffect: 1, nonResponseRate: 0.2, recommendedSize: 40, finalSampleSize: 40 },
    samplingResults: null,
    fieldwork: null,
    cleaningConfig: { removeSpeeders: true, removeStraightliners: true, requirePrimaryTargetValid: true },
    completedAt: null,
};

test("syncExperimentWaveRow executes a single atomic INSERT ... ON CONFLICT DO UPDATE without prior SELECT", async () => {
    const { db, operations } = createMockDb();
    mock.module("../../db", () => ({ db }));
    const { syncExperimentWaveRow } = await import(`./fieldwork-wave-service.ts?upsert=${crypto.randomUUID()}`);

    await syncExperimentWaveRow(db as never, 42, sampleWave, { cleanedValidCount: 31 });

    expect(operations.map((op) => op.kind)).toEqual(["insert"]);
    expect(operations[0]?.onConflictDoUpdate).toBeTruthy();
    expect((operations[0]?.values as Record<string, unknown>)?.experimentId).toBe(42);
    expect((operations[0]?.values as Record<string, unknown>)?.waveNumber).toBe(2);
});

test("persistExperimentWaveMutation aborts experiment_wave UPSERT when optimistic version check updates 0 rows", async () => {
    const { db, operations } = createMockDb({ update: [[]] });
    mock.module("../../db", () => ({ db }));
    const { persistExperimentWaveMutation } = await import(`./fieldwork-wave-service.ts?conflict=${crypto.randomUUID()}`);

    const result = await persistExperimentWaveMutation({
        record: {
            id: 42,
            studentId: 7,
            taskId: 3,
            version: 5,
            status: "in_progress",
            currentStage: 4,
            samplingGeneration: 2,
        } as never,
        observedVersion: 5,
        bumpVersion: true,
        updates: { activeWaveNumber: 2, wavesData: [sampleWave] },
        syncWave: sampleWave,
    });

    expect(result).toBeNull();
    expect(operations.some((op) => op.kind === "insert")).toBe(false);
});
