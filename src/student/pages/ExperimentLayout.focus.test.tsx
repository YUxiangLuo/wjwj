import { afterEach, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrapDom = installDomGlobals("http://localhost/student/task/1/experiment");
const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { MemoryRouter, Route, Routes } = await import("react-router-dom");

mock.module("@/components/RichTextEditor", () => ({
    RichTextEditor: ({ value, editorTestId }: { value: string; editorTestId?: string }) => (
        <div data-testid={editorTestId} dangerouslySetInnerHTML={{ __html: value }} />
    ),
}));

const { ExperimentLayout } = await import("./ExperimentLayout");
bootstrapDom.restore();

const originalFetch = globalThis.fetch;
let dom: ReturnType<typeof installDomGlobals> | null = null;

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    dom?.restore();
    dom = null;
});

test("canceling stage reopen after inspect-dialog handoff restores focus to the completed stage pill button", async () => {
    dom = installDomGlobals("http://localhost/student/task/1/experiment");
    globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/tasks/1/experiment")) {
            return Response.json({
                success: true,
                data: {
                    id: 100,
                    taskId: 1,
                    version: 5,
                    currentStage: 5,
                    activeWaveNumber: 2,
                    status: "in_progress",
                    questionnaire: { title: "测试问卷", welcomeText: "欢迎语", endingText: "结束语", questions: [] },
                    reportContent: "<p>草稿内容</p>",
                    samplingResults: {},
                    populationSize: 1000,
                    stage1CompletedAt: "2026-03-01T00:00:00Z",
                    stage2CompletedAt: "2026-03-01T00:00:00Z",
                    stage3CompletedAt: "2026-03-01T00:00:00Z",
                    stage4CompletedAt: "2026-03-01T00:00:00Z",
                    stage5CompletedAt: null,
                },
            });
        }
        if (url.endsWith("/tasks/1")) {
            return Response.json({
                success: true,
                data: {
                    id: 1,
                    topicId: 3,
                    name: "焦点回归实验",
                    status: "in_progress",
                    currentStage: 5,
                    publishedAt: "2026-03-01T00:00:00Z",
                    deadline: "2099-03-01T00:00:00Z",
                    populationSize: 1000,
                    attachments: [],
                    recommendQuestions: [],
                },
            });
        }
        if (url.endsWith("/analysis-metrics")) {
            return Response.json({ success: true, data: { numericFields: [], categoricalFields: [], numeric: {}, categorical: {} } });
        }
        if (url.endsWith("/variables")) {
            return Response.json({ success: true, data: { dictionary: null } });
        }
        throw new Error(`Unexpected request: ${url}`);
    }) as typeof fetch;

    const view = render(
        <MemoryRouter initialEntries={["/task/1/experiment"]}>
            <Routes>
                <Route path="/task/:taskId/experiment" element={<ExperimentLayout />} />
            </Routes>
        </MemoryRouter>,
    );

    const stage1Btn = await waitFor(() => view.getByRole("button", { name: /查看已完成阶段 1/ }));
    stage1Btn.focus();
    fireEvent.click(stage1Btn);

    // UX-06: Inspect dialog scroll container is keyboard-focusable with accessible name & focus ring
    const inspectScroll = await view.findByTestId("student-stage-inspect-scroll");
    expect(inspectScroll.getAttribute("tabindex")).toBe("0");
    expect(inspectScroll.getAttribute("aria-label")).toContain("商业问卷设计");
    expect(inspectScroll.className).toContain("focus-visible:ring-2");
    inspectScroll.focus();
    expect(document.activeElement === inspectScroll).toBe(true);

    const reopenTrigger = await view.findByRole("button", { name: "重新编辑此阶段" });
    reopenTrigger.focus();
    fireEvent.click(reopenTrigger);

    await view.findByRole("alertdialog");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    await waitFor(() => expect(view.queryByRole("alertdialog") === null).toBe(true));
    await waitFor(() => expect(document.activeElement === stage1Btn).toBe(true));
});

