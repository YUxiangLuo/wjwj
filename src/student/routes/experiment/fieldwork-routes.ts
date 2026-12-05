import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { experiment } from "../../../db/schema";
import { validateObservedVersion } from "../../../lib/observed-version";
import { error, json, parseBody } from "../../../server/http";
import type { RouteDefinition } from "../../../server/route-types";
import { readPopulationData } from "../../experiment/population-data";
import { getDictionarySourceConflict } from "../../experiment/submission-source";
import { previewSamplingMethodResult } from "../../experiment/sampling-results-preview";
import { executeSamplingAction, parseSamplingSeed } from "../../experiment/sampling-service";
import { compactSamplingMethodResult } from "../../experiment/sampling-storage";
import { parseStoredJson } from "../../experiment/serialization";
import { ExperimentStatus } from "@/domain/experiment/status";
import { getTargetSampleSizeFromSamplePlan, validateSamplingResultsForSubmit } from "../../experiment/submit-validation";
import {
    filterPpsEligibleFields,
    isCompletedSamplingResult,
    resolveSamplingPolicy,
    SAMPLING_METHODS,
} from "../../../lib/sampling-policy";
import { getStudentTaskAccessError } from "../../experiment/task-access";
import {
    findStudentTaskPopulationSize,
    findStudentTaskSamplingInfo,
    findStudentTaskSchedule,
} from "../../experiment/task-info";
import { ensureTaskIsOpen, hasTaskDeadlinePassed } from "../../experiment/task-timing";
import { requireAuth } from "../auth";
import { resolveCleaningConfig, type StoredExperimentWave } from "../../../domain/fieldwork";
import {
    ensureActiveWave,
    parseStoredWaves,
    simulateWaveDispatchForCompletedMethods,
    syncExperimentWaveRow,
} from "../../experiment/fieldwork-wave-service";
import {
    buildExperimentResponse,
    buildSamplingAttemptWrite,
    getTaskId,
    isServerGeneratedResult,
    loadOwnedExperiment,
    matchesObservedExperiment,
    persistWaveSamplingMethodResult,
    prepareStoredSamplingResultsForFormalCompletion,
} from "./shared";

export const fieldworkDispatchRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record || (record.currentStage !== 2 && record.currentStage !== 4) || record.status === ExperimentStatus.SUBMITTED || record.status === ExperimentStatus.GRADED) {
            return error("当前阶段不能执行问卷发放", "INVALID_STAGE_ORDER", 409);
        }
        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        if (hasTaskDeadlinePassed(schedule?.deadline)) return error("任务已截止，无法发放问卷", "TASK_DEADLINE");

        const body = await parseBody<{ observedVersion?: unknown; seed?: unknown }>(req);
        const versionResult = validateObservedVersion(body.observedVersion, record.version);
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);
        const parsedSeed = parseSamplingSeed(body.seed);
        if (parsedSeed.errorMessage) return error(parsedSeed.errorMessage, "VALIDATION_ERROR", 400);

        const taskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        const sourceConflict = await getDictionarySourceConflict(taskInfo);
        if (sourceConflict) return error(sourceConflict.message, sourceConflict.code, 409);
        if (!taskInfo?.excelFilePath) return error("未找到总体的Excel数据文件", "NO_DATA_FILE");
        const population = await readPopulationData(taskInfo.excelFilePath, taskInfo.fieldMapping);
        if (!population.length) return error("总体数据为空或读取失败", "READ_FAILED", 500);
        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);

        let dispatchRecord = record;
        if (dispatchRecord.currentStage === 4) {
            const prepared = await prepareStoredSamplingResultsForFormalCompletion({
                record: dispatchRecord,
                taskInfo,
                signal: req.signal,
            });
            if (!prepared.ok) return prepared.response;
            dispatchRecord = prepared.record;
        }

        const activeWaveNum = dispatchRecord.currentStage === 2 ? 1 : Math.max(2, dispatchRecord.activeWaveNumber || 2);
        const storedWaves = parseStoredWaves(dispatchRecord.wavesData);
        const { waves, activeWave } = ensureActiveWave({ ...dispatchRecord, activeWaveNumber: activeWaveNum });
        const effectivePlan = storedWaves.length > 0
            ? activeWave.samplePlan
            : (activeWave.samplePlan ?? parseStoredJson(dispatchRecord.samplePlan));
        const targetSampleSize = getTargetSampleSizeFromSamplePlan(effectivePlan);
        if (targetSampleSize === null) {
            return error("请先保存当前波次的样本量规划后再执行问卷发放", "VALIDATION_ERROR", 400);
        }

        if (dispatchRecord.currentStage === 4) {
            const samplingErr = validateSamplingResultsForSubmit(
                activeWave.samplingResults,
                targetSampleSize,
                populationSize ?? population.length,
                taskInfo.samplingPolicy,
            );
            if (samplingErr) return error(samplingErr, "SAMPLING_RESULTS_REQUIRED", 409);
        } else {
            const policy = resolveSamplingPolicy(taskInfo.samplingPolicy);
            const completedMethods = SAMPLING_METHODS.filter((m) =>
                isCompletedSamplingResult((activeWave.samplingResults as Record<string, unknown> | null)?.[m]),
            );
            if (completedMethods.length === 0) {
                return error("请先执行至少一种抽样方法获取受访者名单后再发放问卷", "SAMPLING_RESULTS_REQUIRED", 409);
            }
            for (const method of completedMethods) {
                if (policy.methods[method] === "disabled") {
                    return error("当前波次包含实验模板已禁用的抽样方法", "SAMPLING_METHOD_DISABLED", 409);
                }
                const section = (activeWave.samplingResults as Record<string, Record<string, unknown> | undefined>)[method];
                if (!isServerGeneratedResult(section)) {
                    return error("请使用系统生成的有效抽样名单", "SAMPLING_RESULTS_REQUIRED", 409);
                }
            }
        }

        const simResult = simulateWaveDispatchForCompletedMethods({
            wave: activeWave,
            population,
            fieldMapping: taskInfo.fieldMapping,
            fieldworkConfig: taskInfo.fieldworkConfig,
            dictionary: taskInfo.variableDictionary,
            seed: parsedSeed.seed,
        });
        if (!simResult.ok) return error(simResult.message, "VALIDATION_ERROR", 400);

        const nextWave: StoredExperimentWave = {
            ...activeWave,
            fieldwork: simResult.fieldwork,
        };
        const nextWaves = waves.map((w) => (w.waveNumber === activeWaveNum ? nextWave : w));

        const updated = await db.transaction(async (tx) => {
            const [row] = await tx
                .update(experiment)
                .set({
                    version: dispatchRecord.version + 1,
                    activeWaveNumber: activeWaveNum,
                    wavesData: nextWaves,
                    samplingGeneration: sql`${experiment.samplingGeneration} + 1`,
                    updatedAt: new Date(),
                })
                .where(matchesObservedExperiment(dispatchRecord, versionResult.value))
                .returning();
            if (!row) return null;
            await syncExperimentWaveRow(tx, dispatchRecord.id, nextWave);
            return row;
        });
        if (!updated) return error("实验记录已发生变化，请刷新后重试", "VERSION_CONFLICT", 409);
        const response = await buildExperimentResponse(updated, populationSize, taskId, auth.student.classId);
        if (!response.ok) return error(response.message, response.code, response.code === "SOURCE_CONFLICT" ? 409 : 500);
        return json(response.value);
    },
};

