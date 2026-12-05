import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { experiment } from "../../../db/schema";
import { validateObservedVersion } from "../../../lib/observed-version";
import { error, json, parseBody } from "../../../server/http";
import type { RouteDefinition } from "../../../server/route-types";
import { populationStatsService } from "../../experiment/population-stats-service";
import { readPopulationData } from "../../experiment/population-data";
import { ExperimentStatus } from "@/domain/experiment/status";
import {
    getTargetSampleSizeFromSamplePlan,
    validateMeanPlanVariance,
    validateQuestionnaireForSubmit,
    validateSamplePlanForSubmit,
    validateSamplingResultsForSubmit,
} from "../../experiment/submit-validation";
import { resolveAnalysisTarget } from "../../../lib/analysis-target";
import { isCompletedSamplingResult, resolveSamplingPolicy, SAMPLING_METHODS } from "../../../lib/sampling-policy";
import { getStudentTaskAccessError } from "../../experiment/task-access";
import {
    findStudentTaskPopulationSize,
    findStudentTaskSamplingInfo,
    findStudentTaskSchedule,
} from "../../experiment/task-info";
import { ensureTaskIsOpen, hasTaskDeadlinePassed } from "../../experiment/task-timing";
import { attachCalculatedSampleSize, finitePopulationS2ToSigma2 } from "../../experiment/sample-plan";
import { requireAuth } from "../auth";
import { canonicalizeRichTextHtmlForStorage } from "../../../server/rich-text";
import { validateQuestionBindings } from "../../../domain/variables/question-binding";
import type { QuestionnaireData } from "../../../lib/questionnaire-types";
import {
    DEFAULT_CLEANING_CONFIG,
    evaluateQuestionnaireBurden,
    type StoredExperimentWave,
} from "../../../domain/fieldwork";
import {
    ensureActiveWave,
    getVerifiedWave1EmpiricalVariances,
    parseStoredWaves,
    syncExperimentWaveRow,
    syncExperimentWavesSnapshot,
} from "../../experiment/fieldwork-wave-service";
import {
    buildExperimentResponse,
    getTaskId,
    loadOwnedExperiment,
    matchesObservedExperiment,
} from "./shared";

