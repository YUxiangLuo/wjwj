import { expect, mock, test } from "bun:test";
import { createMockDb } from "../../test-utils/mock-db";

async function load(select: unknown[] = []) {
    const { db, operations } = createMockDb({ select });
    mock.module("../../db", () => ({ db }));
    const module = await import(`./task-service.ts?safe-int=${crypto.randomUUID()}`);
    return { module, operations };
}

test("publishTopicTasks rejects unsafe integer topicId and classIds before touching the database", async () => {
    for (const input of [
        { teacherId: 9, topicId: 1e20, classIds: [101] },
        { teacherId: 9, topicId: Number.MAX_SAFE_INTEGER + 1, classIds: [101] },
        { teacherId: 9, topicId: 12, classIds: [1e20] },
        { teacherId: 9, topicId: 12, classIds: [101, Number.MAX_SAFE_INTEGER + 1] },
    ]) {
        const { module, operations } = await load();
        const result = await module.publishTopicTasks(input);
        expect(result).toMatchObject({
            ok: false,
            code: "VALIDATION_ERROR",
            status: 400,
        });
        expect(operations).toHaveLength(0);
    }
});
