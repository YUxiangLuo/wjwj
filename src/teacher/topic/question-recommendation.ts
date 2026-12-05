import { parseNumericText } from "@/lib/numeric-text";
import { getDuplicateOptionIndexes } from "@/lib/questionnaire-options";
import { STANDARD_MAX_CHOICE_OPTIONS } from "@/lib/validate-question";
import type { RawValue, VariableDefinition, VariableDictionary } from "@/domain/variables/types";
import { MAX_CATEGORIES_PER_VARIABLE } from "@/domain/variables/dictionary";
import { bindingCategories } from "@/domain/variables/question-binding";
import type { FieldworkPreset, FieldworkSimulationConfig } from "@/domain/fieldwork";
import type { Question } from "../api-client";
import type { FieldMappingState } from "../components/StudyContractEditor";

export interface TopicExcelInfo {
    rowCount: number;
    colCount: number;
    columns: string[];
    preview: any[];
    columnValues?: Record<string, string[]>;
    columnValuesTruncated?: string[];
    ppsEligibleFields?: string[];
}

export function parseBoundedInput(input: HTMLInputElement, min: number, max: number, fallback: number, decimals?: number): number {
    if (input.validity?.badInput) return fallback;
    const raw = input.value.trim();
    if (raw === "") return min;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    const clamped = Math.min(max, Math.max(min, parsed));
    return decimals !== undefined ? Number(clamped.toFixed(decimals)) : clamped;
}

export function parseWeightInput(input: HTMLInputElement, fallback: number): number {
    if (input.validity?.badInput) return fallback;
    const raw = input.value.trim();
    if (raw === "") return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
}

export const FIELDWORK_PRESET_META: Record<FieldworkPreset, {
    label: string;
    baseUnitNonResponseRate: number;
    baseSpeederRate: number;
    baseStraightlinerRate: number;
    baseItemSkipRate: number;
    waveSummary: string;
}> = {
    balanced: {
        label: "常规均衡实地回收",
        baseUnitNonResponseRate: 0.16,
        baseSpeederRate: 0.06,
        baseStraightlinerRate: 0.05,
        baseItemSkipRate: 0.02,
        waveSummary: "首轮试投（Wave 1）呈现均衡触达损耗（基准无回答率 16%）与少量敷衍卷；学生可在正式轮（Wave 2）代入实测回收率与样本方差校准发放规模。",
    },
    stratum_differential: {
        label: "细分客群差异化拒访",
        baseUnitNonResponseRate: 0.22,
        baseSpeederRate: 0.06,
        baseStraightlinerRate: 0.05,
        baseItemSkipRate: 0.02,
        waveSummary: "不同细分客群存在显著拒访率梯度。首轮试投若仅用简单随机抽样，样本将向高响应客群偏移（无回答偏倚）；引导学生在正式轮升级为分层抽样或启用事后分层权重校准。",
    },
    high_burden_sensitive: {
        label: "问卷题量负担高敏感",
        baseUnitNonResponseRate: 0.20,
        baseSpeederRate: 0.12,
        baseStraightlinerRate: 0.10,
        baseItemSkipRate: 0.04,
        waveSummary: "中途弃答概率按 1.35 倍放大，且冗长问卷更易诱发闪电敷衍卷（12%）与直线作答卷（10%）。引导学生在首轮质检清洗废卷后，于正式轮精简问卷结构并优化数值量程。",
    },
    peak_congestion: {
        label: "高峰拥堵漏接场景",
        baseUnitNonResponseRate: 0.28,
        baseSpeederRate: 0.07,
        baseStraightlinerRate: 0.05,
        baseItemSkipRate: 0.03,
        waveSummary: "实地触达额外叠加 +4% 高峰拥堵漏接损耗（基准无回答率 28%），拒访与失联比例偏高。引导学生在首轮识别有效样本缺口后，于正式轮上调无回答膨胀系数重算样本量。",
    },
};

export function resolveStratumCategories(
    stratumField: string | undefined,
    excelInfo: TopicExcelInfo | null,
    existingRates?: Record<string, number>,
): string[] {
    if (!stratumField) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (raw: unknown) => {
        const normalized = String(raw ?? "").trim().normalize("NFKC");
        if (normalized && !seen.has(normalized)) {
            seen.add(normalized);
            list.push(normalized);
        }
    };
    for (const val of excelInfo?.columnValues?.[stratumField] ?? []) push(val);
    if (list.length === 0) {
        for (const row of excelInfo?.preview ?? []) push(row?.[stratumField]);
    }
    for (const key of Object.keys(existingRates ?? {})) push(key);
    return list.slice(0, 20);
}

export function buildDefaultStratumRates(categories: readonly string[]): Record<string, number> {
    if (categories.length === 0) return {};
    if (categories.length === 1) return { [categories[0]!]: 0.22 };
    const low = 0.08;
    const high = 0.38;
    return Object.fromEntries(categories.map((cat, idx) => {
        const rate = low + ((high - low) * idx) / (categories.length - 1);
        return [cat, Number(rate.toFixed(2))];
    }));
}

