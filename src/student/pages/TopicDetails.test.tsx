import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { installDomGlobals } from "@/test-utils/dom";
import type { TaskDetail } from "../api-client";
import { TopicDetails } from "./TopicDetails";

const originalFetch = globalThis.fetch;
let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/student/task/12").restore;
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    restoreDom?.();
    restoreDom = null;
});

test("task details keep sampling requirements visible when a questionnaire template is attached", async () => {
    const task: TaskDetail = {
        id: 12,
        topicId: 7,
        name: "演示抽样任务",
        description: "<p>任务说明</p>",
        publishedAt: "2026-01-01T00:00:00.000Z",
        deadline: null,
        status: "not_started",
        currentStage: 0,
        populationSize: 100,
        attachments: [{
            id: 91,
            name: "调查问卷设计规范与模板.docx",
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            size: 1024,
        }],
        recommendQuestions: [],
        samplingPolicy: {
            version: 1,
            methods: { simple: "required", systematic: "optional", pps: "disabled", stratified: "optional" },
        },
    };
    globalThis.fetch = mock(async () => Response.json({ success: true, data: task })) as unknown as typeof fetch;

    const view = render(
        <MemoryRouter initialEntries={["/task/12"]}>
            <Routes>
                <Route path="/task/:taskId" element={<TopicDetails />} />
            </Routes>
        </MemoryRouter>,
    );

    await waitFor(() => expect(view.getByTestId("student-task-sampling-policy")).toBeTruthy());
    expect(view.getByText("正式轮抽样方法要求")).toBeTruthy();
    expect(view.getByText("PPS抽样")).toBeTruthy();
    expect(view.getByText("不适用")).toBeTruthy();
    expect(view.queryByTestId("student-task-built-in-questionnaire-resource")).toBeNull();
    expect(view.getAllByText("调查问卷设计规范与模板.docx")).toHaveLength(1);
});

test.each([
    { status: "in_progress", deadline: null, label: "继续实验" },
    { status: "rejected", deadline: null, label: "继续修改" },
    { status: "not_started", deadline: "2020-02-01T00:00:00.000Z", label: "开始实验" },
] as const)("compact task summary preserves the action and deadline gate for $status", async ({ status, deadline, label }) => {
    const task: TaskDetail = {
        id: 12, topicId: 7, name: "任务状态测试", description: "",
        publishedAt: "2020-01-01T00:00:00.000Z", deadline, status,
        currentStage: status === "not_started" ? 0 : 5,
        populationSize: 100, attachments: [], recommendQuestions: [],
    };
    globalThis.fetch = mock(async () => Response.json({ success: true, data: task })) as unknown as typeof fetch;
    const view = render(
        <MemoryRouter initialEntries={["/task/12"]}>
            <Routes><Route path="/task/:taskId" element={<TopicDetails />} /></Routes>
        </MemoryRouter>,
    );

    await waitFor(() => expect(view.getByTestId("student-task-action")).toBeTruthy());
    if (deadline) {
        expect((view.getByRole("button", { name: label }) as HTMLButtonElement).disabled).toBe(true);
        expect(view.getByText("任务已截止，无法继续操作")).toBeTruthy();
    } else {
        expect(view.getByRole("link", { name: label }).getAttribute("href")).toBe("/task/12/experiment");
        expect(view.queryByText("开始实验")).toBeNull();
    }
});

test.each(["submitted", "graded"] as const)("compact $status summary preserves result access and completed stages", async (status) => {
    const task: TaskDetail = {
        id: 12, topicId: 7, name: "已完成任务", description: "<p>完整说明仍可阅读</p>",
        publishedAt: "2020-01-01T00:00:00.000Z", deadline: "2020-02-01T00:00:00.000Z", status,
        currentStage: 5, populationSize: 100, attachments: [], recommendQuestions: [], score: 87,
    };
    globalThis.fetch = mock(async () => Response.json({ success: true, data: task })) as unknown as typeof fetch;
    const view = render(<MemoryRouter initialEntries={["/task/12"]}><Routes>
        <Route path="/task/:taskId" element={<TopicDetails />} />
    </Routes></MemoryRouter>);
    const action = await view.findByTestId("student-task-action");
    expect(action.querySelector("a")?.getAttribute("href")).toBe("/task/12/result");
    expect(view.getByRole("list", { name: "实验进度概览" }).querySelectorAll("li")).toHaveLength(5);
    expect(view.queryByText("任务已截止，无法继续操作")).toBeNull();
    expect(view.getByText("完整说明仍可阅读")).toBeTruthy();
    if (status === "graded") expect(view.getByText("实验成绩：87")).toBeTruthy();
});

