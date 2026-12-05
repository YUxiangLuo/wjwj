import { error, handleServerError, json } from "../../../server/http";
import type { RouteDefinition } from "../../../server/route-types";
import { analysisService } from "../../experiment/analysis-service";
import { populationStatsService, populationRevisionKey } from "../../experiment/population-stats-service";
import { getDictionarySourceConflict, getSubmissionSourceConflict } from "../../experiment/submission-source";
import { resolveSamplingPolicy } from "../../../lib/sampling-policy";
import { getStudentTaskAccessError } from "../../experiment/task-access";
import {
    findStudentTaskPopulationSize,
    findStudentTaskSamplingInfo,
    findStudentTaskSchedule,
    findStudentTaskTopicInfo,
} from "../../experiment/task-info";
import { ensureTaskIsOpen, hasTaskDeadlinePassed } from "../../experiment/task-timing";
import { getOrCreateStudentExperiment } from "../../experiment/workflow";
import { requireAuth } from "../auth";
import { resolveTargetUnit } from "../../experiment/target-unit";
import { buildExperimentResponse, getTaskId, loadOwnedExperiment } from "./shared";

export const experimentRoutes: RouteDefinition = {
    async GET(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;

        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);

        let record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record && hasTaskDeadlinePassed(schedule?.deadline)) return error("任务已截止", "TASK_DEADLINE");
        if (!(await findStudentTaskTopicInfo(taskId, auth.student.classId))) {
            return error("任务不存在", "NOT_FOUND", 404);
        }
        record ??= await getOrCreateStudentExperiment(auth.student.id, taskId);
        if (!record) return error("任务不存在", "NOT_FOUND", 404);
        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);
        const response = await buildExperimentResponse(record, populationSize, taskId, auth.student.classId, { verifyDictionarySource: true });
        if (!response.ok) return error(response.message, response.code, response.code === "SOURCE_CONFLICT" ? 409 : 500);
        return json(response.value);
    },
};


export const statsRoutes: RouteDefinition = {
    async GET(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const taskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        const conflict = record
            ? await getSubmissionSourceConflict(record, taskInfo?.excelFilePath ?? null, taskInfo)
            : await getDictionarySourceConflict(taskInfo);
        if (conflict) return error(conflict.message, conflict.code, 409);
        if (!taskInfo?.excelFilePath) return error("未找到总体的Excel数据文件", "NO_DATA_FILE");
        try {
            return json(await populationStatsService.run({
                populationPath: taskInfo.excelFilePath,
                fieldMapping: taskInfo.fieldMapping,
                ppsSizeFields: resolveSamplingPolicy(taskInfo.samplingPolicy).ppsSizeFields,
            }, req.signal));
        } catch (cause) {
            return handleServerError(cause);
        }
    },
};


export const analysisMetricsRoutes: RouteDefinition = {
    async GET(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        const taskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        if (!record) return error("实验或总体数据不存在", "NOT_FOUND", 404);
        const conflict = await getSubmissionSourceConflict(record, taskInfo?.excelFilePath ?? null, taskInfo);
        if (conflict) return error(conflict.message, conflict.code, 409);
        if (!taskInfo?.excelFilePath) return error("实验或总体数据不存在", "NOT_FOUND", 404);
        try {
            const job = {
                populationPath: taskInfo.excelFilePath,
                fieldMapping: taskInfo.fieldMapping,
                samplingResults: record.samplingResults,
                samplePlan: record.samplePlan,
                topicName: taskInfo.topicName,
                targetUnit: resolveTargetUnit(taskInfo.fieldMapping, taskInfo.variableDictionary),
            };
            const key = new Bun.CryptoHasher("sha256").update(JSON.stringify([
                record.id, record.version, populationRevisionKey(job), job,
            ])).digest("hex");
            return json(await analysisService.run(job, { key, signal: req.signal }));
        } catch (cause) {
            return handleServerError(cause);
        }
    },
};