export function formatOptionPrefix(index: number): string {
    return index < 26 ? `${String.fromCharCode(65 + index)}.` : `${index + 1}.`;
}

function isDeclaredMissingRaw(raw: unknown, missingValues: readonly RawValue[]): boolean {
    if (missingValues.length === 0) return false;
    if (raw === undefined || raw === null) {
        return missingValues.some((m) => m === null);
    }
    const rawStr = typeof raw === "string" ? raw : String(raw);
    const trimmedStr = rawStr.trim();
    const rawNum = parseNumericText(raw);
    for (const m of missingValues) {
        if (m === null) {
            if (trimmedStr === "") return true;
            continue;
        }
        if (typeof m === "string") {
            if (rawStr === m || trimmedStr === m.trim()) return true;
            const missingNum = parseNumericText(m);
            if (rawNum !== null && missingNum !== null && rawNum === missingNum) return true;
        } else if (typeof m === "number") {
            if (rawNum !== null && rawNum === m) return true;
        } else if (typeof m === "boolean") {
            if (raw === m || trimmedStr.toLowerCase() === String(m)) return true;
        }
    }
    return false;
}

function inspectObservedNumericField(
    field: string,
    excelInfo: TopicExcelInfo | null,
    dictVar?: VariableDefinition,
): { hasObserved: boolean; hasNegative: boolean; maxDecimals: number } {
    const missing = dictVar?.missing ?? [];
    const rawSamples: unknown[] = [
        ...(excelInfo?.columnValues?.[field] ?? []),
        ...(excelInfo?.preview ?? []).map((row) => row?.[field]),
    ];
    let hasObserved = false;
    let hasNegative = false;
    let maxDecimals = 0;
    for (const sample of rawSamples) {
        if (sample === undefined || sample === null) continue;
        if (typeof sample === "string" && sample.trim() === "") continue;
        if (isDeclaredMissingRaw(sample, missing)) continue;
        const num = parseNumericText(sample);
        if (num === null) continue;
        hasObserved = true;
        if (num < 0) hasNegative = true;
        const normalized = String(num);
        const dotIndex = normalized.indexOf(".");
        if (dotIndex >= 0 && !normalized.includes("e") && !normalized.includes("E")) {
            maxDecimals = Math.max(maxDecimals, normalized.length - dotIndex - 1);
        }
    }
    return { hasObserved, hasNegative, maxDecimals };
}

function extractRawUniqueCategories(
    field: string,
    excelInfo: TopicExcelInfo | null,
): string[] {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (raw: unknown) => {
        const trimmed = String(raw ?? "").trim();
        if (trimmed && !seen.has(trimmed)) {
            seen.add(trimmed);
            list.push(trimmed);
        }
    };
    for (const val of excelInfo?.columnValues?.[field] ?? []) push(val);
    if (list.length === 0) {
        for (const row of excelInfo?.preview ?? []) push(row?.[field]);
    }
    return list;
}

export interface GenerateRecommendQuestionsResult {
    generated: Question[];
    notices: string[];
}