test("Phase P2: ExperimentLayout differentiates completed/active/locked stepper pills, Wave 1 vs Wave 2+ badges, and primary-accented study contract banner", async () => {
    dom = installDomGlobals("http://localhost/student/task/1/experiment");
    const renderWithWave = async (activeWaveNumber: number, currentStage: number) => {
        globalThis.fetch = (async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.endsWith("/tasks/1/experiment")) {
                return Response.json({
                    success: true,
                    data: {
                        id: 101,
                        taskId: 1,
                        version: 3,
                        currentStage,
                        activeWaveNumber,
                        status: "in_progress",
                        questionnaire: { title: "测试问卷", welcomeText: "欢迎语", endingText: "结束语", questions: [] },
                        reportContent: "<p>草稿内容</p>",
                        samplingResults: {},
                        populationSize: 240,
                        stage1CompletedAt: currentStage > 1 ? "2026-03-01T00:00:00Z" : null,
                        stage2CompletedAt: currentStage > 2 ? "2026-03-01T00:00:00Z" : null,
                        stage3CompletedAt: currentStage > 3 ? "2026-03-01T00:00:00Z" : null,
                        stage4CompletedAt: currentStage > 4 ? "2026-03-01T00:00:00Z" : null,
                        stage5CompletedAt: null,
                    },
                });
            }
            if (url.endsWith("/tasks/1")) {
                return Response.json({
                    success: true,
                    data: {
                        id: 1,
                        topicId: 1,
                        name: "茶饮新品定价调研",
                        status: "in_progress",
                        currentStage,
                        publishedAt: "2026-03-01T00:00:00Z",
                        deadline: "2099-03-01T00:00:00Z",
                        populationSize: 240,
                        attachments: [],
                        recommendQuestions: [],
                    },
                });
            }
            if (url.endsWith("/variables")) return Response.json({ success: true, data: { dictionary: null } });
            if (url.endsWith("/analysis-metrics")) return Response.json({ success: true, data: { numericFields: [], categoricalFields: [], numeric: {}, categorical: {} } });
            return Response.json({ success: true, data: {} });
        }) as typeof fetch;

        return render(
            <MemoryRouter initialEntries={["/task/1/experiment"]}>
                <Routes><Route path="/task/:taskId/experiment" element={<ExperimentLayout />} /></Routes>
            </MemoryRouter>,
        );
    };

    // Wave 1 (Stage 3): completed stages 1-2 green, active stage 3 primary-container, locked 4-5 muted surface-container, wave badge = info
    const wave1View = await renderWithWave(1, 3);
    const wave1Badge = await wave1View.findByTestId("student-experiment-wave-badge");
    expect(wave1Badge.getAttribute("data-intent")).toBe("info");
    expect(wave1Badge.textContent).toContain("首轮试投轮");

    const stageButtons = [...wave1View.getByTestId("student-experiment-stages").querySelectorAll("button")];
    expect(stageButtons.map((btn) => btn.getAttribute("data-stage-state"))).toEqual([
        "completed",
        "completed",
        "active",
        "locked",
        "locked",
    ]);
    expect(stageButtons[0]!.className).toContain("bg-success-muted");
    expect(stageButtons[0]!.className).toContain("text-success");
    expect(stageButtons[2]!.className).toContain("bg-primary-container");
    expect(stageButtons[2]!.className).toContain("font-semibold");
    expect(stageButtons[4]!.className).toContain("bg-surface-container");

    const studyContext = wave1View.getByTestId("student-study-context");
    expect(studyContext.className).toContain("border-l-[3px]");
    expect(studyContext.className).toContain("border-l-primary");
    expect(studyContext.className).toContain("bg-primary-muted");
    wave1View.unmount();

    // Wave 2 (Stage 5): wave badge switches to auxiliary
    const wave2View = await renderWithWave(2, 5);
    const wave2Badge = await wave2View.findByTestId("student-experiment-wave-badge");
    expect(wave2Badge.getAttribute("data-intent")).toBe("auxiliary");
    expect(wave2Badge.textContent).toContain("正式调优轮");
});