export const fieldworkCleaningRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record || ![2, 3, 4].includes(record.currentStage) || record.status === ExperimentStatus.SUBMITTED || record.status === ExperimentStatus.GRADED) {
            return error("当前阶段不能调整答卷质检清洗规则", "INVALID_STAGE_ORDER", 409);
        }
        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        if (hasTaskDeadlinePassed(schedule?.deadline)) return error("任务已截止，无法调整质检规则", "TASK_DEADLINE");

        const body = await parseBody<{ observedVersion?: unknown; waveNumber?: unknown; cleaningConfig?: unknown }>(req);
        const versionResult = validateObservedVersion(body.observedVersion, record.version);
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);

        if (
            body.waveNumber !== undefined
            && (typeof body.waveNumber !== "number" || !Number.isSafeInteger(body.waveNumber) || body.waveNumber < 1 || body.waveNumber > 4)
        ) {
            return error("实验波次编号无效", "VALIDATION_ERROR", 400);
        }
        if (!body.cleaningConfig || typeof body.cleaningConfig !== "object" || Array.isArray(body.cleaningConfig)) {
            return error("质检清洗规则格式无效", "VALIDATION_ERROR", 400);
        }
        const allowedCleaningKeys = new Set(["removeSpeeders", "removeStraightliners", "requirePrimaryTargetValid"]);
        for (const [key, val] of Object.entries(body.cleaningConfig as Record<string, unknown>)) {
            if (!allowedCleaningKeys.has(key) || (val !== undefined && typeof val !== "boolean")) {
                return error("质检清洗规则参数无效", "VALIDATION_ERROR", 400);
            }
        }

        const expectedWaveNum = (record.currentStage === 2 || record.currentStage === 3)
            ? 1
            : Math.max(2, record.activeWaveNumber || 2);
        const targetWaveNum = body.waveNumber !== undefined ? body.waveNumber : expectedWaveNum;
        if (targetWaveNum !== expectedWaveNum) {
            return error("当前阶段仅允许调整当前活动波次的质检清洗规则", "INVALID_STAGE_ORDER", 409);
        }
        const waves = parseStoredWaves(record.wavesData);
        const existing = waves.find((w) => w.waveNumber === targetWaveNum);
        if (!existing) return error("指定的实验波次不存在", "NOT_FOUND", 404);

        const nextWave: StoredExperimentWave = {
            ...existing,
            cleaningConfig: resolveCleaningConfig(body.cleaningConfig),
        };
        const nextWaves = waves.map((w) => (w.waveNumber === targetWaveNum ? nextWave : w));
        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);

        const updated = await db.transaction(async (tx) => {
            const [row] = await tx
                .update(experiment)
                .set({
                    version: record.version + 1,
                    wavesData: nextWaves,
                    samplingGeneration: sql`${experiment.samplingGeneration} + 1`,
                    updatedAt: new Date(),
                })
                .where(matchesObservedExperiment(record, versionResult.value))
                .returning();
            if (!row) return null;
            await syncExperimentWaveRow(tx, record.id, nextWave);
            return row;
        });
        if (!updated) return error("实验记录已发生变化，请刷新后重试", "VERSION_CONFLICT", 409);
        const response = await buildExperimentResponse(updated, populationSize, taskId, auth.student.classId);
        if (!response.ok) return error(response.message, response.code, response.code === "SOURCE_CONFLICT" ? 409 : 500);
        return json(response.value);
    },
};


