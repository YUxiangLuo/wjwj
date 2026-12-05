import { parseNumericText } from "../../lib/numeric-text";
import type { AnalysisTarget } from "../../lib/analysis-target";
import type { QuestionnaireData } from "../../lib/questionnaire-types";
import type { SamplingMethod } from "../../lib/sampling-policy";
import { normalizeConfidenceLevel, zForConfidenceLevel } from "../statistics/confidence-level";
import { buildPpsStandardErrorContext, estimateWeightedValue } from "../statistics/pps";
import { stratumKey } from "../statistics/sampling";
import { computeSimpleRandomValueSe } from "../statistics/srs";
import { computeStratifiedValueEstimate, computeStratifiedValueSe } from "../statistics/stratified";
import { computeSystematicExactValueSe } from "../statistics/systematic";
import { type NumericAccessor, powerOfTwoScale, sampleStandardDeviation, scaledMean } from "../statistics/values";
import type { VariableDictionary } from "../variables/types";
import {
    clampProportionIfNeeded,
    computeRespondentHajekEstimateAndSe,
    computeStratifiedRespondentEstimateAndSe,
    hasInvertedRange,
    normalizeZero,
    readTargetIndicatorOrNumeric,
} from "./calibration-estimators";
import {
    checkNumericQuestionRangeConflict,
    evaluateQuestionnaireBurden,
    resolveQuestionBoundFields,
    type QuestionnaireBurdenProfile,
} from "./questionnaire-burden";
import {
    buildDictionaryMissingKeyMap,
    isValueMissingForField,
    materializeFieldworkSample,
} from "./simulate-dispatch";
import {
    resolveCleaningConfig,
    resolveFieldworkConfig,
    type CleaningConfig,
    type FieldworkSimulationConfig,
    type MethodFieldworkResult,
} from "./types";

export interface QuestionQualityDiagnostic {
    questionIndex: number;
    questionId: string;
    title: string;
    type: string;
    boundFields: string[];
    answeredCount: number;
    answerRatePct: number;
    breakoffHereCount: number;
    rangeBlockedCount: number;
    warnings: string[];
}

export interface StratumDiagnosticRow {
    stratum: string;
    frameCount: number;
    frameSharePct: number;
    invitedCount: number;
    validCount: number;
    validSharePct: number;
    responseRatePct: number;
}

export interface EstimateComparisonItem {
    key: "cleaned_design" | "uncleaned_raw" | "nonresponse_calibrated" | "full_invited_benchmark";
    label: string;
    description: string;
    sampleSize: number;
    estimate: number | null;
    standardError: number | null;
    halfWidth: number | null;
}

export interface MethodFieldworkDiagnostics {
    method: SamplingMethod;
    invitedCount: number;
    contactedCount: number;
    notContactedCount: number;
    refusedCount: number;
    breakoffCount: number;
    completedRawCount: number;
    speederCount: number;
    straightlinerCount: number;
    cleanedValidCount: number;
    effectiveRatePct: number;
    empiricalNonResponseRatePct: number;
    empiricalTargetVariance: number | null;
    empiricalTargetStdDev: number | null;
    totalEstimatedCost: number;
    unitEffectiveCost: number | null;
    stratumField: string | null;
    strata: StratumDiagnosticRow[];
    maxStratumBiasPp: number | null;
    questionDiagnostics: QuestionQualityDiagnostic[];
    burden: QuestionnaireBurdenProfile;
    populationTruth: number | null;
    estimates: EstimateComparisonItem[];
    sampleAnomalies: Array<{
        populationIndex: number;
        unitId: string;
        disposition: string;
        durationSec: number;
        reason: string;
    }>;
}