export const wavePlanRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record || (record.currentStage !== 2 && record.currentStage !== 4) || record.status === ExperimentStatus.SUBMITTED || record.status === ExperimentStatus.GRADED) {
            return error("当前阶段不能更新样本量规划", "INVALID_STAGE_ORDER", 409);
        }
        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        if (hasTaskDeadlinePassed(schedule?.deadline)) return error("任务已截止，无法保存样本量规划", "TASK_DEADLINE");

        const body = await parseBody<{ observedVersion?: unknown; samplePlan?: unknown }>(req);
        const versionResult = validateObservedVersion(body.observedVersion, record.version);
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);
        if (!body.samplePlan || typeof body.samplePlan !== "object" || Array.isArray(body.samplePlan)) {
            return error("样本量规划格式无效", "VALIDATION_ERROR", 400);
        }

        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);
        const taskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        const resolvedTarget = resolveAnalysisTarget(taskInfo?.fieldMapping);
        const samplePlan = attachCalculatedSampleSize(body.samplePlan as Record<string, unknown>, populationSize);
        const planError = validateSamplePlanForSubmit(samplePlan, populationSize, resolvedTarget?.target.kind);
        if (planError) return error(planError, "VALIDATION_ERROR", 400);

        if (resolvedTarget?.target.kind === "mean") {
            const usesPrior = record.currentStage === 2 && samplePlan.varianceSource === "prior_estimate";
            if (!usesPrior && taskInfo?.excelFilePath) {
                const stats = await populationStatsService.run({
                    populationPath: taskInfo.excelFilePath,
                    fieldMapping: taskInfo.fieldMapping,
                }, req.signal);
                const stat = stats.populationNumericStats[resolvedTarget.target.field];
                const actualVar = stat ? finitePopulationS2ToSigma2(stat.variance, stat.count) : null;
                let verifiedW1Variances: number[] | null = null;
                if (record.currentStage === 4 && samplePlan.varianceSource === "wave1_empirical") {
                    const popRows = await readPopulationData(taskInfo.excelFilePath, taskInfo.fieldMapping);
                    verifiedW1Variances = getVerifiedWave1EmpiricalVariances({
                        waves: parseStoredWaves(record.wavesData),
                        population: popRows,
                        fieldMapping: taskInfo.fieldMapping,
                        fieldworkConfig: taskInfo.fieldworkConfig,
                        dictionary: taskInfo.variableDictionary,
                    });
                }
                const varError = validateMeanPlanVariance(samplePlan, "mean", actualVar, {
                    allowPriorEstimate: record.currentStage === 2,
                    verifiedEmpiricalVariances: verifiedW1Variances,
                });
                if (varError) return error(varError, "VALIDATION_ERROR", 400);
            }
        }

        if (record.currentStage === 4 && resolveSamplingPolicy(taskInfo?.samplingPolicy).methods.pps === "required" && taskInfo?.excelFilePath) {
            const stats = await populationStatsService.run({
                populationPath: taskInfo.excelFilePath,
                fieldMapping: taskInfo.fieldMapping,
                ppsSampleSize: Number(samplePlan.finalSampleSize),
                ppsSizeFields: resolveSamplingPolicy(taskInfo.samplingPolicy).ppsSizeFields,
            }, req.signal);
            if (stats.ppsPlanFeasible === false) {
                return error("当前样本量下，所有辅助规模变量均无法可靠计算必做 PPS 入样概率，请调整样本量", "PPS_PLAN_INFEASIBLE", 400);
            }
        }

        const activeWaveNum = record.currentStage === 2 ? 1 : Math.max(2, record.activeWaveNumber || 2);
        const { waves, activeWave } = ensureActiveWave({ ...record, activeWaveNumber: activeWaveNum });
        const prevTargetSize = getTargetSampleSizeFromSamplePlan(activeWave.samplePlan);
        const nextTargetSize = getTargetSampleSizeFromSamplePlan(samplePlan);
        const sizeChanged = prevTargetSize !== null && prevTargetSize !== nextTargetSize;
        const nextWave: StoredExperimentWave = {
            ...activeWave,
            samplePlan,
            ...(sizeChanged ? { samplingResults: null, fieldwork: null } : {}),
        };
        const nextWaves = waves.map((w) => (w.waveNumber === activeWaveNum ? nextWave : w));

        const updated = await db.transaction(async (tx) => {
            const [row] = await tx
                .update(experiment)
                .set({
                    version: record.version + 1,
                    activeWaveNumber: activeWaveNum,
                    samplePlan,
                    ...(sizeChanged ? { samplingResults: null, samplingGeneration: sql`${experiment.samplingGeneration} + 1` } : {}),
                    wavesData: nextWaves,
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

export const waveQuestionnaireRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record || record.currentStage !== 4 || record.status === ExperimentStatus.SUBMITTED || record.status === ExperimentStatus.GRADED) {
            return error("仅可在第四阶段（调优正式投放）修订二轮问卷", "INVALID_STAGE_ORDER", 409);
        }
        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        if (hasTaskDeadlinePassed(schedule?.deadline)) return error("任务已截止，无法保存问卷修订", "TASK_DEADLINE");

        const body = await parseBody<{ observedVersion?: unknown; questionnaire?: unknown }>(req);
        const versionResult = validateObservedVersion(body.observedVersion, record.version);
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);

        const rawQ = body.questionnaire;
        const questionnaire = rawQ && typeof rawQ === "object" && !Array.isArray(rawQ)
            ? {
                ...rawQ,
                welcomeText: canonicalizeRichTextHtmlForStorage((rawQ as Record<string, unknown>).welcomeText),
                endingText: canonicalizeRichTextHtmlForStorage((rawQ as Record<string, unknown>).endingText),
            }
            : rawQ;
        const qErr = validateQuestionnaireForSubmit(questionnaire);
        if (qErr) return error(qErr, "VALIDATION_ERROR", 400);

        const taskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        try {
            validateQuestionBindings(questionnaire as QuestionnaireData, taskInfo?.variableDictionary ?? null, taskId);
        } catch (cause) {
            return error(cause instanceof Error ? cause.message : "问卷变量绑定无效", "VALIDATION_ERROR", 400);
        }
        const resolvedTarget = resolveAnalysisTarget(taskInfo?.fieldMapping);
        if (taskInfo?.variableDictionary && resolvedTarget && !resolvedTarget.inferred) {
            const burden = evaluateQuestionnaireBurden(questionnaire as QuestionnaireData, taskInfo.variableDictionary, resolvedTarget.target);
            if (!burden.primaryTargetBound) {
                return error(`请保持核心研究指标「${resolvedTarget.target.field}」已绑定到问卷题目`, "VALIDATION_ERROR", 400);
            }
        }

        const activeWaveNum = Math.max(2, record.activeWaveNumber || 2);
        const { waves, activeWave } = ensureActiveWave({ ...record, activeWaveNumber: activeWaveNum });
        const nextWave: StoredExperimentWave = {
            ...activeWave,
            questionnaire: questionnaire as QuestionnaireData,
            fieldwork: null, // Re-dispatch required with revised questionnaire
        };
        const nextWaves = waves.map((w) => (w.waveNumber === activeWaveNum ? nextWave : w));
        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);

        const updated = await db.transaction(async (tx) => {
            const [row] = await tx
                .update(experiment)
                .set({
                    version: record.version + 1,
                    questionnaire,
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


export const newWaveRoutes: RouteDefinition = {
    async POST(req) {
        const auth = await requireAuth(req);
        if (auth.error || !auth.student) return auth.error!;
        const taskId = getTaskId(req);
        if (!taskId) return error("无效的任务ID", "INVALID_ID");
        const accessError = await getStudentTaskAccessError(taskId, auth.student.classId);
        if (accessError) return accessError;
        const record = await loadOwnedExperiment(auth.student.id, taskId);
        if (!record || record.currentStage !== 4 || record.status === ExperimentStatus.SUBMITTED || record.status === ExperimentStatus.GRADED) {
            return error("仅可在第四阶段追加新一轮调优波次", "INVALID_STAGE_ORDER", 409);
        }
        const schedule = await findStudentTaskSchedule(taskId, auth.student.classId);
        const openError = ensureTaskIsOpen(schedule?.openTime);
        if (openError) return error(openError.message, openError.code, openError.status);
        if (hasTaskDeadlinePassed(schedule?.deadline)) return error("任务已截止，无法新增波次", "TASK_DEADLINE");

        const body = await parseBody<{ observedVersion?: unknown }>(req);
        const versionResult = validateObservedVersion(body.observedVersion, record.version);
        if (!versionResult.ok) return error(versionResult.message, versionResult.code, versionResult.status);

        const waves = parseStoredWaves(record.wavesData);
        const prevWave = waves.at(-1);
        const nextWaveNumber = (prevWave?.waveNumber ?? 2) + 1;
        if (waves.length >= 4 || nextWaveNumber > 4) {
            return error("单次实验最多支持 4 轮投放迭代（含首轮试投）", "WAVE_LIMIT", 400);
        }
        if (!prevWave || prevWave.waveNumber < 2) {
            return error("请先进入正式调优轮次并完成投放后再追加微调波次", "INVALID_STAGE_ORDER", 409);
        }
        const populationSize = await findStudentTaskPopulationSize(taskId, auth.student.classId);
        const taskInfo = await findStudentTaskSamplingInfo(taskId, auth.student.classId);
        const prevTargetSize = getTargetSampleSizeFromSamplePlan(prevWave.samplePlan);
        if (prevTargetSize === null) {
            return error("请先完成当前轮次的样本量规划、抽样与问卷发放，再追加新一轮微调波次", "VALIDATION_ERROR", 400);
        }
        const prevSamplingError = validateSamplingResultsForSubmit(
            prevWave.samplingResults,
            prevTargetSize,
            populationSize,
            taskInfo?.samplingPolicy,
        );
        if (prevSamplingError) {
            return error(prevSamplingError, "SAMPLING_RESULTS_REQUIRED", 409);
        }
        const prevCompletedMethods = SAMPLING_METHODS.filter((m) =>
            isCompletedSamplingResult((prevWave.samplingResults as Record<string, unknown> | null)?.[m]),
        );
        const prevAllDispatched = prevCompletedMethods.length > 0
            && prevCompletedMethods.every((m) => Boolean(prevWave.fieldwork?.methods?.[m]?.records?.length));
        if (!prevAllDispatched) {
            return error("请先完成当前轮次的问卷发放回收，再追加新一轮微调波次", "FIELDWORK_REQUIRED", 409);
        }

        const createdWave: StoredExperimentWave = {
            waveNumber: nextWaveNumber,
            kind: "refinement",
            label: `第 ${nextWaveNumber} 轮 · 进阶微调投放`,
            questionnaire: structuredClone(prevWave.questionnaire),
            samplePlan: prevWave.samplePlan ? structuredClone(prevWave.samplePlan) : null,
            samplingResults: null,
            fieldwork: null,
            cleaningConfig: prevWave.cleaningConfig ? { ...prevWave.cleaningConfig } : { ...DEFAULT_CLEANING_CONFIG },
            completedAt: null,
        };
        const finalizedPrevWave: StoredExperimentWave = {
            ...prevWave,
            completedAt: prevWave.completedAt ?? new Date().toISOString(),
        };
        const nextWaves = [
            ...waves.map((w) => (w.waveNumber === prevWave.waveNumber ? finalizedPrevWave : w)),
            createdWave,
        ];

        const updated = await db.transaction(async (tx) => {
            const [row] = await tx
                .update(experiment)
                .set({
                    version: record.version + 1,
                    activeWaveNumber: nextWaveNumber,
                    questionnaire: createdWave.questionnaire,
                    samplePlan: createdWave.samplePlan,
                    samplingResults: null,
                    wavesData: nextWaves,
                    samplingGeneration: sql`${experiment.samplingGeneration} + 1`,
                    updatedAt: new Date(),
                })
                .where(matchesObservedExperiment(record, versionResult.value))
                .returning();
            if (!row) return null;
            await syncExperimentWavesSnapshot(tx, record.id, nextWaves);
            return row;
        });
        if (!updated) return error("实验记录已发生变化，请刷新后重试", "VERSION_CONFLICT", 409);
        const response = await buildExperimentResponse(updated, populationSize, taskId, auth.student.classId);
        if (!response.ok) return error(response.message, response.code, response.code === "SOURCE_CONFLICT" ? 409 : 500);
        return json(response.value);
    },
};

