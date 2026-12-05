import { beforeEach, afterEach, expect, mock, test } from "bun:test";
import { installDomGlobals } from "@/test-utils/dom";
import type { Question } from "@/lib/questionnaire-types";
import type { VariableDictionary } from "@/domain/variables/types";
import { questionSignature } from "@/domain/variables/question-binding";
import { teaPricingQuestionnaire } from "@/db/seeds/tea-pricing-topic";
const bootstrap = installDomGlobals();
const { cleanup, render, fireEvent, waitFor } = await import("@testing-library/react");
const { QuestionEditor } = await import("./QuestionEditor");
bootstrap.restore();
let restore: () => void;
beforeEach(() => { restore = installDomGlobals().restore; });
afterEach(async () => { cleanup(); await new Promise(resolve => setTimeout(resolve, 0)); restore(); });

for (const [question, field, value] of [
    [{ id: "single", type: "single", content: "选择", options: ["甲", "乙"] }, "option-2", ""],
    [{ id: "multiple", type: "multiple", content: "选择", options: ["甲", "乙", "丙"], maxSelect: 3 }, "max-select", "2"],
    [{ id: "scale", type: "scale", content: "评分" }, "scale-min-label", "不满意"],
    [{ id: "numeric", type: "numeric", content: "时长", numericMin: 0 }, "numeric-min", "-2"],
    [{ id: "boolean", type: "boolean", content: "是否参加" }, "content", "是否愿意参加"],
] as [Question, string, string][]) {
    test(`${question.type}: dismissing discard keeps raw input; accepting closes without saving`, async () => {
        const close = mock(() => {});
        const save = mock(() => {});
        const confirm = mock(() => true);
        window.confirm = confirm;
        const view = render(<QuestionEditor open question={question} onOpenChange={close} onSave={save} />);
        const input = view.getByTestId(`student-question-${field}`) as HTMLInputElement;
        fireEvent.change(input, { target: { value } });
        fireEvent.click(view.getByTestId("student-question-cancel"));
        expect(confirm).not.toHaveBeenCalled();
        expect(await view.findByTestId("question-editor-discard-dialog")).toBeTruthy();
        fireEvent.click(view.getByTestId("question-editor-discard-cancel"));
        await waitFor(() => expect(view.queryByTestId("question-editor-discard-dialog")).toBeNull());
        expect(close).not.toHaveBeenCalled();
        expect(input.value).toBe(value);

        fireEvent.click(view.getByRole("button", { name: "关闭" }));
        expect(await view.findByTestId("question-editor-discard-dialog")).toBeTruthy();
        fireEvent.click(view.getByTestId("question-editor-discard-confirm"));
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
        expect(confirm).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
    });
}

test("reverting edits removes unload protection and closes without confirmation", () => {
    const question: Question = { id: "q", type: "numeric", content: "时长", numericMin: 0 };
    const close = mock(() => {});
    window.confirm = mock(() => false);
    const view = render(<QuestionEditor open question={question} onOpenChange={close} onSave={() => {}} />);
    const input = view.getByTestId("student-question-numeric-min");
    fireEvent.change(input, { target: { value: "" } });
    const dirtyUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyUnload);
    expect(dirtyUnload.defaultPrevented).toBe(true);
    fireEvent.change(input, { target: { value: "0" } });
    const cleanUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);
    fireEvent.click(view.getByTestId("student-question-cancel"));
    expect(window.confirm).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
});

test("saving bypasses discard confirmation; reopening a new question resets its draft", () => {
    const close = mock(() => {});
    const save = mock(() => {});
    window.confirm = mock(() => false);
    const props = { onOpenChange: close, onSave: save };
    const view = render(<QuestionEditor open {...props} />);
    fireEvent.change(view.getByTestId("student-question-content"), { target: { value: "选择饮料" } });
    fireEvent.change(view.getByTestId("student-question-option-1"), { target: { value: "茶" } });
    fireEvent.change(view.getByTestId("student-question-option-2"), { target: { value: "水" } });
    fireEvent.click(view.getByTestId("student-question-save"));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ content: "选择饮料", options: ["茶", "水"] }));
    expect(window.confirm).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
    view.rerender(<QuestionEditor open={false} {...props} />);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    view.rerender(<QuestionEditor open {...props} />);
    expect((view.getByTestId("student-question-content") as HTMLTextAreaElement).value).toBe("");
    fireEvent.click(view.getByTestId("student-question-cancel"));
    expect(window.confirm).not.toHaveBeenCalled();
});