export function buildMethodFieldworkDiagnostics(params: {
    method: SamplingMethod;
    population: Array<Record<string, unknown>>;
    samplingIndices: number[];
    inclusionProbabilities?: number[];
    sizeField?: string;
    stratifyBy?: string;
    layers?: Array<{ name: string; count: number; sampleCount: number }>;
    fieldworkResult: MethodFieldworkResult;
    cleaningConfig?: CleaningConfig | unknown;
    fieldworkConfig?: FieldworkSimulationConfig | unknown;
    questionnaire: QuestionnaireData;
    dictionary?: VariableDictionary | null;
    frameFields: string[];
    identifierField?: string;
    analysisTarget?: AnalysisTarget | null;
    confidenceLevel?: string;
}): MethodFieldworkDiagnostics {
    const config = resolveFieldworkConfig(params.fieldworkConfig);
    const cleaning = resolveCleaningConfig(params.cleaningConfig);
    const burden = evaluateQuestionnaireBurden(params.questionnaire, params.dictionary, params.analysisTarget);
    const missingMap = buildDictionaryMissingKeyMap(params.dictionary);
    const records = Array.isArray(params.fieldworkResult?.records) ? params.fieldworkResult.records : [];

    let notContactedCount = 0;
    let refusedCount = 0;
    let breakoffCount = 0;
    let speederCount = 0;
    let straightlinerCount = 0;
    let validCompleteRaw = 0;

    for (const r of records) {
        if (!r) continue;
        if (r.disposition === "not_contacted") notContactedCount += 1;
        else if (r.disposition === "refused") refusedCount += 1;
        else if (r.disposition === "breakoff") breakoffCount += 1;
        else if (r.disposition === "careless_speeder") speederCount += 1;
        else if (r.disposition === "careless_straightliner") straightlinerCount += 1;
        else if (r.disposition === "valid_complete") validCompleteRaw += 1;
    }

    const invitedCount = records.length;
    const contactedCount = Math.max(0, invitedCount - notContactedCount);
    const completedRawCount = validCompleteRaw + speederCount + straightlinerCount;

    const materialized = materializeFieldworkSample({
        population: params.population,
        samplingIndices: params.samplingIndices,
        inclusionProbabilities: params.inclusionProbabilities,
        fieldworkResult: params.fieldworkResult,
        cleaningConfig: cleaning,
        questionnaire: params.questionnaire,
        dictionary: params.dictionary,
        frameFields: params.frameFields,
        analysisTarget: params.analysisTarget,
    });

    const cleanedValidCount = materialized.cleanedRows.length;
    const effectiveRatePct = invitedCount > 0 ? normalizeZero((cleanedValidCount / invitedCount) * 100) : 0;
    const empiricalNonResponseRatePct = invitedCount > 0
        ? Math.min(50, Math.max(0, Math.round((1 - cleanedValidCount / invitedCount) * 100)))
        : 20;

    const rawTotalCost =
        invitedCount * config.contactCostPerUnit
        + completedRawCount * config.incentiveCostPerComplete;
    const totalEstimatedCost = Number.isFinite(rawTotalCost) ? normalizeZero(Math.max(0, rawTotalCost)) : 0;
    const rawUnitCost = cleanedValidCount > 0 ? totalEstimatedCost / cleanedValidCount : null;
    const unitEffectiveCost = rawUnitCost !== null && Number.isFinite(rawUnitCost) ? normalizeZero(rawUnitCost) : null;

    // Empirical sample variance on cleaned respondent set (requires n >= 2!)
    let empiricalTargetVariance: number | null = null;
    let empiricalTargetStdDev: number | null = null;
    if (params.analysisTarget?.kind === "mean") {
        const vals: number[] = [];
        for (const row of materialized.cleanedRows) {
            const v = readTargetIndicatorOrNumeric(row, params.analysisTarget, missingMap);
            if (v !== null && Number.isFinite(v)) vals.push(v);
        }
        if (vals.length >= 2) {
            const sd = sampleStandardDeviation(vals);
            if (Number.isFinite(sd) && sd >= 0) {
                empiricalTargetStdDev = normalizeZero(sd);
                const variance = sd * sd;
                if (Number.isFinite(variance) && (sd === 0 || variance > 0)) {
                    empiricalTargetVariance = normalizeZero(variance);
                }
            }
        }
    }

    // Subgroup / Stratum response diagnostics (preserve exact spreadsheet column keys; ignore blank strings)
    const normalizedStratifyBy = typeof params.stratifyBy === "string" && params.stratifyBy.trim()
        ? params.stratifyBy
        : undefined;
    const normalizedSizeField = typeof params.sizeField === "string" && params.sizeField.trim()
        ? params.sizeField
        : undefined;
    const normalizedIdentifierField = typeof params.identifierField === "string" && params.identifierField.trim()
        ? params.identifierField
        : undefined;
    const fallbackFrameStratum = params.frameFields
        .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
        .find((f) => f !== normalizedIdentifierField);

    const chosenStratumField =
        normalizedStratifyBy
        ?? config.stratumField
        ?? fallbackFrameStratum
        ?? null;
    const strata: StratumDiagnosticRow[] = [];
    let maxStratumBiasPp: number | null = null;
    let frameCoveredCount = 0;

    if (chosenStratumField && params.population.length > 0) {
        const frameMap = new Map<string, number>();
        for (const row of params.population) {
            const key = stratumKey(row[chosenStratumField]);
            if (!key) continue;
            frameMap.set(key, (frameMap.get(key) ?? 0) + 1);
            frameCoveredCount += 1;
        }
        const invitedMap = new Map<string, number>();
        const activeInviteIndices = records.length > 0
            ? records.map((r) => r.populationIndex)
            : params.samplingIndices;
        for (const idx of activeInviteIndices) {
            const key = stratumKey(params.population[idx]?.[chosenStratumField]);
            if (key) invitedMap.set(key, (invitedMap.get(key) ?? 0) + 1);
        }
        const validMap = new Map<string, number>();
        for (const popIdx of materialized.cleanedIndices) {
            const key = stratumKey(params.population[popIdx]?.[chosenStratumField]);
            if (key) validMap.set(key, (validMap.get(key) ?? 0) + 1);
        }

        if (frameMap.size >= 2 && frameMap.size <= 25 && frameCoveredCount > 0) {
            let biasMax = 0;
            for (const [sName, fCount] of frameMap.entries()) {
                const inv = invitedMap.get(sName) ?? 0;
                const val = validMap.get(sName) ?? 0;
                const frameSharePct = normalizeZero((fCount / frameCoveredCount) * 100);
                const validSharePct = cleanedValidCount > 0 ? normalizeZero((val / cleanedValidCount) * 100) : 0;
                const responseRatePct = inv > 0 ? normalizeZero((val / inv) * 100) : 0;
                if (cleanedValidCount > 0) {
                    biasMax = Math.max(biasMax, Math.abs(validSharePct - frameSharePct));
                }
                strata.push({
                    stratum: sName,
                    frameCount: fCount,
                    frameSharePct,
                    invitedCount: inv,
                    validCount: val,
                    validSharePct,
                    responseRatePct,
                });
            }
            maxStratumBiasPp = cleanedValidCount > 0 ? normalizeZero(biasMax) : null;
        }
    }

    const questions = Array.isArray(params.questionnaire?.questions) ? params.questionnaire.questions : [];
    const hasNonBackgroundQuestions = questions.some((q) => (q?.section ?? "main") !== "background");

    // Question-by-question diagnostics
    const questionDiagnostics: QuestionQualityDiagnostic[] = questions.map((q, qIdx) => {
        const boundFields = resolveQuestionBoundFields(q);
        let breakoffHereCount = 0;
        let rangeBlockedCount = 0;
        let answeredCount = 0;

        for (const rec of records) {
            if (!rec || rec.disposition === "not_contacted" || rec.disposition === "refused") continue;
            if (rec.disposition === "breakoff") {
                if (rec.breakoffAtQuestion === qIdx) breakoffHereCount += 1;
                if ((rec.answeredQuestionCount ?? 0) > qIdx) answeredCount += 1;
                continue;
            }
            const blocked = boundFields.some((f) => rec.rangeBlockedFields?.includes(f));
            const skipped = boundFields.some((f) => rec.skippedFields?.includes(f));
            if (blocked) rangeBlockedCount += 1;
            else if (!skipped) answeredCount += 1;
        }

        // Also detect potential population range conflict even if sampled subset missed a rare 0
        let populationRangeConflictCount = 0;
        const invertedRange = hasInvertedRange(q);
        if (q.type === "numeric" && boundFields.length > 0 && !invertedRange) {
            const f = boundFields[0]!;
            for (const pRow of params.population) {
                const rawCell = pRow[f];
                if (isValueMissingForField(rawCell, f, missingMap)) continue;
                const v = parseNumericText(rawCell);
                if (v !== null && checkNumericQuestionRangeConflict(q, v)) populationRangeConflictCount += 1;
            }
        }

        const warnings: string[] = [];
        if (boundFields.length === 0 && q.section !== "screening") {
            warnings.push("未绑定课题变量字典，仅作问卷体验题，不产出可量化分析字段");
        }
        if (invertedRange || rangeBlockedCount > 0 || populationRangeConflictCount > 0) {
            warnings.push(`数值上下限拦截了有效真实值（本轮受阻 ${rangeBlockedCount} 份），请检查最小值/最大值边界（如是否允许 0）`);
        }
        if (breakoffHereCount >= 2) {
            warnings.push(`有 ${breakoffHereCount} 名受访者在此题处中途弃答，建议精简前置冗余题目或前移核心题`);
        }
        if (
            params.analysisTarget
            && burden.primaryTargetQuestionIndex === qIdx
            && (
                (q.section === "background" && hasNonBackgroundQuestions)
                || (questions.length >= 8 && qIdx >= Math.max(7, Math.floor(questions.length * 0.75)))
            )
        ) {
            warnings.push("核心研究指标题位置偏后或置于背景区，易受中途弃答损耗，建议前移至主体区前段");
        }

        const startedCount = completedRawCount + breakoffCount;
        return {
            questionIndex: qIdx,
            questionId: q.id,
            title: q.content,
            type: q.type,
            boundFields,
            answeredCount,
            answerRatePct: startedCount > 0 ? normalizeZero((answeredCount / startedCount) * 100) : 0,
            breakoffHereCount,
            rangeBlockedCount,
            warnings,
        };
    });

    // Sample anomaly preview list for the QC Cleaning Workbench
    const sampleAnomalies = records
        .filter((r) => r && r.disposition !== "valid_complete")
        .slice(0, 12)
        .map((r) => {
            const row = params.population[r.populationIndex] ?? {};
            const unitId = normalizedIdentifierField && row[normalizedIdentifierField] != null
                ? String(row[normalizedIdentifierField])
                : `#${r.populationIndex + 1}`;
            const reason =
                r.disposition === "careless_speeder"
                    ? `闪电敷衍卷（仅耗时 ${r.durationSec}s，远低于预计 ${burden.estimatedDurationSec}s）`
                    : r.disposition === "careless_straightliner"
                        ? `直线敷衍作答（量表连续机械同分，耗时 ${r.durationSec}s）`
                        : r.disposition === "breakoff"
                            ? `第 ${(r.breakoffAtQuestion ?? 0) + 1} 题处中途弃答`
                            : r.disposition === "refused"
                                ? "受访者拒绝访问"
                                : "渠道未触达/失联";
            return {
                populationIndex: r.populationIndex,
                unitId,
                disposition: r.disposition,
                durationSec: r.durationSec,
                reason,
            };
        });

    // Multi-layer target estimation
    let populationTruth: number | null = null;
    const estimates: EstimateComparisonItem[] = [];
    const populationSize = params.population.length;

    if (params.analysisTarget && populationSize > 0) {
        const target = params.analysisTarget;
        const z = zForConfidenceLevel(normalizeConfidenceLevel(params.confidenceLevel ?? "95"));
        const accessor: NumericAccessor = (row) => readTargetIndicatorOrNumeric(row, target, missingMap);

        const popVals: number[] = [];
        for (const pRow of params.population) {
            const v = accessor(pRow);
            if (v !== null && Number.isFinite(v)) popVals.push(v);
        }
        if (popVals.length > 0) {
            populationTruth = clampProportionIfNeeded(scaledMean(popVals), target);
        }

        const designStrataSpecs = params.method === "stratified" && normalizedStratifyBy && params.layers?.length
            ? params.layers.map((l) => ({ key: stratumKey(l.name), frameCount: l.count }))
            : null;

        const computeDesignSubsetEstimate = (
            rows: Array<Record<string, unknown>>,
            popIndices: number[],
            probs?: number[],
        ) => {
            if (designStrataSpecs && normalizedStratifyBy) {
                return computeStratifiedRespondentEstimateAndSe({
                    rows,
                    popIndices,
                    population: params.population,
                    stratumField: normalizedStratifyBy,
                    strataSpecs: designStrataSpecs,
                    target,
                    missingMap,
                    populationSize,
                    z,
                });
            }
            return computeRespondentHajekEstimateAndSe({
                rows,
                popIndices,
                inclusionProbabilities: params.method === "pps" ? probs : undefined,
                requireInclusionProbabilities: params.method === "pps",
                invitedCount,
                target,
                missingMap,
                populationSize,
                z,
            });
        };

        const cleanedEst = computeDesignSubsetEstimate(
            materialized.cleanedRows,
            materialized.cleanedIndices,
            materialized.cleanedInclusionProbabilities,
        );
        estimates.push({
            key: "cleaned_design",
            label: "质检清洗后有效样本估计",
            description: "剔除选定废卷后的有效回收答卷，按当前抽样设计计算",
            sampleSize: cleanedEst.n,
            estimate: cleanedEst.estimate,
            standardError: cleanedEst.standardError,
            halfWidth: cleanedEst.halfWidth,
        });

        const uncleanedEst = computeDesignSubsetEstimate(
            materialized.uncleanedRows,
            materialized.uncleanedIndices,
            materialized.uncleanedInclusionProbabilities,
        );
        estimates.push({
            key: "uncleaned_raw",
            label: "未质检原始回收样本估计（含废卷对照）",
            description: "保留闪电卷与直线作答卷时的估计值，用于观察废卷污染",
            sampleSize: uncleanedEst.n,
            estimate: uncleanedEst.estimate,
            standardError: uncleanedEst.standardError,
            halfWidth: uncleanedEst.halfWidth,
        });

        // Post-stratified / Nonresponse-calibrated estimate using known frame stratum totals:
        // w_i^* = d_i / \hat{\phi}_{h(i)} = d_i * N_h / (\sum_{j \in R_h} d_j)
        if (chosenStratumField && strata.length >= 2 && frameCoveredCount === populationSize) {
            let baseWeightsForCalibration: number[] | undefined;
            let calibrationWeightsValid = true;

            if (params.method === "pps") {
                const probs = materialized.cleanedInclusionProbabilities;
                if (!probs || probs.length !== materialized.cleanedRows.length || probs.some((p) => !Number.isFinite(p) || p <= 0 || p > 1)) {
                    calibrationWeightsValid = false;
                } else if (probs.length > 0) {
                    const minP = probs.reduce((acc, p) => Math.min(acc, p), Infinity);
                    const probScale = powerOfTwoScale(minP);
                    baseWeightsForCalibration = probs.map((p) => probScale / p);
                }
            } else if (params.method === "stratified" && normalizedStratifyBy && normalizedStratifyBy !== chosenStratumField && params.layers?.length) {
                const layerMap = new Map(params.layers.map((l) => [stratumKey(l.name), l]));
                baseWeightsForCalibration = materialized.cleanedIndices.map((popIdx) => {
                    const layer = layerMap.get(stratumKey(params.population[popIdx]?.[normalizedStratifyBy]));
                    return layer && layer.sampleCount > 0 ? layer.count / layer.sampleCount : 1;
                });
            }

            const calSpecs = strata.map((s) => ({ key: s.stratum, frameCount: s.frameCount }));
            const calEst = calibrationWeightsValid
                ? computeStratifiedRespondentEstimateAndSe({
                    rows: materialized.cleanedRows,
                    popIndices: materialized.cleanedIndices,
                    population: params.population,
                    baseWeights: baseWeightsForCalibration,
                    stratumField: chosenStratumField,
                    strataSpecs: calSpecs,
                    target,
                    missingMap,
                    populationSize,
                    z,
                })
                : { estimate: null, standardError: null, halfWidth: null, n: cleanedEst.n, hasEmptyStratum: false };

            estimates.push({
                key: "nonresponse_calibrated",
                label: `客群无回答权重校准估计（按${chosenStratumField}事后分层）`,
                description: calEst.hasEmptyStratum
                    ? "存在有效目标观测为 0 的客群空层，事后分层权重校准不可用，需在二轮对该层补量"
                    : "利用框内已知客群规模校正差异化拒访偏差（要求各层均有有效回收）；仅在层内无回答近似随机时缓解层间应答率差异，不能消除层内选择性无回答偏差",
                sampleSize: calEst.n,
                estimate: calEst.estimate,
                standardError: calEst.standardError,
                halfWidth: calEst.halfWidth,
            });
        }

        // Ideal 100% response full-invited design benchmark
        const validInvitedIndices: number[] = [];
        const fullInvitedRows: Array<Record<string, unknown>> = [];
        const fullInvitedProbs: number[] = [];
        const hasProbs = Array.isArray(params.inclusionProbabilities)
            && params.inclusionProbabilities.length === params.samplingIndices.length;

        params.samplingIndices.forEach((idx, pos) => {
            if (!Number.isSafeInteger(idx) || idx < 0 || idx >= populationSize) return;
            const row = params.population[idx];
            if (!row) return;
            validInvitedIndices.push(idx);
            fullInvitedRows.push(row);
            if (hasProbs) fullInvitedProbs.push(params.inclusionProbabilities![pos]!);
        });

        let fullEstimate: number | null = null;
        let fullSe: number | null = null;
        let fullHalfWidth: number | null = null;
        let fullN = 0;

        const uniqueFullCount = new Set(validInvitedIndices).size;
        const isUniqueValidSample = validInvitedIndices.length > 0 && uniqueFullCount === validInvitedIndices.length;
        const popComplete = popVals.length === populationSize;

        let exactSeAttempted = false;
        if (popComplete && isUniqueValidSample) {
            const popSd = sampleStandardDeviation(popVals);
            const popVar = popSd * popSd;
            fullN = fullInvitedRows.length;

            if (params.method === "simple") {
                const estVals = fullInvitedRows.map(accessor).filter((v): v is number => v !== null);
                fullEstimate = clampProportionIfNeeded(scaledMean(estVals), target);
                fullSe = Number.isFinite(popSd) && popSd >= 0
                    ? computeSimpleRandomValueSe(popVar, populationSize, fullN, popSd)
                    : null;
                exactSeAttempted = true;
            } else if (params.method === "systematic") {
                const estVals = fullInvitedRows.map(accessor).filter((v): v is number => v !== null);
                fullEstimate = clampProportionIfNeeded(scaledMean(estVals), target);
                fullSe = computeSystematicExactValueSe(params.population, accessor, {
                    completed: true,
                    interval: populationSize / fullN,
                    sampleCount: fullN,
                });
                exactSeAttempted = true;
            } else if (params.method === "stratified" && normalizedStratifyBy && params.layers?.length) {
                fullEstimate = clampProportionIfNeeded(
                    computeStratifiedValueEstimate(fullInvitedRows, normalizedStratifyBy, params.layers, populationSize, accessor),
                    target,
                );
                fullSe = computeStratifiedValueSe(params.population, normalizedStratifyBy, params.layers, populationSize, accessor);
                exactSeAttempted = true;
            } else if (params.method === "pps" && hasProbs) {
                fullEstimate = clampProportionIfNeeded(
                    estimateWeightedValue(fullInvitedRows, accessor, fullInvitedProbs),
                    target,
                );
                exactSeAttempted = true;
                if (normalizedSizeField) {
                    const ctx = buildPpsStandardErrorContext(
                        params.population,
                        normalizedSizeField,
                        fullN,
                        [{ key: "__target__", accessor }],
                        0,
                    );
                    fullSe = ctx?.standardErrors.__target__ ?? null;
                }
            }
        }

        // Never silently fall back from an unavailable exact finite-population SE to
        // a respondent Taylor SE (ST §2.4 / ST-S09); only recover point estimates when needed.
        if (fullEstimate === null) {
            const fallbackFull = computeDesignSubsetEstimate(
                fullInvitedRows,
                validInvitedIndices,
                hasProbs ? fullInvitedProbs : undefined,
            );
            fullN = fallbackFull.n;
            fullEstimate = fallbackFull.estimate;
            if (!exactSeAttempted && (fullSe === null || !Number.isFinite(fullSe))) {
                fullSe = fallbackFull.standardError;
            }
        }

        if (fullSe !== null && Number.isFinite(fullSe) && fullSe >= 0) {
            fullSe = normalizeZero(fullSe);
            const hw = normalizeZero(z * fullSe);
            fullHalfWidth = Number.isFinite(hw) ? hw : null;
        } else {
            fullSe = null;
        }

        estimates.push({
            key: "full_invited_benchmark",
            label: "理想 100% 应答完整入样基准（教学对照）",
            description: "假设零拒访、零废卷时的纯抽样误差理论基准",
            sampleSize: fullN,
            estimate: fullEstimate,
            standardError: fullSe,
            halfWidth: fullHalfWidth,
        });
    }

    return {
        method: params.method,
        invitedCount,
        contactedCount,
        notContactedCount,
        refusedCount,
        breakoffCount,
        completedRawCount,
        speederCount,
        straightlinerCount,
        cleanedValidCount,
        effectiveRatePct,
        empiricalNonResponseRatePct,
        empiricalTargetVariance,
        empiricalTargetStdDev,
        totalEstimatedCost,
        unitEffectiveCost,
        stratumField: chosenStratumField,
        strata,
        maxStratumBiasPp,
        questionDiagnostics,
        burden,
        populationTruth,
        estimates,
        sampleAnomalies,
    };
}
