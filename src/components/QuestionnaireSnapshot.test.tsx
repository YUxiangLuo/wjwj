import { afterEach, beforeEach, expect, test } from "bun:test";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";
import type { QuestionnaireData } from "@/lib/questionnaire-types";

const bootstrapDom = installDomGlobals();
const { cleanup, render } = await import("@testing-library/react");
const { QuestionnaireSnapshot } = await import("./QuestionnaireSnapshot");
bootstrapDom.restore();

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/teacher/grading/1").restore;
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

test("renders empty fallback when questionnaire is null or has no questions", () => {
    const empty = render(<QuestionnaireSnapshot questionnaire={null} emptyText="尚未提交问卷" />);
    expect(empty.getByText("尚未提交问卷")).toBeTruthy();
    empty.unmount();

    const noQuestions = render(
        <QuestionnaireSnapshot
            questionnaire={{
                title: "茶饮消费问卷",
                welcomeText: "",
                endingText: "",
                questions: [],
            }}
        />,
    );
    expect(noQuestions.getByText("茶饮消费问卷")).toBeTruthy();
    expect(noQuestions.getByText("暂无题目")).toBeTruthy();
});

test("renders question badges with elevated surface-container-lowest contrast against bg-muted cards", async () => {
    const questionnaire: QuestionnaireData = {
        title: "茶饮新品支付意愿调查",
        welcomeText: "<p>感谢参与本次匿名调查。</p>",
        endingText: "<p>问卷结束，祝您生活愉快。</p>",
        questions: [
            {
                id: "q1",
                type: "single",
                section: "background",
                content: "您的会员等级是？",
                options: ["普通会员", "银卡会员", "黑金会员"],
            },
            {
                id: "q2",
                type: "scale",
                section: "main",
                content: "您对门店小程序点单体验的满意度？",
                scaleMin: 1,
                scaleMax: 5,
                scaleMinLabel: "非常不满意",
                scaleMaxLabel: "非常满意",
            },
            {
                id: "q3",
                type: "multiple",
                section: "main",
                content: "您常购买的饮品品类有哪些？",
                options: ["鲜果茶", "原叶轻乳茶", "纯茶"],
                minSelect: 1,
                maxSelect: 2,
            },
        ],
    };

    const view = render(<QuestionnaireSnapshot questionnaire={questionnaire} />);
    const badges = view.getAllByTestId("questionnaire-snapshot-badge");
    expect(badges).toHaveLength(3);
    expect(badges[0]?.textContent).toBe("背景资料 · 单选题");
    expect(badges[1]?.textContent).toBe("主体题 · 评分题");
    expect(badges[2]?.textContent).toBe("主体题 · 多选题");

    for (const badge of badges) {
        const card = badge.closest("li");
        expect(card?.className).toContain("bg-muted");
        expect(badge.className).toContain("bg-surface-container-lowest");
        expect(badge.className).toContain("border-outline-variant");
        expect(badge.className).not.toContain("bg-muted");
    }

    expect(view.getByText("评分范围：1–5（非常不满意 ～ 非常满意）")).toBeTruthy();
    expect(view.getByText("选择数量：1–2 项")).toBeTruthy();
    expect(await getAccessibilityViolations(view.container)).toEqual([]);
});
