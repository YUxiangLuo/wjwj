import { db } from "../../../db";
import { experiment } from "../../../db/schema";
import { validateObservedVersion } from "../../../lib/observed-version";
import {
    error,
    handleServerError,
    json,
    parseBody,
} from "../../../server/http";
import type { RouteDefinition } from "../../../server/route-types";
import { populationStatsService } from "../../experiment/population-stats-service";
import { readPopulationData } from "../../experiment/population-data";
import { getDictionarySourceConflict } from "../../experiment/submission-source";
import { parseStoredJson } from "../../experiment/serialization";
import { ExperimentStatus } from "@/domain/experiment/status";
import { submitStudentExperiment } from "../../experiment/submit-service";
import { resolveAnalysisTarget } from "../../../lib/analysis-target";
import { resolveSamplingPolicy } from "../../../lib/sampling-policy";
import { getStudentTaskAccessError } from "../../experiment/task-access";
import {
    findStudentTaskPopulationSize,
    findStudentTaskSamplingInfo,
    findStudentTaskSchedule,
    findStudentTaskSubmitInfo,
} from "../../experiment/task-info";
import { ensureTaskIsOpen, ensureTaskSubmissionWindow, hasTaskDeadlinePassed } from "../../experiment/task-timing";
import { buildStageCompletionUpdates, buildStageReopenUpdates } from "../../experiment/update-service";
import { finitePopulationS2ToSigma2 } from "../../experiment/sample-plan";
import { requireAuth } from "../auth";
import { AnalysisConflict, loadAnalysisReferences, parseAnalysisReferences } from "../../experiment/saved-analysis-service";
import { readVariableSource } from "../../../server/variable-source";
import { type StoredExperimentWave } from "../../../domain/fieldwork";
import {
    ensureActiveWave,
    getVerifiedWave1EmpiricalVariances,
    parseStoredWaves,
    syncExperimentWavesSnapshot,
} from "../../experiment/fieldwork-wave-service";
import {
    buildExperimentResponse,
    completedAtForStage,
    getStage,
    getTaskId,
    isEditableExperiment,
    loadOwnedExperiment,
    matchesObservedExperiment,
    prepareStoredSamplingResultsForFormalCompletion,
} from "./shared";