export const samplingActionRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const body = await parseBody<{ method?: "simple" | "systematic" | "pps" | "stratified"; params?: unknown; observedVersion?: unknown }>(req);
        if (!body.method || !["simple", "systematic", "pps", "stratified"].includes(body.method)) {
            return error("无效的抽样方法", "VALIDATION_ERROR", 400);
        }
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (
            !record
            || (record.currentStage !== 2 && record.currentStage !== 4)
            || record.status === ExperimentStatus.SUBMITTED
            || record.status === ExperimentStatus.GRADED
        ) {
            return error("当前阶段不能执行抽样", "INVALID_STAGE_ORDER", 409);
        }
        const versionCheck = validateObservedVersion(body.observedVersion, record.version);
        if (!versionCheck.ok) return error(versionCheck.message, versionCheck.code, versionCheck.status);
        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        if (!schedule) return error("任务不存在", "NOT_FOUND", 404);
        const openError = ensureTaskIsOpen(schedule.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        if (hasTaskDeadlinePassed(schedule.deadline)) return error("任务已截止，无法执行抽样", "TASK_DEADLINE");
        const taskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        const sourceConflict = await getDictionarySourceConflict(taskInfo);
        if (sourceConflict) return error(sourceConflict.message, sourceConflict.code, 409);
        if (!taskInfo?.excelFilePath) return error("未找到总体的Excel数据文件", "NO_DATA_FILE");
        const samplingPolicy = resolveSamplingPolicy(taskInfo.samplingPolicy);
        if (samplingPolicy.methods[body.method] === "disabled") {
            return error("该抽样方法未在本实验模板中启用", "SAMPLING_METHOD_DISABLED", 409);
        }
        if (body.method === "pps" && samplingPolicy.ppsSizeFields) {
            const requestedField = (body.params as { sizeField?: unknown } | null)?.sizeField;
            if (typeof requestedField !== "string"
                || !filterPpsEligibleFields(samplingPolicy, [requestedField]).length) {
                return error("请选择实验模板指定的 PPS 规模变量", "VALIDATION_ERROR", 400);
            }
        }
        const population = await readPopulationData(taskInfo.excelFilePath, taskInfo.fieldMapping);
        if (!population.length) return error("总体数据为空或读取失败", "READ_FAILED", 500);

        const activeWaveNum = record.currentStage === 2 ? 1 : Math.max(2, record.activeWaveNumber || 2);
        const storedWaves = parseStoredWaves(record.wavesData);
        const { activeWave } = ensureActiveWave({ ...record, activeWaveNumber: activeWaveNum });
        const effectivePlan = storedWaves.length > 0
            ? activeWave.samplePlan
            : (activeWave.samplePlan ?? parseStoredJson(record.samplePlan));
        const targetSampleSize = getTargetSampleSizeFromSamplePlan(effectivePlan);
        if (targetSampleSize === null) {
            return error("请先保存当前波次的样本量规划后再执行抽样", "VALIDATION_ERROR", 400);
        }
        if (
            record.currentStage === 4
            && effectivePlan
            && typeof effectivePlan === "object"
            && (effectivePlan as Record<string, unknown>).varianceSource === "prior_estimate"
        ) {
            return error(
                "正式投放阶段不能沿用经验先验方差，请改用首轮实测样本方差或当前总体方差重新计算样本量",
                "VALIDATION_ERROR",
                400,
            );
        }

        const result = await executeSamplingAction({
            method: body.method,
            rawParams: body.params,
            targetSampleSize,
            population,
            fieldMapping: taskInfo.fieldMapping,
        });
        if (!result.ok) return error(result.errorMessage, "VALIDATION_ERROR", 400);

        const authoritativeResult = compactSamplingMethodResult({
            ...result.result,
            serverGenerated: true,
        });
        const persisted = await persistWaveSamplingMethodResult(
            record,
            body.method,
            authoritativeResult,
            buildSamplingAttemptWrite(authoritativeResult),
        );
        if (!persisted) return error("实验记录已发生变化，请刷新后重试", "VERSION_CONFLICT", 409);

        return json({ success: true, result: previewSamplingMethodResult(result.result) });
    },
};

