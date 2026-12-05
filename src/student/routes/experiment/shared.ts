import { and, eq, sql } from "drizzle-orm";
import { db } from "../../../db";
import { experiment, samplingAttempt } from "../../../db/schema";
import {
    error,
    getPositiveRouteId,
    getRouteParam,
    handleServerError,
    parsePositiveInteger,
} from "../../../server/http";
import { populationStatsService } from "../../experiment/population-stats-service";
import { readPopulationData } from "../../experiment/population-data";
import { getDictionarySourceConflict, getSubmissionSourceConflict } from "../../experiment/submission-source";
import { normalizeSamplePlanData } from "../../experiment/sample-plan-display";
import { previewSamplingResults } from "../../experiment/sampling-results-preview";
import { trimSamplingAttempts } from "../../experiment/sampling-attempt-retention";
import { PPS_UNAVAILABLE_REASON } from "../../experiment/sampling-messages";
import { type SamplingMethod } from "../../experiment/sampling-service";
import {
    hydrateSamplingResults,
    inspectSamplingResultsStorage,
    INVALID_SAMPLING_STORAGE_CODE,
    INVALID_SAMPLING_STORAGE_MESSAGE,
} from "../../experiment/sampling-storage";
import { parseStoredJson } from "../../experiment/serialization";
import { ExperimentStatus } from "@/domain/experiment/status";
import { resolveAnalysisTarget, resolveStudyContract } from "../../../lib/analysis-target";
import {
    evaluateSamplingPolicy,
    isCompletedSamplingResult,
    resolveSamplingPolicy,
    type SamplingMethod as PolicySamplingMethod,
    applyPpsAvailability,
} from "../../../lib/sampling-policy";
import { findStudentTaskSamplingInfo } from "../../experiment/task-info";
import { listSavedAnalyses } from "../../experiment/saved-analysis-service";
import { parseAdjustmentPlan, resolveFieldworkConfig, type StoredExperimentWave } from "../../../domain/fieldwork";
import {
    ensureActiveWave,
    hydrateWaveViews,
    parseStoredWaves,
    syncExperimentWaveRow,
} from "../../experiment/fieldwork-wave-service";

export function getTaskId(req: Request) {
    return getPositiveRouteId(req);
}

export function getStage(req: Request) {
    const stage = parsePositiveInteger(getRouteParam(req, "stage"));
    return stage !== null && stage >= 1 && stage <= 5 ? stage : null;
}

export function iso(value: Date | null | undefined) {
    return value?.toISOString() ?? null;
}

export function isEditableExperiment(record: { status: string }) {
    return record.status === ExperimentStatus.IN_PROGRESS || record.status === ExperimentStatus.REJECTED;
}

export function completedAtForStage(record: typeof experiment.$inferSelect, stage: number) {
    if (stage === 1) return record.stage1CompletedAt;
    if (stage === 2) return record.stage2CompletedAt;
    if (stage === 3) return record.stage3CompletedAt;
    if (stage === 4) return record.stage4CompletedAt;
    if (stage === 5) return record.stage5CompletedAt;
    return null;
}