export const stageCompleteRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        const stage = getStage(req);
        if (!taskId || !stage) return error("无效的任务或阶段", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record) return error("实验记录不存在", "NOT_FOUND", 404);
        const body = await parseBody<Record<string, unknown> & { observedVersion?: unknown }>(req);
        const versionResult = validateObservedVersion(body.observedVersion, record.version);
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);
        const { observedVersion: _observedVersion, ...clientPayload } = body;

        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        const deadlinePassed = hasTaskDeadlinePassed(schedule?.deadline);
        if (deadlinePassed) return error("任务已截止，无法完成阶段", "TASK_DEADLINE");

        if (!isEditableExperiment(record)) {
            return error("实验已提交或批改，不能继续修改", "EXPERIMENT_LOCKED", 409);
        }
        if (record.currentStage !== stage) {
            return error("请按顺序完成当前阶段", "INVALID_STAGE_ORDER", 409);
        }
        if (stage > 1 && !completedAtForStage(record, stage - 1)) {
            return error("请先完成上一阶段", "INVALID_STAGE_ORDER", 409);
        }

        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);
        const stageTaskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        const fieldMapping = stageTaskInfo?.fieldMapping;
        const resolvedTarget = (stage === 2 || stage === 4) ? resolveAnalysisTarget(fieldMapping) : null;
        const stratifiedRequired = stage === 4 && resolveSamplingPolicy(stageTaskInfo?.samplingPolicy).methods.stratified === "required";
        const meanVarianceRequired = (stage === 2 || stage === 4) && resolvedTarget?.target.kind === "mean";

        let stratifiedStats: Record<string, Record<string, number>> | undefined;
        let expectedPopulationVariance: number | null = null;
        let verifiedWave1Variances: number[] | null = null;

        if (stratifiedRequired || meanVarianceRequired) {
            const stage4WaveSamplePlan = stage === 4
                ? ensureActiveWave({ ...record, activeWaveNumber: Math.max(2, record.activeWaveNumber || 2) }).activeWave.samplePlan
                : null;
            const rawPlanCandidate = (clientPayload.samplePlan ?? stage4WaveSamplePlan ?? parseStoredJson(record.samplePlan)) as Record<string, unknown> | null;
            const usesPriorEstimate = stage === 2 && rawPlanCandidate?.varianceSource === "prior_estimate";
            if (!usesPriorEstimate) {
                if (!stageTaskInfo?.excelFilePath) {
                    return error(stratifiedRequired ? "必做分层抽样缺少总体数据文件" : "均值规划需要读取总体数据文件", "NO_DATA_FILE");
                }
                try {
                    const stats = await populationStatsService.run({
                        populationPath: stageTaskInfo.excelFilePath, fieldMapping,
                    }, req.signal);
                    if (stratifiedRequired) stratifiedStats = stats.stats;
                    if (meanVarianceRequired && resolvedTarget) {
                        const stat = stats.populationNumericStats[resolvedTarget.target.field];
                        expectedPopulationVariance = stat ? finitePopulationS2ToSigma2(stat.variance, stat.count) : null;
                    }
                    if (stage === 4 && rawPlanCandidate?.varianceSource === "wave1_empirical") {
                        const popRows = await readPopulationData(stageTaskInfo.excelFilePath, fieldMapping);
                        verifiedWave1Variances = getVerifiedWave1EmpiricalVariances({
                            waves: parseStoredWaves(record.wavesData),
                            population: popRows,
                            fieldMapping,
                            fieldworkConfig: stageTaskInfo.fieldworkConfig,
                            dictionary: stageTaskInfo.variableDictionary,
                        });
                    }
                } catch (cause) { return handleServerError(cause); }
            }
        }

        let completionRecord = record;
        if (stage === 4) {
            const prepared = await prepareStoredSamplingResultsForFormalCompletion({
                record,
                taskInfo: stageTaskInfo ?? null,
                signal: req.signal,
            });
            if (!prepared.ok) return prepared.response;
            completionRecord = prepared.record;
        }

        const result = buildStageCompletionUpdates({
            experimentRecord: completionRecord,
            stage,
            payload: clientPayload,
            populationSize,
            deadlinePassed,
            fieldMapping,
            samplingPolicy: stageTaskInfo?.samplingPolicy,
            stratifiedStats,
            populationVariance: expectedPopulationVariance,
            verifiedWave1Variances,
            variableDictionary: stageTaskInfo?.variableDictionary,
        });
        if (!result.ok) return error(result.message, result.code, result.status);

        try {
            const references = stage === 5 ? parseAnalysisReferences(clientPayload.analysisReferences ?? []) : [];
            const boundInStage = (stage === 1 || stage === 4)
                && Boolean((result.updates.questionnaire as { questions?: { variableBinding?: unknown }[] } | undefined)?.questions?.some((question) => question.variableBinding));
            if (boundInStage || references.length) {
                if (!stageTaskInfo?.excelFilePath || !stageTaskInfo.variableDictionary
                    || stageTaskInfo.variableRevision !== stageTaskInfo.variableDictionary.revision
                    || (await readVariableSource(stageTaskInfo.excelFilePath, stageTaskInfo.fieldMapping)).source !== stageTaskInfo.variableDictionary.source) {
                    return error("变量字典来源已变化，请重新确认", "SOURCE_CONFLICT", 409);
                }
            } else if (stageTaskInfo?.variableDictionary) {
                const sourceConflict = await getDictionarySourceConflict(stageTaskInfo);
                if (sourceConflict) return error(sourceConflict.message, sourceConflict.code, 409);
            }
            if (stage === 5) {
                await loadAnalysisReferences(completionRecord, stageTaskInfo?.variableDictionary ?? null, references);
                result.updates.analysisReferences = references;
            }
        } catch (cause) {
            return cause instanceof AnalysisConflict ? error(cause.message, cause.code, cause.status) : handleServerError(cause);
        }

        const finalizedSampling = result.updates.samplingResults as Record<string, Record<string, unknown> | undefined> | undefined;
        if (
            stage === 4
            && resolveSamplingPolicy(stageTaskInfo?.samplingPolicy).methods.pps === "required"
            && finalizedSampling?.pps?.unavailable !== true
        ) {
            if (!stageTaskInfo?.excelFilePath) return error("必做 PPS 缺少总体数据文件", "NO_DATA_FILE");
            try {
                const stats = await populationStatsService.run({
                    populationPath: stageTaskInfo.excelFilePath,
                    fieldMapping,
                    ppsSampleSize: Number((result.updates.samplePlan as Record<string, unknown>).finalSampleSize),
                    ppsSizeFields: resolveSamplingPolicy(stageTaskInfo.samplingPolicy).ppsSizeFields,
                }, req.signal);
                if (stats.ppsPlanFeasible === false) {
                    return error("当前样本量下，所有辅助规模变量均无法可靠计算必做 PPS 的入样概率。请调整样本量后重试；选择总体规模进行普查可避免此概率精度问题。", "PPS_PLAN_INFEASIBLE");
                }
            } catch (cause) { return handleServerError(cause); }
        }

        const updated = await db.transaction(async (tx) => {
            const [row] = await tx
                .update(experiment)
                .set(result.updates)
                .where(matchesObservedExperiment(completionRecord, versionResult.value))
                .returning();
            if (!row) return null;
            if (Array.isArray(result.updates.wavesData)) {
                await syncExperimentWavesSnapshot(tx, row.id, result.updates.wavesData as StoredExperimentWave[]);
            }
            return row;
        });
        if (!updated) return error("实验记录已发生变化，请刷新后重试", "VERSION_CONFLICT", 409);
        const response = await buildExperimentResponse(updated, populationSize, taskId, auth.student.classId);
        if (!response.ok) return error(response.message, response.code, response.code === "SOURCE_CONFLICT" ? 409 : 500);
        return json(response.value);
    },
};

