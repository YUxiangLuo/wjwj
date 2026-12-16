import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";
import { createTeaPricingDictionary, teaPricingQuestionnaire } from "@/db/seeds/tea-pricing-topic";
import { createHappinessDictionary, happinessQuestionnaire } from "@/db/seeds/happiness-topic";
import { validateQuestionBindings } from "@/domain/variables/question-binding";
import { validateQuestionAtIndex } from "@/lib/validate-question";
import type { Question } from "@/lib/questionnaire-types";
import type { VariableDictionary } from "@/domain/variables/types";

const bootstrap = installDomGlobals();
const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { VariableBindingDialog } = await import("./VariableBindingDialog");
bootstrap.restore();
let restore: () => void;
beforeEach(() => { restore = installDomGlobals().restore; });
afterEach(async () => { cleanup(); await new Promise(resolve => setTimeout(resolve, 0)); restore(); });

const dictionary = createTeaPricingDictionary("tea-source");
const question = teaPricingQuestionnaire.questions.find(item => item.id === "hq14")!;
type View = ReturnType<typeof render>;
async function select(view: View, label: string, option: string) {
    fireEvent.keyDown(view.getByRole("combobox", { name: label }), { key: "ArrowDown" });
    const item = await waitFor(() => view.getByRole("option", { name: option }));
    fireEvent.keyDown(item, { key: "Enter" });
    await waitFor(() => expect(view.queryByRole("listbox")).toBeNull());
}
const confirm = (view: View) => view.getByRole("button", { name: "确认关联" }) as HTMLButtonElement;
const validate = (value: Question, source = dictionary) => validateQuestionBindings({ ...teaPricingQuestionnaire, questions: [value] }, source, 1);

test("service binding requires an explicit missing answer, survives reopen, and passes server validation", async () => {
    const saved = mock((_value: Question) => {}), close = mock(() => {});
    const props = { dictionary, taskId: 1, onConfirm: saved, onOpenChange: close };
    const view = render(<VariableBindingDialog open question={question} {...props} />);
    await select(view, "选择变量字段", "门店小程序体验评分");
    expect(confirm(view).disabled).toBe(true);
    expect(view.getByRole("combobox", { name: "选择缺失选项" }).textContent).toContain("请选择");
    fireEvent.click(confirm(view));
    expect(saved).not.toHaveBeenCalled();
    await select(view, "选择缺失选项", "近3个月未使用过");
    expect(confirm(view).disabled).toBe(false);
    expect(view.getByText(/近3个月未使用过 → 空白（缺失，不计入有效分母）/)).toBeTruthy();
    fireEvent.click(confirm(view));
    const value = saved.mock.calls[0]![0];
    expect(value.variableBinding!.mappings[0]!.answers.map(item => item.value)).toEqual([1, 2, 3, 4, 5, null]);
    expect(() => validate(value)).not.toThrow();
    expect(close).toHaveBeenCalledWith(false);
    view.rerender(<VariableBindingDialog open={false} question={value} {...props} />);
    view.rerender(<VariableBindingDialog open question={value} {...props} />);
    expect(view.getByRole("combobox", { name: "选择缺失选项" }).textContent).toContain("近3个月未使用过");
    expect(confirm(view).disabled).toBe(false);
    await select(view, "选择变量字段", "新品尝鲜意愿");
    expect(confirm(view).disabled).toBe(true);
    expect(view.getByRole("combobox", { name: "选择缺失选项" }).textContent).toContain("请选择");
});

test("a nonuser option at the beginning is mapped explicitly without shifting the valid category meaning", async () => {
    const reordered = { ...question, options: [question.options![5]!, ...question.options!.slice(0, 5)] };
    const saved = mock((_value: Question) => {});
    const view = render(<VariableBindingDialog open question={reordered} dictionary={dictionary} taskId={1} onConfirm={saved} onOpenChange={() => {}} />);
    await select(view, "选择变量字段", "门店小程序体验评分");
    expect(confirm(view).disabled).toBe(true);
    await select(view, "选择缺失选项", "近3个月未使用过");
    fireEvent.click(confirm(view));
    const value = saved.mock.calls[0]![0];
    expect(value.variableBinding!.mappings[0]!.answers.map(item => item.value)).toEqual([null, 1, 2, 3, 4, 5]);
    expect(() => validate(value)).not.toThrow();
});

