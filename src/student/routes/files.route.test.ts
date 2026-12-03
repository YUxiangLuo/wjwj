import { unlink } from "node:fs/promises";
import { expect, mock, test } from "bun:test";
import { readVariableSource } from "../../server/variable-source";
import { createStudentAuthModuleMock } from "../../test-utils/mock-auth-modules";
import { createMockDb } from "../../test-utils/mock-db";

function createRequest(url: string) {
    return new Request(url, { method: "GET" });
}

function withRouteParam(request: Request, id: string) {
    (request as Request & { params?: Record<string, string> }).params = { id };
    return request;
}

async function loadFilesRoutes(options: {
    select?: unknown[];
    authStudent?: Record<string, unknown>;
} = {}) {
    const { db } = createMockDb(options);

    mock.module("../../db", () => ({ db }));
    mock.module("./auth", () => createStudentAuthModuleMock({
        requireAuth: async () => ({
            student: {
                id: 11,
                classId: 7,
                name: "Alice",
                studentId: "20230001",
                status: 1,
                ...options.authStudent,
            },
            error: null,
            sessionExpiresAt: null,
        }),
    }));

    const module = await import(`./files?student-files-route-test=${Math.random()}`);
    return module;
}

test("attachment preview ignores a spoofed stored MIME and derives it from the filename", async () => {
    const filePath = `/storage/uploads/attachment-mime-${crypto.randomUUID()}.png`;
    const absolutePath = `${process.cwd()}${filePath}`;
    await Bun.write(absolutePath, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    try {
        const module = await loadFilesRoutes({
            select: [
                [{
                    id: 8,
                    topicId: 4,
                    fileName: "preview.png",
                    filePath,
                    fileType: "image/svg+xml",
                }],
                [{ id: 1 }],
            ],
        });
        const response = await module.attachmentDownloadRoutes.GET!(withRouteParam(
            createRequest("https://example.com/api/student/attachments/8/download?mode=preview"),
            "8",
        ));

        expect(response.status).toBe(200);
        expect(response.headers.get("Content-Type")).toBe("image/png");
        expect(response.headers.get("Content-Disposition")).toStartWith("inline;");
    } finally {
        await unlink(absolutePath).catch(() => undefined);
    }
});

test("export route hydrates compact sampling indices from the immutable population file", async () => {
    const populationPath = `/storage/compact-export-${crypto.randomUUID()}.csv`;
    const absolutePath = `${process.cwd()}${populationPath}`;
    await Bun.write(absolutePath, "id,city\n1,北京\n2,上海\n");

    try {
        const module = await loadFilesRoutes({
            select: [
                [{ id: 40 }],
                [{
                    excelFilePath: populationPath,
                    samplingResults: { simple: { completed: true, serverGenerated: true, seed: 1, sampleCount: 1, indices: [1] } },
                }],
            ],
        });
        const response = await module.exportRoutes.GET!(withRouteParam(
            createRequest("https://example.com/api/student/tasks/40/export?type=simple"),
            "40",
        ));
        expect(response.status).toBe(200);
        expect(await response.text()).toContain("上海");
    } finally {
        await unlink(absolutePath).catch(() => undefined);
    }
});

test("frozen exports reject changed or missing source bytes and recover after restoration", async () => {
    const path = `/storage/frozen-export-${crypto.randomUUID()}.csv`;
    const absolute = `${process.cwd()}${path}`;
    const original = "id,city\n1,北京\n2,上海\n";
    const hash = new Bun.CryptoHasher("sha256").update(original).digest("hex");
    try {
        for (const status of ["submitted", "graded"]) {
            for (const state of ["original", "changed", "missing", "restored"] as const) {
                if (state === "missing") await Bun.file(absolute).delete();
                else await Bun.write(absolute, state === "changed" ? original.replace("上海", "广州") : original);
                const module = await loadFilesRoutes({ select: [[{ id: 40 }], [{
                    status, excelFilePath: path,
                    submissionSnapshot: { populationFileSha256: hash },
                    samplingResults: { simple: { completed: true, serverGenerated: true, seed: 1, sampleCount: 1, indices: [1] } },
                }]] });
                const response = await module.exportRoutes.GET!(withRouteParam(
                    createRequest("https://example.com/api/student/tasks/40/export?type=simple"), "40",
                ));
                if (state === "changed" || state === "missing") {
                    expect(response.status).toBe(409);
                    expect(await response.json()).toMatchObject({ error: { code: "SOURCE_CONFLICT" } });
                } else {
                    expect(response.status).toBe(200);
                    expect(await response.text()).toContain("上海");
                }
            }
        }
    } finally { await Bun.file(absolute).delete().catch(() => undefined); }
});

test("compact export returns READ_FAILED when population storage is missing", async () => {
    const module = await loadFilesRoutes({
        select: [
            [{ id: 40 }],
            [{
                excelFilePath: `/storage/missing-${crypto.randomUUID()}.csv`,
                samplingResults: { simple: { completed: true, sampleCount: 1, indices: [0] } },
            }],
        ],
    });
    const originalConsoleError = console.error;
    console.error = () => undefined;
    try {
        const response = await module.exportRoutes.GET!(withRouteParam(
            createRequest("https://example.com/api/student/tasks/40/export?type=simple"),
            "40",
        ));
        expect(response.status).toBe(500);
        expect(await response.json()).toMatchObject({ error: { code: "READ_FAILED" } });
    } finally {
        console.error = originalConsoleError;
    }
});

test("export route reads serialized sampling results and returns csv", async () => {
    const module = await loadFilesRoutes({
        select: [
            [{ id: 40 }],
            [{
                samplingResults: JSON.stringify({
                    simple: { data: [{ id: 1, city: "北京" }] },
                    systematic: { data: [{ id: 2, city: "上海" }] },
                    stratified: { data: [{ id: 3, city: "广州" }] },
                }),
            }],
        ],
    });

    const request = withRouteParam(
        createRequest("https://example.com/api/student/tasks/40/export?type=all"),
        "40"
    );

    const response = await module.exportRoutes.GET!(request);
    expect([...new Uint8Array(await response.clone().arrayBuffer()).slice(0, 3)]).toEqual([239, 187, 191]);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/csv");
    expect(response.headers.get("Content-Disposition")).toContain("all_sampling.csv");
    expect(body).toContain("__wj_method");
    expect(body).toContain("simple");
    expect(body).toContain("systematic");
    expect(body).toContain("stratified");
    expect(body).toContain("北京");
    expect(body).toContain("上海");
    expect(body).toContain("广州");
});

test("export route prefers frozen submissionSnapshot samplingResults when experiment is submitted", async () => {
    const module = await loadFilesRoutes({
        select: [
            [{ id: 40 }],
            [{
                status: "submitted",
                samplingResults: { simple: { data: [{ id: 1, city: "可变草稿值" }] } },
                submissionSnapshot: {
                    samplingResults: { simple: { data: [{ id: 2, city: "冻结快照值" }] } },
                },
            }],
        ],
    });
    const response = await module.exportRoutes.GET!(withRouteParam(
        createRequest("https://example.com/api/student/tasks/40/export?type=simple"),
        "40",
    ));
    expect(response.status).toBe(200);
    const csv = await response.text();
    expect(csv).toContain("冻结快照值");
    expect(csv).not.toContain("可变草稿值");
});

test("attachment download returns identical 404 NOT_FOUND for missing and other-class attachments", async () => {
    const missingModule = await loadFilesRoutes({
        select: [[]],
    });
    const missingRes = await missingModule.attachmentDownloadRoutes.GET!(withRouteParam(
        createRequest("https://example.com/api/student/attachments/999/download"),
        "999",
    ));

    const otherClassModule = await loadFilesRoutes({
        select: [
            [{
                id: 8,
                topicId: 4,
                fileName: "secret.pdf",
                filePath: "/storage/uploads/secret.pdf",
                fileType: "application/pdf",
            }],
            [],
            [],
        ],
    });
    const otherClassRes = await otherClassModule.attachmentDownloadRoutes.GET!(withRouteParam(
        createRequest("https://example.com/api/student/attachments/8/download"),
        "8",
    ));

    expect(missingRes.status).toBe(404);
    expect(otherClassRes.status).toBe(404);
    expect(await otherClassRes.json()).toEqual(await missingRes.json());
});

test("export route rejects tampered or non-server-generated compact sampling indices with 409 REPLAY_MISMATCH", async () => {
    const populationPath = `/storage/tampered-export-${crypto.randomUUID()}.csv`;
    const absolutePath = `${process.cwd()}${populationPath}`;
    await Bun.write(absolutePath, "id,city\n1,北京\n2,上海\n");

    try {
        for (const forgedSection of [
            // seed 1 genuinely replays to [1] ("上海"); tampering in-range index to [0] must fail replay
            { completed: true, serverGenerated: true, seed: 1, sampleCount: 1, indices: [0] },
            // compact indices missing serverGenerated/seed must fail replay
            { completed: true, sampleCount: 1, indices: [1] },
        ]) {
            const module = await loadFilesRoutes({
                select: [
                    [{ id: 40 }],
                    [{
                        excelFilePath: populationPath,
                        samplingResults: { simple: forgedSection },
                    }],
                ],
            });
            const response = await module.exportRoutes.GET!(withRouteParam(
                createRequest("https://example.com/api/student/tasks/40/export?type=simple"),
                "40",
            ));
            expect(response.status).toBe(409);
            expect(await response.json()).toMatchObject({
                success: false,
                error: { code: "REPLAY_MISMATCH" },
            });
        }
    } finally {
        await unlink(absolutePath).catch(() => undefined);
    }
});

test("in-progress and rejected exports with confirmed dictionary reject same-length byte tamper with 409 SOURCE_CONFLICT and recover after restoration", async () => {
    const path = `/storage/inprogress-export-tamper-${crypto.randomUUID()}.csv`;
    const absolute = `${process.cwd()}${path}`;
    const original = "id,value,city\nU1,100,北京\nU2,200,上海\n";
    const tampered = original.replace("U1,100,北京", "U1,900,北京");
    expect(tampered.length).toBe(original.length);
    await Bun.write(absolute, original);

    const fieldMapping = { identifier: "id", numeric: ["value"], stratified: ["city"] };
    try {
        const source = await readVariableSource(path, fieldMapping);
        const variableDictionary = { source: source.source, revision: 1, variables: [] };

        for (const status of ["in_progress", "rejected"]) {
            for (const state of ["original", "tampered", "missing", "restored"] as const) {
                if (state === "missing") await Bun.file(absolute).delete();
                else await Bun.write(absolute, state === "tampered" ? tampered : original);

                const module = await loadFilesRoutes({
                    select: [
                        [{ id: 40 }],
                        [{
                            status,
                            excelFilePath: path,
                            fieldMapping,
                            variableDictionary,
                            variableRevision: 1,
                            samplingResults: {
                                simple: { completed: true, serverGenerated: true, seed: 1, sampleCount: 1, indices: [1] },
                            },
                        }],
                    ],
                });
                const response = await module.exportRoutes.GET!(withRouteParam(
                    createRequest("https://example.com/api/student/tasks/40/export?type=simple"),
                    "40",
                ));
                if (state === "tampered" || state === "missing") {
                    expect(response.status).toBe(409);
                    expect(await response.json()).toMatchObject({ error: { code: "SOURCE_CONFLICT" } });
                } else {
                    expect(response.status).toBe(200);
                    expect(await response.text()).toContain("上海");
                }
            }
        }
    } finally {
        await unlink(absolute).catch(() => undefined);
    }
});