export async function resolveExperimentSamplingAndPopulation(
    record: typeof experiment.$inferSelect,
    taskId: number,
    classId: number,
    options?: { verifyDictionarySource?: boolean },
) {
    const stored = parseStoredJson(record.samplingResults);
    const storedWaves = parseStoredWaves(record.wavesData);
    const inspection = inspectSamplingResultsStorage(stored);
    if (!inspection.ok) {
        return {
            ok: false as const,
            code: INVALID_SAMPLING_STORAGE_CODE,
            message: INVALID_SAMPLING_STORAGE_MESSAGE,
        };
    }

    const taskInfo = await findStudentTaskSamplingInfo(taskId, classId);
    const needsPopulation = inspection.needsPopulation || storedWaves.length > 0;
    if (!needsPopulation) {
        if (options?.verifyDictionarySource && isEditableExperiment(record) && taskInfo?.variableDictionary) {
            const conflict = await getDictionarySourceConflict(taskInfo);
            if (conflict) return conflict;
        }
        return { ok: true as const, value: stored, population: [] as Array<Record<string, unknown>>, taskInfo };
    }

    const conflict = await getSubmissionSourceConflict(record, taskInfo?.excelFilePath ?? null, taskInfo);
    if (conflict) return conflict;
    if (!taskInfo?.excelFilePath) {
        if (!inspection.needsPopulation) {
            return { ok: true as const, value: stored, population: [] as Array<Record<string, unknown>>, taskInfo };
        }
        return { ok: false as const, code: "READ_FAILED", message: "总体数据为空或读取失败" };
    }
    const population = await readPopulationData(taskInfo.excelFilePath, taskInfo.fieldMapping);
    if (!population.length) return { ok: false as const, code: "READ_FAILED", message: "总体数据为空或读取失败" };
    const hydrated = hydrateSamplingResults(stored, population);
    if (!hydrated.ok) {
        return {
            ok: false as const,
            code: INVALID_SAMPLING_STORAGE_CODE,
            message: INVALID_SAMPLING_STORAGE_MESSAGE,
        };
    }
    return { ok: true as const, value: hydrated.value, population, taskInfo };
}

export async function buildExperimentResponse(
    record: typeof experiment.$inferSelect,
    populationSize: number | null,
    taskId: number,
    classId: number,
    options?: { verifyDictionarySource?: boolean },
) {
    const resolved = await resolveExperimentSamplingAndPopulation(record, taskId, classId, options);
    if (!resolved.ok) return resolved;
    const { taskInfo, population } = resolved;
    const storedWaves = parseStoredWaves(record.wavesData);
    const waveViews = storedWaves.length > 0
        ? hydrateWaveViews({
            waves: storedWaves,
            population,
            populationSize,
            fieldMapping: taskInfo?.fieldMapping,
            fieldworkConfig: taskInfo?.fieldworkConfig,
            dictionary: taskInfo?.variableDictionary,
        })
        : [];
    const analyses = record.analysisReferences?.length ? await listSavedAnalyses(record.studentId, classId, taskId) : null;
    return {
        ok: true as const,
        value: {
            id: record.id,
            taskId: record.taskId,
            version: record.version,
            currentStage: record.currentStage,
            activeWaveNumber: record.activeWaveNumber ?? 1,
            status: record.status,
            rejectReason: record.status === ExperimentStatus.REJECTED ? record.rejectReason : null,
            questionnaire: parseStoredJson(record.questionnaire),
            samplePlan: normalizeSamplePlanData(parseStoredJson(record.samplePlan), populationSize),
            samplingResults: previewSamplingResults(resolved.value),
            adjustmentPlan: parseAdjustmentPlan(parseStoredJson(record.adjustmentPlan)),
            waves: waveViews,
            reportContent: record.reportContent,
            samplingGeneration: record.samplingGeneration,
            analysisReferences: record.analysisReferences ?? [],
            analysisAppendices: (record.analysisReferences ?? []).flatMap(id => analyses?.records.filter(row => row.id === id) ?? []),
            stage1CompletedAt: iso(record.stage1CompletedAt),
            stage2CompletedAt: iso(record.stage2CompletedAt),
            stage3CompletedAt: iso(record.stage3CompletedAt),
            stage4CompletedAt: iso(record.stage4CompletedAt),
            stage5CompletedAt: iso(record.stage5CompletedAt),
            populationSize: populationSize ?? 10_000,
            analysisTarget: resolveAnalysisTarget(taskInfo?.fieldMapping),
            studyContract: resolveStudyContract(taskInfo?.fieldMapping, { topicName: taskInfo?.topicName }),
            samplingPolicy: resolveSamplingPolicy(taskInfo?.samplingPolicy),
            fieldworkConfig: resolveFieldworkConfig(taskInfo?.fieldworkConfig),
        },
    };
}