test("multiple declared missing codes require an explicit code selection", async () => {
    const source = structuredClone(dictionary);
    source.variables.find(variable => variable.field === "门店小程序体验评分")!.missing = [null, -99];
    const saved = mock((_value: Question) => {});
    const view = render(<VariableBindingDialog open question={question} dictionary={source} taskId={1} onConfirm={saved} onOpenChange={() => {}} />);
    await select(view, "选择变量字段", "门店小程序体验评分");
    await select(view, "选择缺失选项", "近3个月未使用过");
    expect(confirm(view).disabled).toBe(true);
    await select(view, "选择缺失值", "-99（缺失，不计入有效分母）");
    fireEvent.click(confirm(view));
    const value = saved.mock.calls[0]![0];
    expect(value.variableBinding!.mappings[0]!.answers.at(-1)!.value).toBe(-99);
    expect(() => validate(value, source)).not.toThrow();
});

test("ordinary five-point scales still bind without a missing-option prompt", async () => {
    const scale = teaPricingQuestionnaire.questions.find(item => item.id === "hq3")!;
    const saved = mock((_value: Question) => {});
    const view = render(<VariableBindingDialog open question={scale} dictionary={dictionary} taskId={1} onConfirm={saved} onOpenChange={() => {}} />);
    await select(view, "选择变量字段", "健康低糖关注度");
    expect(confirm(view).disabled).toBe(false);
    expect(view.queryByRole("combobox", { name: "选择缺失选项" })).toBeNull();
    fireEvent.click(confirm(view));
    expect(() => validate(saved.mock.calls[0]![0])).not.toThrow();
});

test("screening boolean question with no matching dictionary variable explains why and hides empty combobox", () => {
    const screeningBoolean: Question = {
        id: "screen1",
        section: "screening",
        type: "boolean",
        content: "您目前的周岁年龄是否在18岁至40岁之间？",
    };
    const view = render(
        <VariableBindingDialog open question={screeningBoolean} dictionary={dictionary} taskId={1} onConfirm={() => {}} onOpenChange={() => {}} />,
    );
    expect(view.queryByRole("combobox", { name: "选择变量字段" }) === null).toBe(true);
    expect(view.getByRole("alert").textContent).toContain("受访资格甄别题通常仅用于开场筛选");
});

test("already-bound fields on other questions display a duplicate-measurement hint", async () => {
    const scale = teaPricingQuestionnaire.questions.find(item => item.id === "hq3")!;
    const view = render(
        <VariableBindingDialog
            open
            question={scale}
            dictionary={dictionary}
            taskId={1}
            otherBoundFields={new Map([["健康低糖关注度", 4]])}
            onConfirm={() => {}}
            onOpenChange={() => {}}
        />,
    );
    await select(view, "选择变量字段", "健康低糖关注度 · 已在 Q4 绑定");
    expect(view.queryByText("健康低糖关注度（健康低糖关注度）")).toBeNull();
    expect(view.getByText(/已在第 Q4 题绑定/)).toBeTruthy();
});