test("mathematically different option labels remain editable and saveable", () => {
    const save = mock(() => {});
    const view = render(<QuestionEditor open onOpenChange={() => {}} onSave={save} question={{ id: "math", type: "single", content: "选择数量", options: ["10²", "102"] }} />);
    expect(view.queryByRole("alert")).toBeNull();
    expect((view.getByTestId("student-question-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(view.getByTestId("student-question-save"));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ options: ["10²", "102"] }));
});

for (const type of ["single", "multiple"] as const) {
    test(`${type}: duplicates are explained, preserved for correction, and cannot be saved`, () => {
        const save = mock(() => {});
        const view = render(<QuestionEditor open onOpenChange={() => {}} onSave={save} question={{ id: "q", type, content: "选择", options: ["同一选项", " 同一选项 "], minSelect: 1, maxSelect: 2 }} />);
        const button = view.getByTestId("student-question-save") as HTMLButtonElement;
        const input = view.getByTestId("student-question-option-2") as HTMLInputElement;
        expect(button.disabled).toBe(true);
        expect(view.getByRole("alert").textContent).toContain("第 1、2 个选项内容重复");
        expect(view.getByRole("alert").compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(input.value).toBe(" 同一选项 ");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        fireEvent.click(button);
        expect(save).not.toHaveBeenCalled();
        fireEvent.change(input, { target: { value: "另一个选项" } });
        expect(button.disabled).toBe(false);
        expect(view.queryByRole("alert")).toBeNull();
        fireEvent.click(button);
        expect(save).toHaveBeenCalledWith(expect.objectContaining({ options: ["同一选项", "另一个选项"] }));
    });
}

function boundServiceQuestion(): Question {
    const question = structuredClone(teaPricingQuestionnaire.questions.find(item => item.id === "hq14")!);
    question.variableBinding = {
        taskId: 7, source: "confirmed-source", revision: 2, signature: questionSignature(question),
        mappings: [{ field: "社区服务满意度", answers: question.options!.map((answer, index) => ({ answer, value: index === 5 ? null : index + 1 })) }],
    };
    return question;
}

for (const order of ["seed", "database"] as const) {
    test(`${order} property order: saving an unchanged question retains its confirmed ordinal and missing mapping`, () => {
        const original = boundServiceQuestion();
        // JSONB does not preserve insertion order; use its returned top-level
        // order to exercise the actual editor rather than testing a comparator.
        const question: Question = order === "seed" ? original : {
            id: original.id, type: original.type, content: original.content,
            options: original.options, section: original.section, variableBinding: original.variableBinding,
        };
        const save = mock((_question: Question) => {});
        const view = render(<QuestionEditor open question={question} onOpenChange={() => {}} onSave={save} />);
        fireEvent.click(view.getByTestId("student-question-save"));
        const saved = save.mock.calls[0]![0];
        expect(questionSignature(saved)).toBe(questionSignature(question));
        expect(saved.variableBinding).toEqual(original.variableBinding);
    });
}

test("a real option change still clears an existing association", () => {
    const question = boundServiceQuestion();
    const save = mock((_question: Question) => {});
    const view = render(<QuestionEditor open question={question} onOpenChange={() => {}} onSave={save} />);
    fireEvent.change(view.getByTestId("student-question-option-2"), { target: { value: "不太满意" } });
    fireEvent.click(view.getByTestId("student-question-save"));
    const saved = save.mock.calls[0]![0];
    expect(questionSignature(saved)).not.toBe(questionSignature(question));
    expect(saved.variableBinding).toBeUndefined();
});

test("changing numeric measurement units still clears the association", () => {
    const question: Question = { id: "sleep", type: "numeric", section: "main", content: "平均睡眠时间", unit: "小时", decimalPlaces: 1, numericMin: 0, numericMax: 24 };
    question.variableBinding = { taskId: 7, source: "confirmed-source", revision: 2, signature: questionSignature(question), mappings: [{ field: "睡眠", answers: [] }] };
    const save = mock((_question: Question) => {});
    const view = render(<QuestionEditor open question={question} onOpenChange={() => {}} onSave={save} />);
    fireEvent.change(view.getByTestId("student-question-numeric-unit"), { target: { value: "分钟" } });
    fireEvent.click(view.getByTestId("student-question-save"));
    expect(save.mock.calls[0]![0].variableBinding).toBeUndefined();
});

test("an unchanged save does not revive an association with an already stale signature", () => {
    const question = boundServiceQuestion();
    question.content = "您对另一种服务的满意程度如何？";
    const save = mock((_question: Question) => {});
    const view = render(<QuestionEditor open question={question} onOpenChange={() => {}} onSave={save} />);
    fireEvent.click(view.getByTestId("student-question-save"));
    expect(save.mock.calls[0]![0].variableBinding).toBeUndefined();
});

test("editing a bound question discloses live binding invalidation before saving without firing role=alert", () => {
    const question = boundServiceQuestion();
    const view = render(<QuestionEditor open question={question} onOpenChange={() => {}} onSave={() => {}} />);
    expect(view.queryByRole("alert") === null).toBe(true);
    expect(view.getByText(/当前题型：单选题/)).toBeTruthy();
    expect(view.getByTestId("question-binding-status").textContent).toContain("已关联数据字典字段「社区服务满意度」");

    fireEvent.change(view.getByTestId("student-question-option-2"), { target: { value: "不太满意（新措辞）" } });
    expect(view.queryByRole("alert") === null).toBe(true);
    expect(view.getByTestId("question-binding-status").textContent).toContain("自动解除与「社区服务满意度」的原变量关联");
});

test("invalid numeric range surfaces clear validation hint while keeping save disabled", () => {
    const view = render(<QuestionEditor open onOpenChange={() => {}} onSave={() => {}} />);
    fireEvent.click(view.getByTestId("student-question-type-numeric"));
    fireEvent.change(view.getByTestId("student-question-content"), { target: { value: "预算" } });
    fireEvent.change(view.getByTestId("student-question-numeric-min"), { target: { value: "50" } });
    fireEvent.change(view.getByTestId("student-question-numeric-max"), { target: { value: "10" } });
    expect((view.getByTestId("student-question-save") as HTMLButtonElement).disabled).toBe(true);
    expect(view.getByTestId("question-validation-hint").textContent).toContain("最小值不能大于最大值");
});

test("invalid scale ranges (inverted, equal, out-of-bounds, decimal, empty) disable save with a clear hint", () => {
    const save = mock((_q: Question) => {});
    const view = render(<QuestionEditor open onOpenChange={() => {}} onSave={save} />);
    fireEvent.click(view.getByTestId("student-question-type-scale"));
    fireEvent.change(view.getByTestId("student-question-content"), { target: { value: "总体满意度" } });
    const minInput = view.getByTestId("student-question-scale-min") as HTMLInputElement;
    const maxInput = view.getByTestId("student-question-scale-max") as HTMLInputElement;
    const saveBtn = view.getByTestId("student-question-save") as HTMLButtonElement;

    // Inverted range: 8 -> 5
    fireEvent.change(minInput, { target: { value: "8" } });
    fireEvent.change(maxInput, { target: { value: "5" } });
    expect(saveBtn.disabled).toBe(true);
    expect(view.getByTestId("question-validation-hint").textContent).toContain("评分最小值必须小于评分最大值");
    fireEvent.click(saveBtn);
    expect(save).not.toHaveBeenCalled();

    // Equal range: 5 -> 5
    fireEvent.change(minInput, { target: { value: "5" } });
    expect(saveBtn.disabled).toBe(true);
    expect(view.getByTestId("question-validation-hint").textContent).toContain("评分最小值必须小于评分最大值");

    // Out-of-bounds: 0 -> 5 and 1 -> 11
    fireEvent.change(minInput, { target: { value: "0" } });
    expect(saveBtn.disabled).toBe(true);
    expect(view.getByTestId("question-validation-hint").textContent).toContain("1–10");
    fireEvent.change(minInput, { target: { value: "1" } });
    fireEvent.change(maxInput, { target: { value: "11" } });
    expect(saveBtn.disabled).toBe(true);
    expect(view.getByTestId("question-validation-hint").textContent).toContain("1–10");

    // Decimal endpoint: 1.5 -> 5
    fireEvent.change(minInput, { target: { value: "1.5" } });
    fireEvent.change(maxInput, { target: { value: "5" } });
    expect(saveBtn.disabled).toBe(true);
    expect(view.getByTestId("question-validation-hint").textContent).toContain("整数");

    // Empty endpoint
    fireEvent.change(minInput, { target: { value: "" } });
    expect(saveBtn.disabled).toBe(true);

    // Valid integer range restores saving
    fireEvent.change(minInput, { target: { value: "1" } });
    fireEvent.change(maxInput, { target: { value: "7" } });
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ type: "scale", scaleMin: 1, scaleMax: 7 }));
});

test("editing an already-invalid inverted scale question immediately shows the hint and disables save", () => {
    const view = render(
        <QuestionEditor
            open
            question={{ id: "bad_scale", type: "scale", content: "遗留倒置量表", scaleMin: 8, scaleMax: 5 }}
            onOpenChange={() => {}}
            onSave={() => {}}
        />,
    );
    expect((view.getByTestId("student-question-save") as HTMLButtonElement).disabled).toBe(true);
    expect(view.getByTestId("question-validation-hint").textContent).toContain("评分最小值必须小于评分最大值");
});

test("dictionary-aware QuestionEditor populates and saves 22-category single question and 10+1 missing options", async () => {
    const dictionary: VariableDictionary = {
        source: "cat-dict",
        revision: 1,
        variables: [
            {
                field: "cat22",
                label: "22类行业",
                unit: "",
                kind: "nominal",
                categories: Array.from({ length: 22 }, (_, i) => ({ value: `C${String(i + 1).padStart(2, "0")}`, label: `C${String(i + 1).padStart(2, "0")}` })),
                missing: [null],
            },
            {
                field: "cat10",
                label: "10类渠道",
                unit: "",
                kind: "nominal",
                categories: Array.from({ length: 10 }, (_, i) => ({ value: `K${i + 1}`, label: `渠道${i + 1}` })),
                missing: [null],
            },
        ],
    };
    const save = mock((_q: Question) => {});
    const view = render(<QuestionEditor open dictionary={dictionary} onOpenChange={() => {}} onSave={save} />);
    fireEvent.change(view.getByTestId("student-question-content"), { target: { value: "请选择您所在的22类行业" } });

    fireEvent.keyDown(view.getByRole("combobox", { name: "从变量字典填充选项" }), { key: "ArrowDown" });
    const cat22Option = await waitFor(() => view.getByRole("option", { name: /22类行业（cat22 · 22 类/ }));
    fireEvent.keyDown(cat22Option, { key: "Enter" });
    await waitFor(() => expect(view.queryByRole("listbox")).toBeNull());

    expect((view.getByTestId("student-question-option-22") as HTMLInputElement).value).toBe("C22");
    expect((view.getByTestId("student-question-add-option") as HTMLButtonElement).disabled).toBe(false);
    expect((view.getByTestId("student-question-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(view.getByTestId("student-question-save"));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
        type: "single",
        options: Array.from({ length: 22 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`),
    }));
    view.unmount();

    // 10 valid categories + 1 missing option (= 11 options)
    const save11 = mock((_q: Question) => {});
    const view11 = render(<QuestionEditor open dictionary={dictionary} onOpenChange={() => {}} onSave={save11} />);
    fireEvent.change(view11.getByTestId("student-question-content"), { target: { value: "请选择常用10类渠道" } });
    fireEvent.keyDown(view11.getByRole("combobox", { name: "从变量字典填充选项" }), { key: "ArrowDown" });
    const cat10Option = await waitFor(() => view11.getByRole("option", { name: /10类渠道（cat10 · 10 类/ }));
    fireEvent.keyDown(cat10Option, { key: "Enter" });
    await waitFor(() => expect(view11.queryByRole("listbox")).toBeNull());

    fireEvent.click(view11.getByTestId("student-question-add-option"));
    fireEvent.change(view11.getByTestId("student-question-option-11"), { target: { value: "近期未使用" } });
    fireEvent.click(view11.getByTestId("student-question-save"));
    expect(save11).toHaveBeenCalledWith(expect.objectContaining({
        options: [...Array.from({ length: 10 }, (_, i) => `渠道${i + 1}`), "近期未使用"],
    }));
});

test("UX-04/UX-13/UX-22: QuestionEditor pins header/footer, uses 2-column scale presets, tonal active type tab, and does not false-dirty on blank tab switching", async () => {
    const close = mock(() => {});
    const confirm = mock(() => true);
    window.confirm = confirm;

    const view = render(<QuestionEditor open onOpenChange={close} onSave={() => {}} />);

    // UX-04: Pinned flex-col dialog with scrollable body and shrink-0 bordered footer.
    const dialog = view.getByTestId("student-question-editor");
    expect(dialog.className).toContain("flex");
    expect(dialog.className).toContain("flex-col");
    expect(dialog.className).toContain("overflow-hidden");
    const body = view.getByTestId("student-question-editor-body");
    expect(body.className).toContain("min-h-0");
    expect(body.className).toContain("flex-1");
    expect(body.className).toContain("overflow-y-auto");
    const footer = view.getByTestId("student-question-editor-footer");
    expect(footer.className).toContain("shrink-0");
    expect(footer.className).toContain("border-t");

    // UX-22: Active question-type tab uses tonal bg-accent text-accent-foreground so Save is the sole bg-primary CTA.
    const singleTab = view.getByTestId("student-question-type-single");
    expect(singleTab.className).toContain("bg-accent");
    expect(singleTab.className).toContain("text-accent-foreground");
    expect(singleTab.className).not.toContain("bg-primary");

    // Switch across all question types without typing content or altering presets/rules.
    fireEvent.click(view.getByTestId("student-question-type-scale"));
    const scaleTab = view.getByTestId("student-question-type-scale");
    expect(scaleTab.className).toContain("bg-accent");
    expect(scaleTab.className).not.toContain("bg-primary");
    expect(view.getByTestId("student-question-scale-presets").className).toContain("grid-cols-2");

    fireEvent.click(view.getByTestId("student-question-type-numeric"));
    fireEvent.click(view.getByTestId("student-question-type-boolean"));

    // UX-13: Closing a blank new question after only browsing type tabs must NOT trigger discard confirmation.
    fireEvent.click(view.getByTestId("student-question-cancel"));
    expect(view.queryByTestId("question-editor-discard-dialog")).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
});
