import { afterEach, expect, mock, test } from "bun:test";
import { experimentApi } from "./api-client";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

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
