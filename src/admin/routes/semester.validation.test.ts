import { expect, mock, test } from "bun:test";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { createMockDb } from "../../test-utils/mock-db";

function createJsonRequest(url: string, method: string, body?: unknown) {
    return new Request(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
}

test("semester create rejects names longer than 20 characters before touching the database", async () => {
    const { db, operations } = createMockDb();
    mock.module("../../db", () => ({ db }));

    const module = await import(`./management?semester-create-validation-test=${Math.random()}`);
    const response = await module.semesterRoutes.POST!(createJsonRequest(
        "https://example.com/api/admin/semesters",
        "POST",
        { name: "123456789012345678901" }
    ));
    const payload = await response.json() as any;

    expect(response.status).toBe(400);
    expect(payload).toEqual({
        success: false,
        error: {
            code: "VALIDATION_ERROR",
            message: "学期名称须为1-20个字符",
        },
    });
    expect(operations).toHaveLength(0);
});

test("semester update rejects names longer than 20 characters before touching the database", async () => {
    const { db, operations } = createMockDb();
    mock.module("../../db", () => ({ db }));

    const module = await import(`./semester?semester-update-validation-test=${Math.random()}`);
    const req = Object.assign(createJsonRequest(
        "https://example.com/api/admin/semesters/8/update",
        "PUT",
        { name: "123456789012345678901" }
    ), {
        params: { id: "8" },
    });
    const response = await module.semesterUpdateRoutes.PUT!(req);
    const payload = await response.json() as any;

    expect(response.status).toBe(400);
    expect(payload).toEqual({
        success: false,
        error: {
            code: "VALIDATION_ERROR",
            message: "学期名称不能超过20个字符",
        },
    });
    expect(operations).toHaveLength(0);
});

test("semester update explicitly advances updatedAt", async () => {
    const { db, operations } = createMockDb({ select: [[]] });
    mock.module("../../db", () => ({ db }));

    const module = await import(`./semester?semester-update-timestamp-test=${crypto.randomUUID()}`);
    const req = Object.assign(createJsonRequest(
        "https://example.com/api/admin/semesters/8/update",
        "PUT",
        { name: "2026 秋季" },
    ), {
        params: { id: "8" },
    });

    const response = await module.semesterUpdateRoutes.PUT!(req);

    expect(response.status).toBe(200);
    const update = operations.find((operation) => operation.kind === "update");
    expect(update?.set).toMatchObject({ name: "2026 秋季", updatedAt: expect.any(Date) });
});

test("semester update returns not found when the target row does not exist", async () => {
    const { db } = createMockDb({ select: [[]], update: [[]] });
    mock.module("../../db", () => ({ db }));

    const module = await import(`./semester?semester-update-not-found-test=${crypto.randomUUID()}`);
    const req = Object.assign(createJsonRequest(
        "https://example.com/api/admin/semesters/999999/update",
        "PUT",
        { name: "不存在学期" },
    ), {
        params: { id: "999999" },
    });

    const response = await module.semesterUpdateRoutes.PUT!(req);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
        success: false,
        error: { code: "NOT_FOUND", message: "学期不存在" },
    });
});

test("semester update returns 409 DUPLICATE_NAME under the transaction lock when name collides", async () => {
    const { db, operations } = createMockDb({ select: [[{ id: 3 }]] });
    mock.module("../../db", () => ({ db }));

    const module = await import(`./semester?semester-update-duplicate-test=${crypto.randomUUID()}`);
    const req = Object.assign(createJsonRequest(
        "https://example.com/api/admin/semesters/8/update",
        "PUT",
        { name: "2026 春季" },
    ), {
        params: { id: "8" },
    });

    const response = await module.semesterUpdateRoutes.PUT!(req);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
        success: false,
        error: { code: "DUPLICATE_NAME", message: "学期名称已存在" },
    });
    expect(operations[0]?.kind).toBe("transaction");
    expect(operations.some((op) => op.kind === "update")).toBe(false);
});