export function buildRecommendedQuestionsFromMapping(params: {
    fieldMapping: FieldMappingState;
    excelInfo: TopicExcelInfo | null;
    variableDictionary?: VariableDictionary | null;
    existingQuestions: Question[];
    idPrefix?: string;
}): GenerateRecommendQuestionsResult {
    const { fieldMapping, excelInfo, variableDictionary, existingQuestions } = params;
    const idPrefix = params.idPrefix ?? `q_tpl_${Date.now()}`;
    const target = fieldMapping.studyContract?.target ?? fieldMapping.analysisTarget;
    const generated: Question[] = [];
    const notices: string[] = [];
    const usedFields = new Set<string>();
    const dictByField = new Map((variableDictionary?.variables ?? []).map((v) => [v.field, v]));

    const pushQuestionForField = (field: string, role: "target" | "numeric" | "stratified" | "others") => {
        if (!field || usedFields.has(field)) return;
        const dictVar = dictByField.get(field);
        const displayLabel = dictVar?.label?.trim() || field;
        if (existingQuestions.some((q) => q.content.includes(field) || (displayLabel !== field && q.content.includes(displayLabel)))) {
            return;
        }
        usedFields.add(field);

        if (dictVar?.kind === "identifier") {
            notices.push(`字段「${displayLabel}」在变量字典中标记为标识符，已跳过自动生成。`);
            return;
        }

        const id = `${idPrefix}_${generated.length}`;
        const isContinuous = dictVar
            ? dictVar.kind === "continuous"
            : role === "numeric" || (role === "target" && target?.kind === "mean");

        if (isContinuous) {
            const observed = inspectObservedNumericField(field, excelInfo, dictVar);
            const isTruncated = Boolean(excelInfo?.columnValuesTruncated?.includes(field));
            const knownAllPositive = Boolean(excelInfo?.ppsEligibleFields?.includes(field));
            const safeNonNegative = !observed.hasNegative
                && (knownAllPositive || (observed.hasObserved && !isTruncated));
            const decimalPlaces = Math.min(10, Math.max(1, observed.maxDecimals));
            const unit = dictVar?.kind === "continuous" ? dictVar.unit.trim() : "";
            generated.push({
                id,
                type: "numeric",
                section: "main",
                content: `请如实填写您的「${displayLabel}」数值：`,
                decimalPlaces,
                ...(unit ? { unit } : {}),
                ...(safeNonNegative ? { numericMin: 0 } : {}),
            });
            return;
        }

        if (dictVar && (dictVar.kind === "nominal" || dictVar.kind === "ordinal")) {
            const validCats = bindingCategories(dictVar);
            const labels = validCats.map((cat) => cat.label.trim()).filter(Boolean);
            if (labels.length < 2) {
                notices.push(`字段「${displayLabel}」的有效类别少于 2 个，已跳过自动生成。`);
                return;
            }
            if (getDuplicateOptionIndexes(labels).length > 0) {
                notices.push(`字段「${displayLabel}」存在重复的类别标签，已跳过自动生成，请先在变量字典中调整类别标签。`);
                return;
            }
            if (labels.length > STANDARD_MAX_CHOICE_OPTIONS) {
                if (role === "target" && labels.length <= MAX_CATEGORIES_PER_VARIABLE) {
                    generated.push({
                        id,
                        type: "single",
                        section: "main",
                        content: `请问您的「${displayLabel}」属于以下哪一类别？`,
                        options: labels,
                    });
                    notices.push(`主指标「${displayLabel}」含 ${labels.length} 个有效类别，已完整生成全部选项（学生端需保持变量绑定后提交）。`);
                } else {
                    notices.push(`非主指标字段「${displayLabel}」含 ${labels.length} 个有效类别（超过 10 项），已跳过自动生成（未截断）；如需测量请手动添加并关联变量。`);
                }
                return;
            }
            const normalizedPair = dictVar.kind === "nominal"
                && labels.length === 2
                && labels.includes("是")
                && labels.includes("否");
            if (normalizedPair) {
                generated.push({
                    id,
                    type: "boolean",
                    section: role === "stratified" ? "background" : "main",
                    content: `请问您的「${displayLabel}」情况是否为“是”？`,
                });
            } else {
                generated.push({
                    id,
                    type: "single",
                    section: role === "stratified" ? "background" : "main",
                    content: `请问您的「${displayLabel}」属于以下哪一类别？`,
                    options: labels,
                });
            }
            return;
        }

        const rawCats = extractRawUniqueCategories(field, excelInfo);
        if (excelInfo?.columnValuesTruncated?.includes(field) || rawCats.length > STANDARD_MAX_CHOICE_OPTIONS) {
            notices.push(`字段「${field}」类别超过 10 个且尚未确认变量字典，已跳过自动生成（未截断）；请先在第 3 步确认变量字典或手动配置题目。`);
            return;
        }
        const normalizedPair = rawCats.length === 2 && rawCats.includes("是") && rawCats.includes("否");
        if (normalizedPair) {
            generated.push({
                id,
                type: "boolean",
                section: role === "stratified" ? "background" : "main",
                content: `请问您的「${field}」情况是否为“是”？`,
            });
        } else if (rawCats.length >= 2) {
            generated.push({
                id,
                type: "single",
                section: role === "stratified" ? "background" : "main",
                content: `请问您的「${field}」属于以下哪一类别？`,
                options: rawCats,
            });
        } else if (rawCats.length === 1) {
            notices.push(`字段「${field}」仅检测到 1 个有效类别，已跳过自动生成。`);
        } else {
            generated.push({
                id,
                type: "scale",
                section: "main",
                content: `请对「${field}」进行综合评分（1—5 分）：`,
                scaleMin: 1,
                scaleMax: 5,
                scaleMinLabel: "非常低",
                scaleMaxLabel: "非常高",
            });
        }
    };

    if (target?.field) pushQuestionForField(target.field, "target");
    for (const f of fieldMapping.numeric) pushQuestionForField(f, "numeric");
    for (const f of fieldMapping.stratified) pushQuestionForField(f, "stratified");
    for (const f of fieldMapping.others) pushQuestionForField(f, "others");

    const remainingSlots = Math.max(0, 30 - existingQuestions.length);
    return {
        generated: generated.slice(0, remainingSlots),
        notices,
    };
}

export function sanitizeFieldworkStrata(
    config: FieldworkSimulationConfig,
    allowedStrata: readonly string[],
): FieldworkSimulationConfig {
    if (config.stratumField && !allowedStrata.includes(config.stratumField)) {
        const { stratumField: _sf, stratumNonResponseRates: _sr, ...rest } = config;
        return {
            ...rest,
            preset: rest.preset === "stratum_differential" ? "balanced" : rest.preset,
        };
    }
    if (allowedStrata.length === 0 && config.preset === "stratum_differential") {
        const { stratumField: _sf, stratumNonResponseRates: _sr, ...rest } = config;
        return { ...rest, preset: "balanced" };
    }
    return config;
}