export const stageReopenRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        const stage = getStage(req);
        if (!taskId || !stage) return error("无效的任务或阶段", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record) return error("实验记录不存在", "NOT_FOUND", 404);
        const body = await parseBody<{ observedVersion?: unknown }>(req);
        const versionResult = validateObservedVersion(body.observedVersion, record.version);
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);
        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        const result = buildStageReopenUpdates({
            experimentRecord: record,
            stage,
            deadlinePassed: hasTaskDeadlinePassed(schedule?.deadline),
        });
        if (!result.ok) return error(result.message, result.code, result.status);
        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);
        const updated = await db.transaction(async (tx) => {
            const [row] = await tx
                .update(experiment)
                .set(result.updates)
                .where(matchesObservedExperiment(record, versionResult.value))
                .returning();
            if (!row) return null;
            if (Array.isArray(result.updates.wavesData)) {
                await syncExperimentWavesSnapshot(tx, row.id, result.updates.wavesData as StoredExperimentWave[]);
            }
            return row;
        });
        if (!updated) return error("实验记录已发生变化，请刷新后重试", "VERSION_CONFLICT", 409);
        const response = await buildExperimentResponse(updated, populationSize, taskId, auth.student.classId);
        if (!response.ok) return error(response.message, response.code, response.code === "SOURCE_CONFLICT" ? 409 : 500);
        return json(response.value);
    },
};


export const submitRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record) return error("实验记录不存在", "NOT_FOUND", 404);
        const body = await parseBody<{ observedVersion?: unknown }>(req);
        const submissionIsComplete = record.status === ExperimentStatus.SUBMITTED || record.status === ExperimentStatus.GRADED;
        const versionResult = validateObservedVersion(body.observedVersion, record.version, {
            allowOlder: submissionIsComplete,
        });
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);
        if (submissionIsComplete) return json({ success: true, experimentId: record.id });
        const taskInfo = await findStudentTaskSubmitInfo(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(taskInfo?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        const windowError = ensureTaskSubmissionWindow(taskInfo?.deadline);
        if (windowError) return error(windowError.message, windowError.code, windowError.status);
        const result = await submitStudentExperiment({
            experimentRecord: record,
            observedVersion: versionResult.value,
            taskInfo: {
                taskId,
                topicName: taskInfo?.topicName ?? null,
                populationSize: taskInfo?.populationSize ?? null,
                weightConfig: taskInfo?.weightConfig,
                fieldMapping: taskInfo?.fieldMapping,
                samplingPolicy: taskInfo?.samplingPolicy,
                fieldworkConfig: taskInfo?.fieldworkConfig,
                excelFilePath: taskInfo?.excelFilePath,
                variableDictionary: taskInfo?.variableDictionary,
                variableRevision: taskInfo?.variableRevision,
                className: taskInfo?.className,
                teacherName: taskInfo?.teacherName,
            },
            student: { studentId: auth.student.studentId, name: auth.student.name },
        });
        return result.ok ? json({ success: true, experimentId: result.experimentId }) : error(result.message, result.code, result.status);
    },
};