export async function loadOwnedExperiment(studentId: number, taskId: number) {
    const [record] = await db
        .select()
        .from(experiment)
        .where(and(eq(experiment.studentId, studentId), eq(experiment.taskId, taskId)));
    return record ?? null;
}

export function matchesObservedExperiment(record: typeof experiment.$inferSelect, observedVersion: number) {
    return and(
        eq(experiment.id, record.id),
        eq(experiment.version, observedVersion),
        eq(experiment.status, record.status),
        eq(experiment.currentStage, record.currentStage),
        eq(experiment.samplingGeneration, record.samplingGeneration),
    );
}

export type StoredSamplingResults = Record<string, Record<string, unknown> | undefined>;

export function isServerGeneratedResult(value: Record<string, unknown> | undefined) {
    return value?.serverGenerated === true;
}

export interface SamplingAttemptWrite {
    seed: number;
    sampleCount: number;
    details: Record<string, unknown>;
}

export async function persistWaveSamplingMethodResult(
    record: typeof experiment.$inferSelect,
    method: SamplingMethod,
    result: Record<string, unknown>,
    attempt?: SamplingAttemptWrite,
    options?: { requireMatchingGeneration?: boolean },
) {
    if (!isEditableExperiment(record) || (record.currentStage !== 2 && record.currentStage !== 4)) {
        return null;
    }
    return db.transaction(async (tx) => {
        const [locked] = await tx
            .select()
            .from(experiment)
            .where(eq(experiment.id, record.id))
            .for("update");
        if (
            !locked
            || !isEditableExperiment(locked)
            || (locked.currentStage !== 2 && locked.currentStage !== 4)
            || locked.version !== record.version
            || locked.status !== record.status
            || locked.currentStage !== record.currentStage
            || locked.activeWaveNumber !== record.activeWaveNumber
            || (options?.requireMatchingGeneration && locked.samplingGeneration !== record.samplingGeneration)
        ) {
            return null;
        }

        const activeWaveNum = locked.currentStage === 2 ? 1 : Math.max(2, locked.activeWaveNumber || 2);
        const { waves, activeWave } = ensureActiveWave({ ...locked, activeWaveNumber: activeWaveNum });
        const nextWaveSampling = {
            ...(activeWave.samplingResults ?? {}),
            [method]: result,
        };
        // Re-sampling a method invalidates that method's previous fieldwork in this wave
        const nextMethodsFieldwork = { ...(activeWave.fieldwork?.methods ?? {}) };
        delete nextMethodsFieldwork[method];
        const nextWave: StoredExperimentWave = {
            ...activeWave,
            samplingResults: nextWaveSampling,
            fieldwork: Object.keys(nextMethodsFieldwork).length > 0 ? { methods: nextMethodsFieldwork } : null,
        };
        const nextWaves = waves.map((w) => (w.waveNumber === activeWaveNum ? nextWave : w));

        const [persisted] = await tx
            .update(experiment)
            .set({
                activeWaveNumber: activeWaveNum,
                samplingResults: nextWaveSampling,
                wavesData: nextWaves,
                samplingGeneration: sql`${experiment.samplingGeneration} + 1`,
                updatedAt: new Date(),
            })
            .where(matchesObservedExperiment(locked, locked.version))
            .returning();
        if (!persisted) return null;

        await syncExperimentWaveRow(tx, locked.id, nextWave);

        if (attempt) {
            await tx.insert(samplingAttempt).values({
                experimentId: locked.id,
                waveNumber: activeWaveNum,
                method,
                seed: attempt.seed,
                sampleCount: attempt.sampleCount,
                details: attempt.details,
            });
            await trimSamplingAttempts(tx, locked.id);
        }
        return persisted;
    });
}

export function buildSamplingAttemptWrite(result: Record<string, unknown>): SamplingAttemptWrite {
    const {
        data: _data,
        indices: _indices,
        inclusionProbabilities: _inclusionProbabilities,
        serverGenerated: _serverGenerated,
        seed: _seed,
        sampleCount: _sampleCount,
        ...details
    } = result;
    return {
        seed: Number(result.seed),
        sampleCount: Number(result.sampleCount ?? 0),
        details,
    };
}