test("binds 22-category proportion variable directly, via option sync, and 10+1 missing option cleanly", async () => {
    const cats22 = Array.from({ length: 22 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`);
    const cats10 = Array.from({ length: 10 }, (_, i) => `K${String(i + 1).padStart(2, "0")}`);
    const bigDict: VariableDictionary = {
        source: "big-dict",
        revision: 3,
        variables: [
            { field: "cat22", label: "细分行业", unit: "", kind: "nominal", categories: cats22.map((c) => ({ value: c, label: c })), missing: [null] },
            { field: "cat10", label: "消费渠道", unit: "", kind: "nominal", categories: cats10.map((c) => ({ value: c, label: c })), missing: [null] },
        ],
    };

    // 1. Direct binding of a 22-option single question
    const q22: Question = { id: "q22", type: "single", section: "main", content: "请选择细分行业", options: cats22 };
    const savedDirect = mock((_value: Question) => {});
    const viewDirect = render(<VariableBindingDialog open question={q22} dictionary={bigDict} taskId={5} onConfirm={savedDirect} onOpenChange={() => {}} />);
    await select(viewDirect, "选择变量字段", "细分行业（cat22）");
    expect(confirm(viewDirect).disabled).toBe(false);
    fireEvent.click(confirm(viewDirect));
    const bound22 = savedDirect.mock.calls[0]![0];
    expect(validateQuestionAtIndex(bound22, 1)).toBeNull();
    expect(() => validateQuestionBindings({ ...teaPricingQuestionnaire, questions: [bound22] }, bigDict, 5)).not.toThrow();
    viewDirect.unmount();

    // 2. Syncing options from dictionary inside VariableBindingDialog for a 2-option placeholder question
    const placeholder: Question = { id: "q_sync", type: "single", section: "main", content: "请选择细分行业", options: ["待填1", "待填2"] };
    const savedSync = mock((_value: Question) => {});
    const viewSync = render(<VariableBindingDialog open question={placeholder} dictionary={bigDict} taskId={5} onConfirm={savedSync} onOpenChange={() => {}} />);
    await select(viewSync, "按字典变量同步选项", "细分行业（cat22 · 22 类）");
    expect(viewSync.getByTestId("variable-binding-synced-notice").textContent).toContain("22 个有效类别");
    expect(confirm(viewSync).disabled).toBe(false);
    fireEvent.click(confirm(viewSync));
    const synced22 = savedSync.mock.calls[0]![0];
    expect(synced22.options).toEqual(cats22);
    expect(validateQuestionAtIndex(synced22, 1)).toBeNull();
    expect(() => validateQuestionBindings({ ...teaPricingQuestionnaire, questions: [synced22] }, bigDict, 5)).not.toThrow();
    viewSync.unmount();

    // 3. Binding 10 valid categories + 1 explicit missing option (= 11 options total)
    const q11: Question = { id: "q11", type: "single", section: "main", content: "请选择消费渠道", options: [...cats10, "未使用过"] };
    const saved11 = mock((_value: Question) => {});
    const view11 = render(<VariableBindingDialog open question={q11} dictionary={bigDict} taskId={5} onConfirm={saved11} onOpenChange={() => {}} />);
    await select(view11, "选择变量字段", "消费渠道（cat10）");
    expect(confirm(view11).disabled).toBe(true);
    await select(view11, "选择缺失选项", "未使用过");
    expect(confirm(view11).disabled).toBe(false);
    fireEvent.click(confirm(view11));
    const bound11 = saved11.mock.calls[0]![0];
    expect(validateQuestionAtIndex(bound11, 1)).toBeNull();
    expect(() => validateQuestionBindings({ ...teaPricingQuestionnaire, questions: [bound11] }, bigDict, 5)).not.toThrow();
    view11.unmount();

    // 4. Unbinding an already-bound question strips variableBinding (to undefined, never null)
    const unboundSaved = mock((_value: Question) => {});
    const closed = mock((_open: boolean) => {});
    const viewUnbind = render(
        <VariableBindingDialog open question={bound11} dictionary={bigDict} taskId={5} onConfirm={unboundSaved} onOpenChange={closed} />,
    );
    const unbindBtn = viewUnbind.getByTestId("variable-binding-unbind");
    fireEvent.click(unbindBtn);
    const unboundQ = unboundSaved.mock.calls[0]![0];
    expect(unboundQ.variableBinding).toBeUndefined();
    expect("variableBinding" in unboundQ).toBe(false);
    expect(() => validateQuestionBindings({ ...teaPricingQuestionnaire, questions: [unboundQ] }, bigDict, 5)).not.toThrow();
    expect(closed).toHaveBeenCalledWith(false);
});

test("youth happiness flagship service-satisfaction question binds cleanly with deduplicated Chinese label", async () => {
    const yhDict = createHappinessDictionary("youth-happiness-source");
    const yhServiceQ = happinessQuestionnaire.questions.find(item => item.id === "hq14")!;
    const saved = mock((_value: Question) => {});
    const view = render(<VariableBindingDialog open question={yhServiceQ} dictionary={yhDict} taskId={1} onConfirm={saved} onOpenChange={() => {}} />);
    await select(view, "选择变量字段", "青年商业配套满意度");
    await select(view, "选择缺失选项", "近3个月未体验过");
    expect(confirm(view).disabled).toBe(false);
    fireEvent.click(confirm(view));
    const bound = saved.mock.calls[0]![0];
    expect(() => validateQuestionBindings({ ...happinessQuestionnaire, questions: [bound] }, yhDict, 1)).not.toThrow();
});
