import { afterAll, expect, test } from "bun:test";
import { readVariableSource } from "../../server/variable-source";
import {
    computeVariableSourceFingerprint,
    getDictionarySourceConflict,
    getSubmissionSourceConflict,
    matchesDictionarySource,
    matchesSnapshotFile,
} from "./submission-source";

const createdFiles: string[] = [];

async function writeTempCsv(contents: string) {
    const path = `/storage/test/submission-source-${crypto.randomUUID()}.csv`;
    const absolute = `${process.cwd()}${path}`;
    await Bun.write(absolute, contents);
    createdFiles.push(absolute);
    return { path, absolute };
}

afterAll(async () => {
    for (const absolute of createdFiles) {
        await Bun.file(absolute).delete().catch(() => undefined);
    }
});

test("computeVariableSourceFingerprint matches readVariableSource and detects 1-byte same-length tamper", async () => {
    const original = "id,value,group\nU1,100,A\nU2,200,B\nU3,300,A\n";
    const tampered = original.replace("U1,100,A", "U1,900,A");
    expect(tampered.length).toBe(original.length);

    const { path, absolute } = await writeTempCsv(original);
    const mapping = {
        identifier: "id",
        numeric: ["value"],
        stratified: ["group"],
        others: [],
        studyContract: {
            version: 1,
            researchQuestion: "初始问题",
            targetPopulation: "总体",
            unitOfAnalysis: "单位",
            target: { kind: "mean", field: "value" },
        },
    };
    const sourceInfo = await readVariableSource(path, mapping);

    expect(computeVariableSourceFingerprint(sourceInfo.fileHash, mapping)).toBe(sourceInfo.source);
    expect(await matchesDictionarySource(path, mapping, sourceInfo.source)).toBe(true);
    // Research prose edits and key reordering must not change fingerprint
    expect(await matchesDictionarySource(path, {
        stratified: ["group"],
        numeric: ["value"],
        identifier: "id",
        studyContract: { ...mapping.studyContract, researchQuestion: "修改后的研究说明" },
    }, sourceInfo.source)).toBe(true);

    // Same-length 1-byte tamper must fail closed
    await Bun.write(absolute, tampered);
    expect(await matchesDictionarySource(path, mapping, sourceInfo.source)).toBe(false);
    const conflict = await getDictionarySourceConflict({
        excelFilePath: path,
        fieldMapping: mapping,
        variableDictionary: { source: sourceInfo.source, revision: 1, variables: [] },
        variableRevision: 1,
    });
    expect(conflict).toMatchObject({ ok: false, code: "SOURCE_CONFLICT" });

    // Restore original bytes -> passes again
    await Bun.write(absolute, original);
    expect(await getDictionarySourceConflict({
        excelFilePath: path,
        fieldMapping: mapping,
        variableDictionary: { source: sourceInfo.source, revision: 1, variables: [] },
        variableRevision: 1,
    })).toBeNull();
});

test("getDictionarySourceConflict fails closed on revision mismatch, invalid source hash, or missing file", async () => {
    const original = "id,value\nU1,100\nU2,200\n";
    const { path, absolute } = await writeTempCsv(original);
    const mapping = { identifier: "id", numeric: ["value"] };
    const sourceInfo = await readVariableSource(path, mapping);

    // Revision mismatch
    expect(await getDictionarySourceConflict({
        excelFilePath: path,
        fieldMapping: mapping,
        variableDictionary: { source: sourceInfo.source, revision: 1, variables: [] },
        variableRevision: 2,
    })).toMatchObject({ ok: false, code: "SOURCE_CONFLICT" });

    // Non-SHA256 / mutated source
    expect(await getDictionarySourceConflict({
        excelFilePath: path,
        fieldMapping: mapping,
        variableDictionary: { source: "mutated", revision: 1, variables: [] },
        variableRevision: 1,
    })).toMatchObject({ ok: false, code: "SOURCE_CONFLICT" });

    // Missing file on disk
    await Bun.file(absolute).delete();
    expect(await getDictionarySourceConflict({
        excelFilePath: path,
        fieldMapping: mapping,
        variableDictionary: { source: sourceInfo.source, revision: 1, variables: [] },
        variableRevision: 1,
    })).toMatchObject({ ok: false, code: "SOURCE_CONFLICT" });

    // No dictionary -> no conflict
    expect(await getDictionarySourceConflict({
        excelFilePath: path,
        fieldMapping: mapping,
        variableDictionary: null,
        variableRevision: 0,
    })).toBeNull();
});

test("getSubmissionSourceConflict validates confirmed dictionary for editable experiments and snapshot hash for frozen experiments", async () => {
    const original = "id,value\nU1,100\nU2,200\n";
    const tampered = "id,value\nU1,900\nU2,200\n";
    const { path, absolute } = await writeTempCsv(original);
    const mapping = { identifier: "id", numeric: ["value"] };
    const sourceInfo = await readVariableSource(path, mapping);
    expect(await matchesSnapshotFile(path, sourceInfo.fileHash)).toBe(true);

    const topicSource = {
        fieldMapping: mapping,
        variableDictionary: { source: sourceInfo.source, revision: 1, variables: [] },
        variableRevision: 1,
    };

    // In-progress and rejected match original, reject tampered
    for (const status of ["in_progress", "rejected"]) {
        await Bun.write(absolute, original);
        expect(await getSubmissionSourceConflict({ status, submissionSnapshot: null }, path, topicSource)).toBeNull();

        await Bun.write(absolute, tampered);
        expect(await getSubmissionSourceConflict({ status, submissionSnapshot: null }, path, topicSource))
            .toMatchObject({ ok: false, code: "SOURCE_CONFLICT" });
    }

    // Submitted and graded rely strictly on submissionSnapshot.populationFileSha256 (even if topic dictionary mutated)
    await Bun.write(absolute, original);
    const mutatedTopicSource = {
        fieldMapping: mapping,
        variableDictionary: { source: "mutated", revision: 99, variables: [] },
        variableRevision: 99,
    };
    for (const status of ["submitted", "graded"]) {
        expect(await getSubmissionSourceConflict(
            { status, submissionSnapshot: { populationFileSha256: sourceInfo.fileHash } },
            path,
            mutatedTopicSource,
        )).toBeNull();
    }

    await Bun.write(absolute, tampered);
    for (const status of ["submitted", "graded"]) {
        expect(await getSubmissionSourceConflict(
            { status, submissionSnapshot: { populationFileSha256: sourceInfo.fileHash } },
            path,
            topicSource,
        )).toMatchObject({ ok: false, code: "SOURCE_CONFLICT" });
    }
});