export async function prepareStoredSamplingResultsForFormalCompletion(params: {
    record: typeof experiment.$inferSelect;
    taskInfo: Awaited<ReturnType<typeof findStudentTaskSamplingInfo>>;
    signal?: AbortSignal;
}) {
    let authoritativeRecord = params.record;
    const activeWaveNum = Math.max(2, authoritativeRecord.activeWaveNumber || 2);
    const initialStoredWaves = parseStoredWaves(authoritativeRecord.wavesData);
    let { activeWave } = ensureActiveWave({ ...authoritativeRecord, activeWaveNumber: activeWaveNum });
    let stored = (
        initialStoredWaves.length > 0
            ? (activeWave.samplingResults ?? {})
            : (activeWave.samplingResults ?? parseStoredJson<StoredSamplingResults>(authoritativeRecord.samplingResults) ?? {})
    ) as StoredSamplingResults;
    const policy = resolveSamplingPolicy(params.taskInfo?.samplingPolicy);

    if (policy.methods.pps !== "disabled" && !isServerGeneratedResult(stored.pps)) {
        if (!params.taskInfo?.excelFilePath) {
            return { ok: false as const, response: error("未找到总体的Excel数据文件", "NO_DATA_FILE", 500) };
        }
        let ppsEligibleFields: string[];
        try {
            const stats = await populationStatsService.run({
                populationPath: params.taskInfo.excelFilePath,
                fieldMapping: params.taskInfo.fieldMapping,
                ppsSizeFields: policy.ppsSizeFields,
            }, params.signal);
            ppsEligibleFields = stats.ppsEligibleFields;
        } catch (cause) {
            return { ok: false as const, response: handleServerError(cause) };
        }
        const resolvedTarget = resolveAnalysisTarget(params.taskInfo.fieldMapping);
        const targetField = resolvedTarget?.inferred ? undefined : resolvedTarget?.target.field;
        const eligibleFields = ppsEligibleFields.filter((field) => field !== targetField);
        if (eligibleFields.length === 0) {
            const unavailableResult = {
                unavailable: true,
                unavailableReason: PPS_UNAVAILABLE_REASON,
                serverGenerated: true,
            };
            const persisted = await persistWaveSamplingMethodResult(
                authoritativeRecord,
                "pps",
                unavailableResult,
                undefined,
                { requireMatchingGeneration: true },
            );
            if (!persisted) {
                return {
                    ok: false as const,
                    response: error("实验记录已发生变化，请刷新后重试", "VERSION_CONFLICT", 409),
                };
            }
            authoritativeRecord = persisted;
            ({ activeWave } = ensureActiveWave({ ...authoritativeRecord, activeWaveNumber: activeWaveNum }));
            stored = (activeWave.samplingResults ?? {}) as StoredSamplingResults;
        }
    }

    const effectivePolicy = applyPpsAvailability(policy, stored);
    const enabledMethods = (Object.keys(effectivePolicy.methods) as PolicySamplingMethod[])
        .filter((method) => effectivePolicy.methods[method] !== "disabled");
    const untrustedCompleted = enabledMethods.some((method) => (
        isCompletedSamplingResult(stored[method]) && !isServerGeneratedResult(stored[method])
    ));
    const completedMethods = enabledMethods.filter((method) => (
        isCompletedSamplingResult(stored[method]) && isServerGeneratedResult(stored[method])
    ));
    const progress = evaluateSamplingPolicy(effectivePolicy, completedMethods);
    if (untrustedCompleted || !progress.canComplete) {
        return {
            ok: false as const,
            response: error("请先在当前正式轮次完成实验模板要求的必做及对比抽样方法", "SAMPLING_RESULTS_REQUIRED", 409),
        };
    }

    return { ok: true as const, record: authoritativeRecord };
}

