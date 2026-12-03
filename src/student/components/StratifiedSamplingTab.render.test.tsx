import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrapDom = installDomGlobals("http://localhost/student");
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { StratifiedSamplingTab } = await import("./StratifiedSamplingTab");
bootstrapDom.restore();

const originalFetch = globalThis.fetch;
let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/student").restore;
});

afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    restoreDom?.();
    restoreDom = null;
});

describe("StratifiedSamplingTab initialResult synchronization", () => {
    const baseProps = {
        n: 10,
        N: 60,
        taskId: 1,
        observedVersion: 7,
        populationStats: { 会员等级: { 普通: 30, 黑金: 30 } },
        numericFields: [],
        analysisTarget: null,
        stratumNumericStats: {},
        executing: null,
        setExecuting: () => undefined,
        onResult: () => undefined,
        onAnimate: () => undefined,
        buildSavePayload: () => undefined,
        executionTime: null,
        setExecutionTime: () => undefined,
        refreshRequired: false,
        onRefreshRequired: () => undefined,
    };

    test("resets rendered completion state when initialResult transitions from completed to null", () => {
        const completedResult = {
            completed: true,
            stratifyBy: "会员等级",
            layers: [
                { name: "普通", count: 30, ratio: 50, sampleCount: 5 },
                { name: "黑金", count: 30, ratio: 50, sampleCount: 5 },
            ],
            sampleCount: 10,
            data: [{ 会员编号: "M001", 会员等级: "普通" }],
        };

        const view = render(<StratifiedSamplingTab {...baseProps} initialResult={completedResult} />);
        expect(view.queryByTestId("student-sampling-stratified-rerun") !== null).toBe(true);
        expect(view.queryByTestId("student-sampling-stratified-run") === null).toBe(true);

        view.rerender(<StratifiedSamplingTab {...baseProps} initialResult={null} />);
        expect(view.queryByTestId("student-sampling-stratified-rerun") === null).toBe(true);
        expect(view.queryByTestId("student-sampling-stratified-run") !== null).toBe(true);
    });

    test("sends observedVersion in POST /sampling, invokes onRefreshRequired on VERSION_CONFLICT, and honors disabled prop", async () => {
        const fetchMock = mock(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json(
            { success: false, error: { code: "VERSION_CONFLICT", message: "版本冲突" } },
            { status: 409 },
        ));
        globalThis.fetch = fetchMock as unknown as typeof fetch;
        const onRefreshRequired = mock(() => undefined);

        const view = render(
            <StratifiedSamplingTab
                {...baseProps}
                initialResult={null}
                onRefreshRequired={onRefreshRequired}
            />,
        );

        const runBtn = await waitFor(() => {
            const btn = view.getByTestId("student-sampling-stratified-run") as HTMLButtonElement;
            expect(btn.disabled).toBe(false);
            return btn;
        });

        await act(async () => {
            fireEvent.click(runBtn);
        });

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(String(url)).toBe("/api/student/tasks/1/sampling");
        expect(JSON.parse(String(init?.body))).toMatchObject({
            observedVersion: 7,
            method: "stratified",
            params: { stratifyBy: "会员等级" },
        });
        expect(onRefreshRequired).toHaveBeenCalledTimes(1);

        // Disabled prop prevents execution (e.g. Stage 2 unsaved plan edits)
        view.rerender(
            <StratifiedSamplingTab
                {...baseProps}
                initialResult={null}
                onRefreshRequired={onRefreshRequired}
                disabled={true}
            />,
        );
        expect((view.getByTestId("student-sampling-stratified-run") as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(view.getByTestId("student-sampling-stratified-run"));
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
