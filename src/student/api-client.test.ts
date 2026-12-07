import { afterEach, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";
import { analysesApi, announcementsApi, experimentApi, meApi, tasksApi, variablesApi } from "./api-client";

const originalFetch = globalThis.fetch;
let restoreDom: (() => void) | null = null;
afterEach(() => {
    globalThis.fetch = originalFetch;
    restoreDom?.();
    restoreDom = null;
});

test("getStats returns a busy response without automatic retries", async () => {
    const calls = mock(async () => Response.json({ success: false, error: { code: "STATS_BUSY", message: "busy" } }, { status: 503 }));
    globalThis.fetch = calls as unknown as typeof fetch;
    const response = await experimentApi.getStats(3);
    expect(response.success).toBe(false);
    expect(response.error?.code).toBe("STATS_BUSY");
    expect(calls).toHaveBeenCalledTimes(1);
});

test("getStats does not fetch when its caller has already cancelled", async () => {
    const calls = mock(async () => Response.json({ success: true, data: { stats: {} } }));
    globalThis.fetch = calls as unknown as typeof fetch;
    const controller = new AbortController();
    controller.abort();
    expect((await experimentApi.getStats(3, controller.signal)).success).toBe(false);
    expect(calls).not.toHaveBeenCalled();
});

test("executeSampling sends observedVersion in the POST JSON body", async () => {
    const calls = mock(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({
        success: true,
        data: { success: true, result: { completed: true, sampleCount: 30 } },
    }));
    globalThis.fetch = calls as unknown as typeof fetch;

    const response = await experimentApi.executeSampling(7, 4, "simple", { sampleSize: 30, seed: 42 });
    expect(response.success).toBe(true);
    expect(calls).toHaveBeenCalledTimes(1);
    const [url, init] = calls.mock.calls[0]!;
    expect(String(url)).toBe("/api/student/tasks/7/sampling");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
        observedVersion: 4,
        method: "simple",
        params: { sampleSize: 30, seed: 42 },
    });
});

test("F-01 singleton student api-client pins X-Expected-User-Id across variablesApi and analysesApi after meApi.get()", async () => {
    restoreDom = installDomGlobals("http://localhost/student/task/9/experiment").restore;
    globalThis.fetch = mock(async () => Response.json({
        success: true,
        data: { id: 42, studentId: "S042", name: "测试学生", classId: 1 },
    })) as unknown as typeof fetch;

    const meRes = await meApi.get();
    expect(meRes.success).toBe(true);

    const captured: Array<{ url: string; method: string; expectedUserId: string | null }> = [];
    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        captured.push({
            url: String(input),
            method: init?.method ?? "GET",
            expectedUserId: headers.get("X-Expected-User-Id"),
        });
        return Response.json({ success: true, data: {} });
    }) as unknown as typeof fetch;

    await variablesApi.get(9);
    await analysesApi.list(9);
    await analysesApi.create(9, {
        requestId: "req-singleton-0042",
        observedVersion: 2,
        config: {
            question: "验证单例会话锁定请求头",
            method: "simple",
            field: "spend",
            weighted: false,
        },
    });
    await tasksApi.list();
    await announcementsApi.list();

    expect(captured).toEqual([
        { url: "/api/student/tasks/9/variables", method: "GET", expectedUserId: "42" },
        { url: "/api/student/tasks/9/analyses", method: "GET", expectedUserId: "42" },
        { url: "/api/student/tasks/9/analyses", method: "POST", expectedUserId: "42" },
        { url: "/api/student/tasks", method: "GET", expectedUserId: "42" },
        { url: "/api/student/announcements", method: "GET", expectedUserId: "42" },
    ]);
});
