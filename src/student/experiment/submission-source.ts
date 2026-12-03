import { ExperimentStatus } from "../../domain/experiment/status";
import { resolveStoragePath } from "../../server/storage-files";
import { canonicalJson } from "../../server/variable-source";
import { parseStoredJson } from "./serialization";

export interface SourceConflict {
    ok: false;
    code: "SOURCE_CONFLICT";
    message: string;
}

export interface TopicSourceContext {
    excelFilePath?: string | null;
    fieldMapping?: unknown;
    variableDictionary?: unknown;
    variableRevision?: number | null;
}

export async function matchesSnapshotFile(path: string | null, expected: unknown) {
    if (!path || typeof expected !== "string" || !/^[a-f0-9]{64}$/.test(expected)) return false;
    try {
        const bytes = await Bun.file(resolveStoragePath(path)).arrayBuffer();
        return new Bun.CryptoHasher("sha256").update(bytes).digest("hex") === expected;
    } catch {
        return false;
    }
}

export function computeVariableSourceFingerprint(fileHash: string, fieldMapping: unknown): string {
    const mapping = parseStoredJson<Record<string, unknown>>(fieldMapping);
    // Exclude research prose; include only roles and the primary target's interpretation
    // to match src/server/variable-source.ts.
    const interpretation = mapping ? {
        identifier: mapping.identifier,
        numeric: Array.isArray(mapping.numeric) ? [...mapping.numeric].sort() : [],
        stratified: Array.isArray(mapping.stratified) ? [...mapping.stratified].sort() : [],
        others: Array.isArray(mapping.others) ? [...mapping.others].sort() : [],
        target: (mapping.studyContract as Record<string, unknown> | undefined)?.target ?? mapping.analysisTarget,
    } : null;
    return new Bun.CryptoHasher("sha256").update(fileHash + canonicalJson(interpretation)).digest("hex");
}

export async function matchesDictionarySource(
    path: string | null | undefined,
    fieldMapping: unknown,
    expectedSource: unknown,
): Promise<boolean> {
    if (!path || typeof expectedSource !== "string" || !/^[a-f0-9]{64}$/.test(expectedSource)) return false;
    try {
        const bytes = await Bun.file(resolveStoragePath(path)).arrayBuffer();
        const fileHash = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
        return computeVariableSourceFingerprint(fileHash, fieldMapping) === expectedSource;
    } catch {
        return false;
    }
}

export async function getDictionarySourceConflict(
    topicSource: TopicSourceContext | null | undefined,
): Promise<SourceConflict | null> {
    const dictionary = parseStoredJson<{ source?: unknown; revision?: unknown }>(topicSource?.variableDictionary);
    if (!dictionary) return null;
    if (
        typeof topicSource?.variableRevision === "number"
        && dictionary.revision !== topicSource.variableRevision
    ) {
        return {
            ok: false as const,
            code: "SOURCE_CONFLICT",
            message: "总体数据文件或变量字典来源已变化，请联系教师",
        };
    }
    if (await matchesDictionarySource(topicSource?.excelFilePath ?? null, topicSource?.fieldMapping, dictionary.source)) {
        return null;
    }
    return {
        ok: false as const,
        code: "SOURCE_CONFLICT",
        message: "总体数据文件已变化，与已确认变量字典不一致，请联系教师",
    };
}

// Editable work may retain an earlier submission snapshot after rejection.
export async function getSubmissionSourceConflict(
    record: { status: string; submissionSnapshot: unknown },
    path: string | null,
    topicSource?: Omit<TopicSourceContext, "excelFilePath"> | null,
): Promise<SourceConflict | null> {
    if (record.status === ExperimentStatus.SUBMITTED || record.status === ExperimentStatus.GRADED) {
        const snapshot = parseStoredJson<{ populationFileSha256?: unknown }>(record.submissionSnapshot);
        if (await matchesSnapshotFile(path, snapshot?.populationFileSha256)) return null;
        return {
            ok: false as const,
            code: "SOURCE_CONFLICT",
            message: "提交时总体文件已变化，无法恢复冻结样本",
        };
    }
    if (topicSource?.variableDictionary) {
        return getDictionarySourceConflict({
            excelFilePath: path,
            fieldMapping: topicSource.fieldMapping,
            variableDictionary: topicSource.variableDictionary,
            variableRevision: topicSource.variableRevision,
        });
    }
    return null;
}