test("semester create normalizes full-width NFKC names before length, uniqueness check, and storage", async () => {
    // 1) Duplicate check uses normalized ASCII form "2026-2027-1" and returns 409 DUPLICATE_NAME
    {
        const { db, operations } = createMockDb({ select: [[{ id: 1 }]] });
        mock.module("../../db", () => ({ db }));
        const module = await import(`./management?semester-nfkc-dup=${crypto.randomUUID()}`);

        const response = await module.semesterRoutes.POST!(createJsonRequest(
            "https://example.com/api/admin/semesters",
            "POST",
            { name: "　２０２６－２０２７－１　" },
        ));
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ error: { code: "DUPLICATE_NAME" } });
        const selectOp = operations.find((op) => op.kind === "select");
        expect(new PgDialect().sqlToQuery(selectOp?.where as SQL).params).toEqual(["2026-2027-1"]);
        expect(operations.some((op) => op.kind === "insert")).toBe(false);
    }

    // 2) Unique full-width name is persisted in NFKC-normalized form
    {
        const { db, operations } = createMockDb({ select: [[]], insert: [[{ id: 9 }]] });
        mock.module("../../db", () => ({ db }));
        const module = await import(`./management?semester-nfkc-create=${crypto.randomUUID()}`);

        const response = await module.semesterRoutes.POST!(createJsonRequest(
            "https://example.com/api/admin/semesters",
            "POST",
            { name: "２０２６－２０２７－１" },
        ));
        expect(response.status).toBe(201);
        const insertOp = operations.find((op) => op.kind === "insert");
        expect(insertOp?.values).toMatchObject({ name: "2026-2027-1" });
    }

    // 3) NFKC expansion past 20 chars is rejected before querying DB
    {
        const { db, operations } = createMockDb();
        mock.module("../../db", () => ({ db }));
        const module = await import(`./management?semester-nfkc-len=${crypto.randomUUID()}`);

        const response = await module.semesterRoutes.POST!(createJsonRequest(
            "https://example.com/api/admin/semesters",
            "POST",
            { name: "㏑".repeat(11) }, // NFKC expands to "ln".repeat(11) => 22 chars
        ));
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
        expect(operations).toHaveLength(0);
    }
});

test("semester update normalizes full-width NFKC names before length, uniqueness check, and storage", async () => {
    // 1) Duplicate collision on normalized ASCII form
    {
        const { db, operations } = createMockDb({ select: [[{ id: 3 }]] });
        mock.module("../../db", () => ({ db }));
        const module = await import(`./semester?semester-update-nfkc-dup=${crypto.randomUUID()}`);
        const req = Object.assign(createJsonRequest(
            "https://example.com/api/admin/semesters/8/update",
            "PUT",
            { name: "２０２６－２０２７－１" },
        ), { params: { id: "8" } });

        const response = await module.semesterUpdateRoutes.PUT!(req);
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ error: { code: "DUPLICATE_NAME" } });
        const selectOp = operations.find((op) => op.kind === "select");
        expect(new PgDialect().sqlToQuery(selectOp?.where as SQL).params).toEqual(["2026-2027-1", 8]);
        expect(operations.some((op) => op.kind === "update")).toBe(false);
    }

    // 2) Unique rename stores NFKC-normalized form
    {
        const { db, operations } = createMockDb({ select: [[]] });
        mock.module("../../db", () => ({ db }));
        const module = await import(`./semester?semester-update-nfkc-ok=${crypto.randomUUID()}`);
        const req = Object.assign(createJsonRequest(
            "https://example.com/api/admin/semesters/8/update",
            "PUT",
            { name: "　２０２６－２０２７－２　" },
        ), { params: { id: "8" } });

        const response = await module.semesterUpdateRoutes.PUT!(req);
        expect(response.status).toBe(200);
        const updateOp = operations.find((op) => op.kind === "update");
        expect(updateOp?.set).toMatchObject({ name: "2026-2027-2" });
    }
});