test("rejected task details surface actionable instructions and link to frozen submission snapshot", async () => {
    const task: TaskDetail = {
        id: 12,
        topicId: 7,
        name: "退回重调任务",
        description: "<p>任务说明</p>",
        publishedAt: "2020-01-01T00:00:00.000Z",
        deadline: null,
        status: "rejected",
        currentStage: 5,
        rejectReason: "请区分分析单位与观测单位",
        populationSize: 96,
        attachments: [],
        recommendQuestions: [],
    };
    globalThis.fetch = mock(async () => Response.json({ success: true, data: task })) as unknown as typeof fetch;
    const view = render(
        <MemoryRouter initialEntries={["/task/12"]}>
            <Routes><Route path="/task/:taskId" element={<TopicDetails />} /></Routes>
        </MemoryRouter>,
    );
    const banner = await view.findByTestId("student-task-rejection-banner");
    expect(banner.textContent).toContain("请区分分析单位与观测单位");
    expect(view.getByRole("link", { name: "查看上次提交快照" }).getAttribute("href")).toBe("/task/12/result");
    // UX-25: no redundant stacked "返回实验大厅" back link and prose blocks capped at max-w-3xl
    expect(view.queryByRole("link", { name: /返回实验大厅/ })).toBeNull();
    const proseEl = view.container.querySelector(".prose");
    expect(proseEl?.className).toContain("max-w-3xl");
});

test("Phase P2: TopicDetails elevates hero action panel and uses borderless filled cards for study contract and passive metadata without double-boxing", async () => {
    const task: TaskDetail = {
        id: 12,
        topicId: 1,
        name: "茶饮新品定价调研",
        description: "<p>任务说明</p>",
        publishedAt: "2026-01-01T00:00:00.000Z",
        deadline: null,
        status: "in_progress",
        currentStage: 3,
        activeWaveNumber: 2,
        populationSize: 240,
        attachments: [],
        recommendQuestions: [],
        studyContract: {
            inferred: false,
            contract: {
                version: 1,
                businessDecision: "评估新品单杯最高支付意愿并制定分层优惠策略",
                researchQuestion: "会员最高支付意愿均值是多少？",
                targetPopulation: "240 名注册茶饮会员",
                unitOfAnalysis: "一名注册会员",
                target: { kind: "mean", field: "最高支付意愿" },
            },
        },
    };
    globalThis.fetch = mock(async () => Response.json({ success: true, data: task })) as unknown as typeof fetch;

    const view = render(
        <MemoryRouter initialEntries={["/task/12"]}>
            <Routes><Route path="/task/:taskId" element={<TopicDetails />} /></Routes>
        </MemoryRouter>,
    );

    const heroCard = await view.findByTestId("student-task-hero-card");
    expect(heroCard.getAttribute("data-variant")).toBe("elevated");

    const contractSection = view.getByTestId("student-task-study-contract");
    expect(contractSection.className).not.toContain("bg-card");
    const filledContractCards = contractSection.querySelectorAll('[data-slot="card"][data-variant="filled"]');
    expect(filledContractCards).toHaveLength(3);

    expect(view.getByTestId("student-task-reference-card").getAttribute("data-variant")).toBe("filled");

    const stepperItems = [...view.getByRole("list", { name: "实验进度概览" }).querySelectorAll("li")];
    expect(stepperItems.map((el) => el.getAttribute("data-stage-state"))).toEqual([
        "completed",
        "completed",
        "active",
        "locked",
        "locked",
    ]);
    expect(stepperItems[0]!.className).toContain("bg-success-muted");
    expect(stepperItems[2]!.className).toContain("bg-primary-container");
    expect(stepperItems[4]!.className).toContain("bg-surface-container");
});
