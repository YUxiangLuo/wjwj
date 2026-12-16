import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";
import { buildDefaultSamplingPolicy } from "@/lib/sampling-policy";
import { parseRecommendQuestionsPayload } from "@/lib/validate-question";
import type { VariableDictionary } from "@/domain/variables/types";
import type { FieldMappingState } from "./StudyContractEditor";

const bootstrapDom = installDomGlobals();
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");

mock.module("@/components/RichTextEditor", () => ({
    RichTextEditor: ({ value }: { value: string }) => <div data-testid="mock-richtext">{value}</div>,
}));
mock.module("@/components/questionnaire/QuestionEditor", () => ({ QuestionEditor: () => null }));
mock.module("../api-client", () => ({
    teacherResourceUrl: (path: string) => path,
    teacherApi: {
        deleteAttachment: async () => ({ success: true }),
        getVariableDictionary: async () => ({ success: true, data: {
            source: "fixture", revision: 1, locked: false,
            dictionary: { source: "fixture", revision: 1, variables: [{ field: "score", label: "分数", unit: "", kind: "continuous", categories: [], missing: [] }] },
        } }),
    },
}));

const { TopicWizardDialog } = await import("./TopicWizardDialog");
bootstrapDom.restore();

type Props = Parameters<typeof TopicWizardDialog>[0];

const completeMapping: FieldMappingState = {
    identifier: "id",
    stratified: [],
    numeric: ["score"],
    others: [],
    analysisTarget: { kind: "mean", field: "score" },
};

function makeProps(overrides: Partial<Props> = {}): Props {
    return {
        open: true,
        onOpenChange: () => undefined,
        editingTopicId: null,
        mode: "create",
        currentStep: 1,
        setCurrentStep: () => undefined,
        newTopicName: "咖啡馆调查",
        setNewTopicName: () => undefined,
        newTopicDesc: "",
        setNewTopicDesc: () => undefined,
        loadingDetail: false,
        excelInfo: null,
        uploadingExcel: false,
        onExcelUpload: () => undefined,
        columns: [],
        fieldMapping: { stratified: [], numeric: [], others: [] },
        fieldMappingNeedsSave: false,
        setFieldMapping: () => undefined,
        attachments: [],
        uploadingAttachment: false,
        onAttachmentUpload: () => undefined,
        onRefreshTopicDetail: async () => undefined,
        recommendQuestions: [],
        setRecommendQuestions: () => undefined,
        weightConfig: { questionnaire: 30, process: 30, report: 40 },
        setWeightConfig: () => undefined,
        samplingPolicy: buildDefaultSamplingPolicy(),
        setSamplingPolicy: () => undefined,
        onSubmitTopic: () => undefined,
        onSaveFieldMapping: async () => true,
        onSaveSamplingPolicy: () => undefined,
        onSaveRecommendQuestions: () => undefined,
        onSaveWeights: () => undefined,
        ...overrides,
    };
}

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/teacher").restore;
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

test("CSV replacement waits for local preview confirmation before calling upload", async () => {
    const upload = mock((_file: File) => {});
    const view = render(<TopicWizardDialog {...makeProps({ currentStep: 2, onExcelUpload: upload })} />);
    fireEvent.change(view.getByTestId("teacher-topic-excel-file"), { target: { files: [new File(["编号,等待分钟\n0001,10\n"], "population.csv")] } });
    await view.findByText("0001");
    expect(upload).not.toHaveBeenCalled();
    fireEvent.click(view.getByTestId("csv-review-confirm"));
    expect(upload).toHaveBeenCalledTimes(1);
    expect([...new Uint8Array(await upload.mock.calls[0]![0].arrayBuffer()).slice(0, 3)]).toEqual([239, 187, 191]);
});

test("XLSX upload keeps the existing binary workbook path without CSV encoding review", () => {
    const upload = mock((_file: File) => {});
    const view = render(<TopicWizardDialog {...makeProps({ currentStep: 2, onExcelUpload: upload })} />);
    const file = new File(["workbook fixture"], "population.xlsx");
    fireEvent.change(view.getByTestId("teacher-topic-excel-file"), { target: { files: [file] } });
    expect(upload).toHaveBeenCalledWith(file);
    expect(view.queryByTestId("csv-file-review")).toBeNull();
});

test("non-stratified categories are selectable and roles remain exclusive", () => {
    let mapping: FieldMappingState = { ...completeMapping, stratified: ["cat"] };
    const props = makeProps({ currentStep: 3, columns: ["id", "score", "cat"], fieldMapping: mapping,
        setFieldMapping: update => { mapping = typeof update === "function" ? update(mapping) : update; },
    });
    const view = render(<TopicWizardDialog {...props} />);
    fireEvent.click(view.getByTestId("teacher-topic-mapping-others-cat"));
    expect(mapping.others).toEqual(["cat"]);
    expect(mapping.stratified).toEqual([]);
    view.rerender(<TopicWizardDialog {...props} fieldMapping={mapping} />);
    fireEvent.click(view.getByTestId("teacher-topic-mapping-numeric-cat"));
    expect(mapping.others).toEqual([]);
    expect(mapping.numeric).toContain("cat");
});

test("ID-like field names warn but do not prohibit valid grouping", () => {
    let mapping = completeMapping;
    const view = render(<TopicWizardDialog {...makeProps({ currentStep: 3, columns: ["id", "region_id", "score"],
        fieldMapping: mapping, setFieldMapping: update => { mapping = typeof update === "function" ? update(mapping) : update; },
    })} />);
    const input = view.getByTestId("teacher-topic-mapping-stratified-region_id") as HTMLInputElement;
    expect(input.disabled).toBe(false);
    fireEvent.click(input);
    expect(mapping.stratified).toEqual(["region_id"]);
    expect((view.getByTestId("teacher-topic-mapping-stratified-id") as HTMLInputElement).disabled).toBe(true);
});

for (const eligible of [true, false]) {
    test(`PPS wizard uses full-population eligibility (${eligible}), not formatted/truncated previews`, () => {
        const policy = buildDefaultSamplingPolicy();
        policy.methods.pps = "required";
        policy.methods.stratified = "disabled";
        const view = render(<TopicWizardDialog {...makeProps({ currentStep: 4, samplingPolicy: policy,
            fieldMapping: { ...completeMapping, numeric: ["score", "size"] },
            excelInfo: { rowCount: 40, colCount: 3, columns: ["id", "score", "size"],
                preview: [{ size: eligible ? "¥1,200.00" : "1200" }], ppsEligibleFields: eligible ? ["size"] : [] },
        })} />);
        expect((view.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(!eligible);
    });
}

test("the title reflects create vs edit mode, not the draft state", () => {
    const create = render(<TopicWizardDialog {...makeProps({ mode: "create", editingTopicId: 12 })} />);
    expect(create.getByRole("heading", { name: "创建实验模板" })).toBeTruthy();
    create.unmount();

    const edit = render(<TopicWizardDialog {...makeProps({ mode: "edit", editingTopicId: 12 })} />);
    expect(edit.getByRole("heading", { name: "编辑实验模板" })).toBeTruthy();
});

test("step 1 submits via onSubmitTopic and labels the button by draft state", () => {
    const onSubmitTopic = mock(() => undefined);
    const view = render(<TopicWizardDialog {...makeProps({ onSubmitTopic })} />);

    const next = view.getByTestId("teacher-topic-next");
    expect(next.textContent).toBe("下一步");
    fireEvent.click(next);
    expect(onSubmitTopic).toHaveBeenCalledTimes(1);

    view.unmount();
    const editing = render(<TopicWizardDialog {...makeProps({ editingTopicId: 12, onSubmitTopic })} />);
    expect(editing.getByTestId("teacher-topic-next").textContent).toBe("保存并继续");
});

test("step 2 requires an uploaded population before continuing", () => {
    const blocked = render(<TopicWizardDialog {...makeProps({ currentStep: 2, excelInfo: null })} />);
    expect((blocked.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(true);
    blocked.unmount();

    const ready = render(<TopicWizardDialog {...makeProps({
        currentStep: 2,
        excelInfo: { rowCount: 80, colCount: 3, columns: ["id", "score", "gender"], preview: [{ id: "1", score: 10, gender: "女" }] },
    })} />);
    expect((ready.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(false);
    expect(ready.getByText(/已解析：80 行/)).toBeTruthy();
});

test("step 3 blocks until identifier and study target are set", () => {
    const blocked = render(<TopicWizardDialog {...makeProps({ currentStep: 3, fieldMapping: { stratified: [], numeric: [], others: [] } })} />);
    expect((blocked.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(true);
    blocked.unmount();

    const ready = render(<TopicWizardDialog {...makeProps({ currentStep: 3, fieldMapping: completeMapping })} />);
    expect((ready.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(false);
});

test("step 3 warns that a small population is unsuitable for method comparison", () => {
    const view = render(<TopicWizardDialog {...makeProps({
        currentStep: 3,
        fieldMapping: completeMapping,
        excelInfo: { rowCount: 30, colCount: 3, columns: ["id", "score", "gender"], preview: [] },
    })} />);

    expect(view.getByTestId("teacher-topic-small-population-notice").textContent).toContain("总体只有 30 个单位");
});

test("step 4 blocks an incoherent sampling policy and unblocks once resolved", () => {
    const blocked = render(<TopicWizardDialog {...makeProps({ currentStep: 4, fieldMapping: completeMapping })} />);
    // Default policy keeps PPS optional with no eligible size field.
    expect((blocked.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(true);
    blocked.unmount();

    const policy = buildDefaultSamplingPolicy();
    policy.methods.pps = "disabled";
    policy.methods.stratified = "disabled";
    const ready = render(<TopicWizardDialog {...makeProps({ currentStep: 4, fieldMapping: completeMapping, samplingPolicy: policy })} />);
    expect((ready.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(false);
});

test("a published topic is read-only and always allows advancing", async () => {
    const view = render(<TopicWizardDialog {...makeProps({
        currentStep: 3,
        isPublishedTopic: true,
        columns: ["id", "cat"],
        fieldMapping: { stratified: [], numeric: [], others: [] },
        excelInfo: { rowCount: 10, colCount: 2, columns: ["id", "score"], preview: [] },
    })} />);

    expect(view.getByText(/研究目标与字段不可修改/)).toBeTruthy();
    expect((view.getByTestId("teacher-topic-mapping-others-cat") as HTMLInputElement).disabled).toBe(true);
    expect((view.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(false);
    await waitFor(() => expect(view.getByTestId("teacher-topic-next").textContent).toBe("下一步"));
});

test("changing steps resets scrolling and focuses the step, but editing does not", () => {
    const props = makeProps({ currentStep: 2 });
    const view = render(<TopicWizardDialog {...props} />);
    const content = view.getByTestId("teacher-topic-scroll-content");
    content.scrollTop = 368;
    view.rerender(<TopicWizardDialog {...props} newTopicName="修改名称" />);
    expect(content.scrollTop).toBe(368);
    view.rerender(<TopicWizardDialog {...props} currentStep={3} />);
    expect(content.scrollTop).toBe(0);
    expect(document.activeElement).toBe(view.getByTestId("teacher-topic-step-3"));
    expect(document.activeElement?.getAttribute("aria-current")).toBe("step");
    // 步骤圆点是通用 div，禁止使用 aria-label（axe: aria-prohibited-attr）；
    // 可读名称来自紧邻的可见步骤文字。
    expect(view.container.querySelector('[aria-label^="步骤"]')).toBeNull();
    expect(view.getByTestId("teacher-topic-step-3").textContent).toBe("3");
});

test("the introductory flow is optional instead of pushing the first fields down", () => {
    const view = render(<TopicWizardDialog {...makeProps()} />);
    const help = view.getByText("实验模板如何生成学生实验").closest("details")!;
    expect(help.open).toBe(false);
    expect(view.getByText("完成七步配置并发布模板后，再分配到班级。")).toBeTruthy();
});

test("pending saves prevent duplicate requests, field edits and closing", async () => {
    let finish!: () => void;
    const save = mock(() => new Promise<void>(resolve => { finish = resolve; }));
    const close = mock(() => {});
    const view = render(<TopicWizardDialog {...makeProps({ onSubmitTopic: save, onOpenChange: close })} />);
    const next = view.getByTestId("teacher-topic-next") as HTMLButtonElement;
    fireEvent.click(next); fireEvent.click(next);
    expect(save).toHaveBeenCalledTimes(1);
    expect(next.disabled).toBe(true);
    expect(view.getByText(/正在保存/)).toBeTruthy();
    expect(view.getByRole("dialog").querySelector('[aria-busy="true"]')?.hasAttribute("inert")).toBe(true);
    expect(view.queryByRole("button", { name: "关闭" })).toBeNull();
    fireEvent.keyDown(view.getByRole("dialog"), { key: "Escape" });
    expect(close).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(next.disabled).toBe(false);
});

test("unexpected save failure leaves the wizard open and permits retry", async () => {
    const save = mock(async () => { throw Error("offline"); });
    const view = render(<TopicWizardDialog {...makeProps({ onSubmitTopic: save })} />);
    fireEvent.click(view.getByTestId("teacher-topic-next"));
    await waitFor(() => expect(view.getByTestId("teacher-topic-save-error").textContent).toContain("本页输入已保留"));
    expect(document.activeElement).toBe(view.getByTestId("teacher-topic-save-error"));
    expect((view.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(view.getByTestId("teacher-topic-next"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
});

test("server errors receive focus without discarding the current step or input", () => {
    const props = makeProps({ editingTopicId: 7, mode: "edit" });
    const view = render(<TopicWizardDialog {...props} />);
    view.rerender(<TopicWizardDialog {...props} saveError="模板名称已存在，请修改名称" />);
    expect(document.activeElement).toBe(view.getByTestId("teacher-topic-save-error"));
    expect((view.getByLabelText("实验模板名称") as HTMLInputElement).value).toBe("咖啡馆调查");
    expect(view.getByTestId("teacher-topic-step-1").getAttribute("aria-current")).toBe("step");
    view.rerender(<TopicWizardDialog {...props} saveError={null} />);
    expect(view.queryByTestId("teacher-topic-save-error")).toBeNull();
});

test("uploading blocks step changes until population processing finishes", () => {
    const view = render(<TopicWizardDialog {...makeProps({ currentStep: 2, uploadingExcel: true, isPublishedTopic: false,
        excelInfo: { rowCount: 10, colCount: 1, columns: ["id"], preview: [] } })} />);
    expect((view.getByTestId("teacher-topic-next") as HTMLButtonElement).disabled).toBe(true);
    expect((view.getByTestId("teacher-topic-prev") as HTMLButtonElement).disabled).toBe(true);
    expect(view.getByText(/正在上传…/)).toBeTruthy();
});

test("changed weights require confirmation on back and restore the saved values only when accepted", async () => {
    const back = mock(() => {});
    const restore = mock(() => {});
    const props = makeProps({ currentStep: 7, setCurrentStep: back, setWeightConfig: restore });
    const view = render(<TopicWizardDialog {...props} />);
    const nativeConfirm = mock(() => true);
    window.confirm = nativeConfirm;
    view.rerender(<TopicWizardDialog {...props} weightConfig={{ questionnaire: 20, process: 35, report: 45 }} />);
    const prevBtn = view.getByTestId("teacher-topic-prev");
    prevBtn.focus();
    fireEvent.click(prevBtn);
    expect(nativeConfirm).not.toHaveBeenCalled();
    const discardDialog = await view.findByTestId("teacher-topic-discard-dialog");
    expect(discardDialog.textContent).toContain("切换步骤会丢弃本步未保存的修改");
    expect(view.getByTestId("teacher-topic-discard-cancel").getAttribute("data-variant")).toBe("outline");
    expect(view.getByTestId("teacher-topic-discard-confirm").getAttribute("data-variant")).toBe("destructive");
    expect(discardDialog.querySelectorAll('button:not([data-variant="outline"]):not([data-variant="ghost"])')).toHaveLength(1);

    fireEvent.click(view.getByTestId("teacher-topic-discard-cancel"));
    await waitFor(() => expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(prevBtn));
    expect(back).not.toHaveBeenCalled();
    expect(restore).not.toHaveBeenCalled();

    fireEvent.click(prevBtn);
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-confirm"));
    await waitFor(() => expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull());
    expect(restore).toHaveBeenCalledWith({ questionnaire: 30, process: 30, report: 40 });
    expect(back).toHaveBeenCalledTimes(1);
    expect(nativeConfirm).not.toHaveBeenCalled();
});

test("close and unload protect changed input via MD3 AlertDialog but not edits reverted to the loaded value", async () => {
    const close = mock(() => {});
    const props = makeProps({ editingTopicId: 7, onOpenChange: close });
    const view = render(<TopicWizardDialog {...props} />);
    const nativeConfirm = mock(() => true);
    window.confirm = nativeConfirm;
    view.rerender(<TopicWizardDialog {...props} newTopicName="修改后的名称" />);
    const unloading = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unloading);
    expect(unloading.defaultPrevented).toBe(true);
    const closeBtn = view.getByRole("button", { name: "关闭" });
    closeBtn.focus();
    fireEvent.click(closeBtn);
    expect(nativeConfirm).not.toHaveBeenCalled();
    const discardDialog = await view.findByTestId("teacher-topic-discard-dialog");
    expect(discardDialog.textContent).toContain("关闭会丢弃未保存的修改");
    fireEvent.click(view.getByTestId("teacher-topic-discard-cancel"));
    await waitFor(() => expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(closeBtn));
    expect(close).not.toHaveBeenCalled();

    // Reverting edits removes unload protection and closes without opening AlertDialog
    view.rerender(<TopicWizardDialog {...props} />);
    const cleanUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);
    fireEvent.click(view.getByRole("button", { name: "关闭" }));
    expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull();
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);

    // Accepting close in AlertDialog triggers onOpenChange(false)
    close.mockClear();
    view.rerender(<TopicWizardDialog {...props} newTopicName="再次修改" />);
    fireEvent.click(view.getByRole("button", { name: "关闭" }));
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-confirm"));
    expect(close).toHaveBeenCalledWith(false);
    expect(nativeConfirm).not.toHaveBeenCalled();
});

test("mapping save cannot silently discard independent dictionary edits", async () => {
    const save = mock(async () => true);
    const props = makeProps({ editingTopicId: 7, currentStep: 3, fieldMapping: completeMapping, columns: ["id", "score"], onSaveFieldMapping: save });
    const view = render(<TopicWizardDialog {...props} />);
    const label = await view.findByLabelText("score 标签");
    const dictionary = view.getByTestId("teacher-variable-dictionary") as HTMLDetailsElement;
    expect(dictionary.open).toBe(false);
    dictionary.open = true;
    fireEvent.change(label, { target: { value: "满意度得分" } });
    dictionary.open = false;
    expect(view.getByTestId("teacher-variable-dictionary-toggle").textContent).toContain("未保存");
    fireEvent.click(view.getByTestId("teacher-topic-next"));
    expect(dictionary.open).toBe(true);
    expect(save).not.toHaveBeenCalled();
    expect(view.getByTestId("teacher-topic-save-error").textContent).toContain("变量字典有未保存的修改");
    expect((label as HTMLInputElement).value).toBe("满意度得分");
    fireEvent.change(label, { target: { value: "分数" } });
    fireEvent.click(view.getByTestId("teacher-topic-next"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
});

test("unpersisted mapping blocks dictionary editing and saves in place before continuing", async () => {
    let finish!: (saved: boolean) => void;
    const save = mock((_advance?: boolean) => new Promise<boolean>(resolve => { finish = resolve; }));
    const advance = mock(() => {});
    const props = makeProps({ editingTopicId: 7, currentStep: 3, fieldMapping: completeMapping,
        fieldMappingNeedsSave: true, columns: ["id", "score"], onSaveFieldMapping: save, setCurrentStep: advance });
    const view = render(<TopicWizardDialog {...props} />);
    const label = await view.findByLabelText("score 标签") as HTMLInputElement;
    expect(label.disabled).toBe(true);
    expect((view.getByText("明确确认并保存") as HTMLButtonElement).disabled).toBe(true);
    expect(view.getByText(/更改字段角色或对照变量会使已保存的字典失效/)).toBeTruthy();
    fireEvent.click(view.getByTestId("teacher-topic-next"));
    fireEvent.click(view.getByTestId("teacher-topic-save-mapping"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(false);
    await act(async () => finish(false));
    expect(label.disabled).toBe(true);
    expect(advance).not.toHaveBeenCalled();
    expect(view.queryByText(/字段配置已保存，请核对/)).toBeNull();

    fireEvent.click(view.getByTestId("teacher-topic-save-mapping"));
    await act(async () => finish(true));
    view.rerender(<TopicWizardDialog {...props} fieldMappingNeedsSave={false} />);
    expect((await view.findByLabelText("score 标签") as HTMLInputElement).disabled).toBe(false);
    expect(view.getByText(/字段配置已保存，请核对/)).toBeTruthy();
    expect((view.getByTestId("teacher-variable-dictionary") as HTMLDetailsElement).open).toBe(true);
    expect(advance).not.toHaveBeenCalled();
});

test("changing mapping with a dictionary draft requires consent and failed saves preserve both inputs", async () => {
    const save = mock(async (_advance?: boolean) => { throw Error("offline"); });
    const props = makeProps({ editingTopicId: 7, currentStep: 3, fieldMapping: completeMapping,
        columns: ["id", "score", "group"], onSaveFieldMapping: save });
    const view = render(<TopicWizardDialog {...props} />);
    const label = await view.findByLabelText("score 标签") as HTMLInputElement;
    fireEvent.change(label, { target: { value: "尚未保存的标签" } });
    const changed = { ...completeMapping, others: ["group"] };
    view.rerender(<TopicWizardDialog {...props} fieldMapping={changed} fieldMappingNeedsSave />);
    const nativeConfirm = mock((_message?: string) => true);
    window.confirm = nativeConfirm;
    fireEvent.click(view.getByTestId("teacher-topic-next"));
    const discardDialog = await view.findByTestId("teacher-topic-discard-dialog");
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(discardDialog.textContent).toContain("未保存的字典修改将被丢弃");
    fireEvent.click(view.getByTestId("teacher-topic-discard-cancel"));
    await waitFor(() => expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull());
    expect(save).not.toHaveBeenCalled();
    expect(label.value).toBe("尚未保存的标签");

    fireEvent.click(view.getByTestId("teacher-topic-save-mapping"));
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-confirm"));
    await view.findByTestId("teacher-topic-save-error");
    expect(save).toHaveBeenCalledWith(false);
    expect(label.value).toBe("尚未保存的标签");
    expect((view.getByTestId("teacher-topic-mapping-others-group") as HTMLInputElement).checked).toBe(true);
    expect(label.disabled).toBe(true);
    // Reverting the mapping restores access to the same unsaved dictionary.
    view.rerender(<TopicWizardDialog {...props} />);
    expect(label.disabled).toBe(false);
    expect(label.value).toBe("尚未保存的标签");
});

for (const kind of ["mean", "proportion"] as const) test(`${kind}: target selection precedes research text without changing existing values`, () => {
    const target = kind === "mean" ? { kind, field: "score" } : { kind, field: "group", value: "A" };
    const contract = { version: 1 as const, target, researchQuestion: "教师自定义的研究问题", targetPopulation: "本校全体学生", unitOfAnalysis: "一名学生" };
    const view = render(<TopicWizardDialog {...makeProps({
        currentStep: 3,
        fieldMapping: { ...completeMapping, others: ["group"], analysisTarget: target, studyContract: contract },
        excelInfo: { rowCount: 120, colCount: 3, columns: ["id", "score", "group"], preview: [], columnValues: { group: ["A", "B"] } },
    })} />);
    const question = view.getByTestId("teacher-contract-question") as HTMLTextAreaElement;
    const field = view.getByTestId(kind === "mean" ? "teacher-topic-analysis-field" : "teacher-topic-analysis-value");
    expect(field.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(question.value).toBe("教师自定义的研究问题");
    expect((view.getByTestId("teacher-contract-population") as HTMLInputElement).value).toBe("本校全体学生");
});

test("missing numeric roles explain the prerequisite and disable the mean option", () => {
    const view = render(<TopicWizardDialog {...makeProps({ currentStep: 3 })} />);
    expect(view.getByText(/均值需先在上方选择数值变量/)).toBeTruthy();
    fireEvent.click(view.getByTestId("teacher-topic-analysis-kind"));
    expect(view.getByRole("option", { name: "均值" }).getAttribute("aria-disabled")).toBe("true");
    expect((view.getByTestId("teacher-contract-question") as HTMLTextAreaElement).disabled).toBe(true);
});

test("server hydration is clean, but a failed save does not clear unsaved changes", async () => {
    const back = mock(() => {});
    const save = mock(async () => { throw new Error("offline"); });
    const props = makeProps({ currentStep: 7, setCurrentStep: back, onSaveWeights: save });
    const view = render(<TopicWizardDialog {...props} loadingDetail />);
    const loaded = { questionnaire: 20, process: 35, report: 45 };
    view.rerender(<TopicWizardDialog {...props} weightConfig={loaded} />);
    const nativeConfirm = mock(() => true);
    window.confirm = nativeConfirm;
    fireEvent.click(view.getByTestId("teacher-topic-prev"));
    expect(back).toHaveBeenCalledTimes(1);
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull();
    view.rerender(<TopicWizardDialog {...props} weightConfig={{ questionnaire: 25, process: 35, report: 40 }} />);
    fireEvent.click(view.getByTestId("teacher-topic-finish"));
    await view.findByTestId("teacher-topic-save-error");
    fireEvent.click(view.getByTestId("teacher-topic-prev"));
    expect(nativeConfirm).not.toHaveBeenCalled();
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-cancel"));
    await waitFor(() => expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull());
    expect(back).toHaveBeenCalledTimes(1);
});

test("editing jumps directly without saving or implying earlier sections are complete", () => {
    const jump = mock(() => {});
    const save = mock(() => {});
    const props = makeProps({ mode: "edit", editingTopicId: 7, setCurrentStep: jump, onSubmitTopic: save });
    const view = render(<TopicWizardDialog {...props} />);
    fireEvent.click(view.getByRole("button", { name: "编辑评分规则" }));
    expect(jump).toHaveBeenCalledWith(7);
    expect(save).not.toHaveBeenCalled();
    view.rerender(<TopicWizardDialog {...props} currentStep={7} />);
    expect(view.getByTestId("teacher-topic-step-1").textContent).toBe("1");
    expect(view.getByTestId("teacher-topic-step-1").querySelector("svg")).toBeNull();
    view.rerender(<TopicWizardDialog {...props} mode="create" />);
    expect(view.queryByTestId("teacher-topic-jump-7")).toBeNull();
});

test("jumping from basic information confirms discard and restores both fields", async () => {
    const jump = mock(() => {});
    const name = mock(() => {});
    const description = mock(() => {});
    const props = makeProps({ mode: "edit", editingTopicId: 7, setCurrentStep: jump, setNewTopicName: name, setNewTopicDesc: description });
    const view = render(<TopicWizardDialog {...props} />);
    const nativeConfirm = mock(() => true);
    window.confirm = nativeConfirm;
    view.rerender(<TopicWizardDialog {...props} newTopicName="尚未保存" newTopicDesc="新的背景" />);
    fireEvent.click(view.getByTestId("teacher-topic-jump-6"));
    expect(nativeConfirm).not.toHaveBeenCalled();
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-cancel"));
    await waitFor(() => expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull());
    expect(jump).not.toHaveBeenCalled();
    expect(name).not.toHaveBeenCalled();

    fireEvent.click(view.getByTestId("teacher-topic-jump-6"));
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-confirm"));
    expect(name).toHaveBeenCalledWith("咖啡馆调查");
    expect(description).toHaveBeenCalledWith("");
    expect(jump).toHaveBeenCalledWith(6);
    expect(nativeConfirm).not.toHaveBeenCalled();
});

test("field search filters long lists without changing roles or the research target", () => {
    const update = mock(() => {});
    const columns = ["id", "score", "Area", "category", ...Array.from({ length: 60 }, (_, i) => `extra_${i}`)];
    const props = makeProps({ currentStep: 3, columns, fieldMapping: { ...completeMapping, stratified: ["Area"], others: ["category"] }, setFieldMapping: update });
    const view = render(<TopicWizardDialog {...props} />);
    fireEvent.change(view.getByLabelText("查找字段"), { target: { value: " AREA " } });
    expect(view.getByTestId("teacher-topic-mapping-stratified-Area")).toBeTruthy();
    expect(view.queryByTestId("teacher-topic-mapping-numeric-score")).toBeNull();
    expect(view.getByTestId("teacher-topic-analysis-field").textContent).toContain("score");
    fireEvent.change(view.getByLabelText("查找字段"), { target: { value: "missing" } });
    expect(view.getAllByText("没有符合条件的字段")).toHaveLength(3);
    fireEvent.click(view.getByText("显示全部字段"));
    expect((view.getByTestId("teacher-topic-mapping-numeric-score") as HTMLInputElement).checked).toBe(true);
    expect(view.getByTestId("teacher-topic-mapping-others-extra_59")).toBeTruthy();
    expect(document.querySelector("#teacher-field-search + label input") === view.getByLabelText("仅看已选")).toBe(true);
    fireEvent.click(view.getByLabelText("仅看已选"));
    expect(view.queryByTestId("teacher-topic-mapping-numeric-Area")).toBeNull();
    expect(view.queryByTestId("teacher-topic-mapping-others-extra_59")).toBeNull();
    expect((view.getByTestId("teacher-topic-mapping-stratified-Area") as HTMLInputElement).checked).toBe(true);
    expect((view.getByTestId("teacher-topic-mapping-others-category") as HTMLInputElement).checked).toBe(true);
    expect(update).not.toHaveBeenCalled();
    view.rerender(<TopicWizardDialog {...props} open={false} />);
    view.rerender(<TopicWizardDialog {...props} />);
    expect((view.getByLabelText("仅看已选") as HTMLInputElement).checked).toBe(false);
    expect(view.getByTestId("teacher-topic-mapping-others-extra_59")).toBeTruthy();
});

test("jump navigation respects missing population, load failures and ongoing saves", async () => {
    const props = makeProps({ mode: "edit", editingTopicId: 7 });
    const view = render(<TopicWizardDialog {...props} />);
    expect((view.getByTestId("teacher-topic-jump-3") as HTMLButtonElement).disabled).toBe(true);
    expect((view.getByTestId("teacher-topic-jump-6") as HTMLButtonElement).disabled).toBe(false);
    view.rerender(<TopicWizardDialog {...props} detailError="加载失败" />);
    expect((view.getByTestId("teacher-topic-jump-6") as HTMLButtonElement).disabled).toBe(true);
    let finish!: () => void;
    view.rerender(<TopicWizardDialog {...props} onSubmitTopic={() => new Promise<void>(resolve => { finish = resolve; })} />);
    fireEvent.click(view.getByTestId("teacher-topic-next"));
    expect((view.getByTestId("teacher-topic-jump-7") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => finish());
    expect((view.getByTestId("teacher-topic-jump-7") as HTMLButtonElement).disabled).toBe(false);
});

test("step 4 fieldworkConfig edits trigger dirty protection, clamp bounds, guard NaN, and drop stale stratumField", async () => {
    const back = mock(() => {});
    const policy = buildDefaultSamplingPolicy();
    policy.methods.pps = "disabled";
    policy.methods.stratified = "disabled";
    const restorePolicy = mock(() => {});
    const initialFw: Props["fieldworkConfig"] = {
        version: 1,
        preset: "stratum_differential",
        baseUnitNonResponseRate: 0.16,
        stratumField: "removed_stratum",
        stratumNonResponseRates: { A: 0.25 },
        baseSpeederRate: 0.06,
        baseStraightlinerRate: 0.05,
        baseItemSkipRate: 0.02,
        contactCostPerUnit: 4,
        incentiveCostPerComplete: 15,
    };
    let fwState: Props["fieldworkConfig"] = structuredClone(initialFw);
    const setFw: Props["setFieldworkConfig"] = mock((updater) => {
        fwState = typeof updater === "function" ? updater(fwState) : updater;
    });

    const props = makeProps({
        currentStep: 4,
        fieldMapping: completeMapping,
        samplingPolicy: policy,
        setSamplingPolicy: restorePolicy,
        fieldworkConfig: fwState,
        setFieldworkConfig: setFw,
        setCurrentStep: back,
    });
    const view = render(<TopicWizardDialog {...props} />);

    fireEvent.change(view.getByTestId("teacher-topic-fw-nrr"), { target: { value: "95" } });
    expect(fwState.baseUnitNonResponseRate).toBe(0.75);
    expect(fwState.preset).toBe("balanced");
    expect(fwState.stratumField).toBeUndefined();
    expect(fwState.stratumNonResponseRates).toBeUndefined();

    fireEvent.change(view.getByTestId("teacher-topic-fw-speeder"), { target: { value: "1e309" } });
    expect(Number.isFinite(fwState.baseSpeederRate)).toBe(true);
    expect(fwState.baseSpeederRate).toBe(0.06);

    fireEvent.change(view.getByTestId("teacher-topic-fw-contact-cost"), { target: { value: "999999" } });
    expect(fwState.contactCostPerUnit).toBe(10_000);

    fireEvent.change(view.getByTestId("teacher-topic-fw-incentive-cost"), { target: { value: "-20" } });
    expect(fwState.incentiveCostPerComplete).toBe(0);

    view.rerender(<TopicWizardDialog {...props} fieldworkConfig={fwState} />);
    const nativeConfirm = mock(() => true);
    window.confirm = nativeConfirm;
    fireEvent.click(view.getByTestId("teacher-topic-prev"));
    expect(nativeConfirm).not.toHaveBeenCalled();
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-cancel"));
    await waitFor(() => expect(view.queryByTestId("teacher-topic-discard-dialog")).toBeNull());
    expect(back).not.toHaveBeenCalled();

    fireEvent.click(view.getByTestId("teacher-topic-prev"));
    await view.findByTestId("teacher-topic-discard-dialog");
    fireEvent.click(view.getByTestId("teacher-topic-discard-confirm"));
    expect(restorePolicy).toHaveBeenCalledWith(policy);
    expect(fwState).toEqual(initialFw);
    expect(back).toHaveBeenCalledWith(3);
    expect(nativeConfirm).not.toHaveBeenCalled();
});

test("step 7 weight inputs ignore non-finite values so total weight never becomes NaN", () => {
    let weights = { questionnaire: 30, process: 30, report: 40 };
    const props = makeProps({
        currentStep: 7,
        weightConfig: weights,
        setWeightConfig: (updater) => {
            weights = typeof updater === "function" ? updater(weights) : updater;
        },
    });
    const view = render(<TopicWizardDialog {...props} />);
    fireEvent.change(view.getByTestId("teacher-topic-weight-questionnaire"), { target: { value: "1e309" } });
    expect(weights.questionnaire).toBe(30);
    fireEvent.change(view.getByTestId("teacher-topic-weight-questionnaire"), { target: { value: "" } });
    expect(weights.questionnaire).toBe(0);
    view.rerender(<TopicWizardDialog {...props} weightConfig={weights} />);
    expect(view.container.textContent).not.toContain("NaN");
    expect(view.getByText("70%")).toBeTruthy();
});

test("step 7 renders 100% cleanly for decimal hundredth weights and flags >2 decimal places", () => {
    const view = render(<TopicWizardDialog {...makeProps({
        currentStep: 7,
        weightConfig: { questionnaire: 10.03, process: 57.98, report: 31.99 },
    })} />);
    expect(view.container.textContent).not.toContain("99.99999999999999");
    const totalBadge = view.getByText("100%");
    expect(totalBadge.className).toContain("text-success");
    expect(view.getByTestId("teacher-topic-weight-questionnaire").getAttribute("aria-invalid")).toBe("false");
    expect(view.getByTestId("teacher-topic-weight-process").getAttribute("aria-invalid")).toBe("false");
    expect(view.getByTestId("teacher-topic-weight-report").getAttribute("aria-invalid")).toBe("false");

    view.rerender(<TopicWizardDialog {...makeProps({
        currentStep: 7,
        weightConfig: { questionnaire: 10.004, process: 59.996, report: 30 },
    })} />);
    expect(view.getByText("分项权重最多保留两位小数")).toBeTruthy();
    expect(view.getByTestId("teacher-topic-weight-questionnaire").getAttribute("aria-invalid")).toBe("true");
});

test("footer hint explains disabled prerequisites on steps 2, 3 and 4 and clears when satisfied", () => {
    const step2 = render(<TopicWizardDialog {...makeProps({ currentStep: 2, excelInfo: null })} />);
    expect(step2.getByTestId("teacher-topic-footer-hint").textContent).toContain("请先上传并确认总体数据文件");
    step2.unmount();

    const step3 = render(<TopicWizardDialog {...makeProps({ currentStep: 3, fieldMapping: { stratified: [], numeric: [], others: [] } })} />);
    expect(step3.getByTestId("teacher-topic-footer-hint").textContent).toContain("选择 1 个标识符字段");
    step3.rerender(<TopicWizardDialog {...makeProps({ currentStep: 3, fieldMapping: completeMapping })} />);
    expect(step3.queryByTestId("teacher-topic-footer-hint") === null).toBe(true);
    step3.unmount();

    const step4 = render(<TopicWizardDialog {...makeProps({ currentStep: 4, fieldMapping: completeMapping })} />);
    expect(step4.getByTestId("teacher-topic-footer-hint").textContent).toContain("PPS");
});

test("step 4 preset switching updates rates, renders stratum sliders when stratified, and disables stratum preset without strata", () => {
    const policy = buildDefaultSamplingPolicy();
    policy.methods.pps = "disabled";
    policy.methods.stratified = "disabled";

    const noStrata = render(<TopicWizardDialog {...makeProps({
        currentStep: 4,
        fieldMapping: completeMapping,
        samplingPolicy: policy,
        setFieldworkConfig: () => undefined,
    })} />);
    expect(noStrata.getByTestId("teacher-topic-fw-no-strata-hint").textContent).toContain("未映射分层变量");
    fireEvent.click(noStrata.getByTestId("teacher-topic-fw-preset"));
    expect(noStrata.getByRole("option", { name: "细分客群差异化拒访" }).getAttribute("aria-disabled")).toBe("true");
    noStrata.unmount();

    let fw: NonNullable<Props["fieldworkConfig"]> = {
        version: 1,
        preset: "balanced",
        baseUnitNonResponseRate: 0.16,
        baseSpeederRate: 0.06,
        baseStraightlinerRate: 0.05,
        baseItemSkipRate: 0.02,
        contactCostPerUnit: 4,
        incentiveCostPerComplete: 15,
    };
    const stratifiedMapping: FieldMappingState = {
        ...completeMapping,
        stratified: ["会员等级"],
    };
    const excelInfo = {
        rowCount: 60,
        colCount: 3,
        columns: ["id", "score", "会员等级"],
        preview: [],
        columnValues: { 会员等级: ["普通会员", "银卡会员", "黑金会员"] },
    };
    const props = makeProps({
        currentStep: 4,
        fieldMapping: stratifiedMapping,
        excelInfo,
        samplingPolicy: { ...policy, methods: { ...policy.methods, stratified: "optional" } },
        fieldworkConfig: fw,
        setFieldworkConfig: (updater) => { fw = typeof updater === "function" ? updater(fw) : updater; },
    });
    const view = render(<TopicWizardDialog {...props} />);
    expect(view.queryByTestId("teacher-topic-fw-no-strata-hint") === null).toBe(true);

    fireEvent.click(view.getByTestId("teacher-topic-fw-preset"));
    fireEvent.click(view.getByRole("option", { name: "细分客群差异化拒访" }));
    expect(fw.preset).toBe("stratum_differential");
    expect(fw.stratumField).toBe("会员等级");
    expect(fw.baseUnitNonResponseRate).toBe(0.22);
    expect(Object.keys(fw.stratumNonResponseRates ?? {})).toEqual(["普通会员", "银卡会员", "黑金会员"]);

    view.rerender(<TopicWizardDialog {...props} fieldworkConfig={fw} />);
    expect(view.getByTestId("teacher-topic-fw-strata-panel")).toBeTruthy();
    expect(view.getByTestId("teacher-topic-fw-preset-summary").textContent).toContain("无回答偏倚");

    fireEvent.change(view.getByTestId("teacher-topic-fw-stratum-rate-普通会员"), { target: { value: "42" } });
    expect(fw.stratumNonResponseRates?.["普通会员"]).toBe(0.42);
});

test("step 6 one-click question generator builds matching recommended questions from mapped fields", () => {
    let questions: Props["recommendQuestions"] = [];
    const mapping: FieldMappingState = {
        identifier: "编号",
        numeric: ["单杯客单价"],
        stratified: ["城市线级"],
        others: ["是否复购"],
        analysisTarget: { kind: "mean", field: "单杯客单价" },
    };
    const excelInfo = {
        rowCount: 30,
        colCount: 4,
        columns: ["编号", "单杯客单价", "城市线级", "是否复购"],
        preview: [],
        columnValues: {
            城市线级: ["一线城市", "二线城市"],
            是否复购: ["是", "否"],
        },
    };
    const props = makeProps({
        currentStep: 6,
        fieldMapping: mapping,
        excelInfo,
        recommendQuestions: questions,
        setRecommendQuestions: (updater) => { questions = typeof updater === "function" ? updater(questions) : updater; },
    });
    const view = render(<TopicWizardDialog {...props} />);
    fireEvent.click(view.getByTestId("teacher-topic-question-generate"));
    expect(questions.map((q) => q.type)).toEqual(["numeric", "single", "boolean"]);
    expect(questions[1]?.options).toEqual(["一线城市", "二线城市"]);
});

test("TopicWizardDialog maintains at most one primary Filled CTA across steps and Step 3 dictionary dirty states", async () => {
    const props = makeProps({
        editingTopicId: 7,
        currentStep: 3,
        columns: ["id", "score"],
        fieldMapping: completeMapping,
        fieldMappingNeedsSave: true,
    });
    const view = render(<TopicWizardDialog {...props} />);
    const dialog = view.getByRole("dialog");

    // Step 3 with unsaved mapping: save-mapping inside notice is secondary, footer next is the sole default CTA.
    await view.findByLabelText("score 标签");
    expect(view.getByTestId("teacher-topic-save-mapping").getAttribute("data-variant")).toBe("secondary");
    expect(dialog.querySelectorAll('[data-slot="button"][data-variant="default"]')).toHaveLength(1);
    expect(view.getByTestId("teacher-topic-next").getAttribute("data-variant")).toBe("default");

    // Step 3 with saved mapping & clean dictionary: dictionary save is outline, footer next is default.
    view.rerender(<TopicWizardDialog {...props} fieldMappingNeedsSave={false} />);
    expect(view.getByRole("button", { name: "明确确认并保存" }).getAttribute("data-variant")).toBe("outline");
    expect(dialog.querySelectorAll('[data-slot="button"][data-variant="default"]')).toHaveLength(1);

    // Step 3 with dirty dictionary blocking next: dictionary save promotes to default, footer next drops to outline.
    fireEvent.change(view.getByLabelText("score 标签"), { target: { value: "新分数标签" } });
    await waitFor(() => expect(view.getByRole("button", { name: "明确确认并保存" }).getAttribute("data-variant")).toBe("default"));
    expect(view.getByTestId("teacher-topic-next").getAttribute("data-variant")).toBe("outline");
    expect(dialog.querySelectorAll('[data-slot="button"][data-variant="default"]')).toHaveLength(1);

    // Step 6: "+ 添加题目" is secondary Tonal, footer next is the sole default CTA.
    view.rerender(<TopicWizardDialog {...makeProps({ editingTopicId: 7, currentStep: 6, fieldMapping: completeMapping })} />);
    expect(view.getByTestId("teacher-topic-question-add").getAttribute("data-variant")).toBe("secondary");
    expect(dialog.querySelectorAll('[data-slot="button"][data-variant="default"]')).toHaveLength(1);
    for (const btn of dialog.querySelectorAll('[data-slot="button"]')) {
        expect(btn.className).not.toContain("w-full");
    }
});

test("step 6 generator respects confirmed variableDictionary: excludes missing codes, preserves units, handles negative numerics and >10 categories without silent truncation", () => {
    let questions: Props["recommendQuestions"] = [];
    const cats22 = Array.from({ length: 22 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`);
    const cats14 = Array.from({ length: 14 }, (_, i) => `S${String(i + 1).padStart(2, "0")}`);
    const confirmedDictionary: VariableDictionary = {
        source: "confirmed-v13",
        revision: 3,
        variables: [
            { field: "id", label: "编号", unit: "", kind: "identifier", categories: [], missing: [] },
            {
                field: "cat22",
                label: "核心22类目",
                unit: "",
                kind: "nominal",
                categories: cats22.map((c) => ({ value: c, label: c })),
                missing: [null, "NA"],
            },
            {
                field: "net_delta",
                label: "净变化额",
                unit: "万元",
                kind: "continuous",
                categories: [],
                missing: [null, -999],
            },
            {
                field: "spend",
                label: "消费支出",
                unit: "元",
                kind: "continuous",
                categories: [],
                missing: [null, -1],
            },
            {
                field: "channel",
                label: "触达渠道",
                unit: "",
                kind: "nominal",
                categories: [
                    { value: "ONLINE", label: "线上官方" },
                    { value: "STORE", label: "线下门店" },
                ],
                missing: [null, "NA"],
            },
            {
                field: "sub_region",
                label: "十四区县",
                unit: "",
                kind: "nominal",
                categories: cats14.map((c) => ({ value: c, label: c })),
                missing: [null],
            },
        ],
    };

    const mapping: FieldMappingState = {
        identifier: "id",
        numeric: ["net_delta", "spend"],
        stratified: ["channel"],
        others: ["cat22", "sub_region"],
        analysisTarget: { kind: "proportion", field: "cat22", value: "C01" },
    };
    const excelInfo = {
        rowCount: 100,
        colCount: 6,
        columns: ["id", "cat22", "net_delta", "spend", "channel", "sub_region"],
        preview: [],
        columnValues: {
            cat22: [...cats22, "NA"],
            net_delta: ["-15.5", "0", "32.25", "-999"],
            spend: ["-1", "10", "25.5"],
            channel: ["ONLINE", "STORE", "NA"],
            sub_region: cats14,
        },
    };

    const props = makeProps({
        currentStep: 6,
        fieldMapping: mapping,
        excelInfo,
        variableDictionary: confirmedDictionary,
        recommendQuestions: questions,
        setRecommendQuestions: (updater) => { questions = typeof updater === "function" ? updater(questions) : updater; },
    });

    const view = render(<TopicWizardDialog {...props} />);
    fireEvent.click(view.getByTestId("teacher-topic-question-generate"));

    // Primary target cat22 gets full 22 canonical options (excluding "NA", never truncated to 10)
    const qCat22 = questions.find((q) => q.content.includes("核心22类目"));
    expect(qCat22?.type).toBe("single");
    expect(qCat22?.options).toEqual(cats22);
    expect(qCat22?.options).not.toContain("NA");

    // Negative continuous variable preserves confirmed unit and omits numericMin: 0
    const qDelta = questions.find((q) => q.content.includes("净变化额"));
    expect(qDelta?.type).toBe("numeric");
    expect(qDelta?.unit).toBe("万元");
    expect(qDelta?.numericMin).toBeUndefined();
    expect(qDelta?.decimalPlaces).toBe(2);

    // Non-negative continuous variable (where only declared missing code -1 is negative) preserves unit and keeps numericMin: 0
    const qSpend = questions.find((q) => q.content.includes("消费支出"));
    expect(qSpend?.type).toBe("numeric");
    expect(qSpend?.unit).toBe("元");
    expect(qSpend?.numericMin).toBe(0);

    // Categorical variable uses confirmed canonical labels and excludes declared missing "NA"
    const qChannel = questions.find((q) => q.content.includes("触达渠道"));
    expect(qChannel?.type).toBe("single");
    expect(qChannel?.options).toEqual(["线上官方", "线下门店"]);

    // Non-target >10-category field is skipped with an explicit notice instead of silently truncating to 10
    expect(questions.some((q) => q.content.includes("十四区县") || q.content.includes("sub_region"))).toBe(false);
    const notice = view.getByTestId("teacher-topic-question-generate-notice");
    expect(notice.textContent).toContain("十四区县");
    expect(notice.textContent).toContain("跳过");

    // Generated recommended questions (including 22-option primary target) pass server payload validation
    expect(parseRecommendQuestionsPayload(questions).ok).toBe(true);
});

test("step navigation and step 2 data preview are keyboard focusable with scope=col table headers", async () => {
    const view = render(<TopicWizardDialog {...makeProps({
        mode: "create",
        currentStep: 2,
        excelInfo: {
            rowCount: 120,
            colCount: 3,
            columns: ["编号", "行业", "支出"],
            preview: [{ 编号: "C01", 行业: "零售", 支出: 120 }],
        },
    })} />);

    const stepNav = view.getByTestId("teacher-topic-step-navigation");
    expect(stepNav.getAttribute("role")).toBe("region");
    expect(stepNav.getAttribute("tabindex")).toBe("0");
    expect(stepNav.getAttribute("aria-label")).toBe("实验模板配置步骤导航");
    expect(stepNav.className).toContain("focus-visible:ring-2");

    const previewRegion = view.getByTestId("teacher-topic-wizard-data-preview");
    expect(previewRegion.getAttribute("role")).toBe("region");
    expect(previewRegion.getAttribute("tabindex")).toBe("0");
    expect(previewRegion.getAttribute("aria-label")).toBe("总体数据预览表格，可横向滚动");
    expect(previewRegion.className).toContain("focus-visible:ring-2");
    const headers = previewRegion.querySelectorAll("th");
    expect(headers).toHaveLength(3);
    for (const th of headers) {
        expect(th.getAttribute("scope")).toBe("col");
    }
    expect(await getAccessibilityViolations(view.getByRole("dialog"))).toEqual([]);
});

test("step 4 preset select uses full width and step 5 uses a localized Chinese upload trigger with accept and value reset", async () => {
    const step4 = render(<TopicWizardDialog {...makeProps({
        currentStep: 4,
        fieldMapping: completeMapping,
        setFieldworkConfig: () => undefined,
    })} />);
    expect(step4.getByTestId("teacher-topic-fw-preset").className).toContain("w-full");
    step4.unmount();

    const upload = mock((_file: File) => undefined);
    const step5 = render(<TopicWizardDialog {...makeProps({
        editingTopicId: 7,
        currentStep: 5,
        onAttachmentUpload: upload,
    })} />);
    const input = step5.getByTestId("teacher-topic-attachment-file") as HTMLInputElement;
    expect(input.className).toContain("hidden");
    expect(input.getAttribute("accept")).toContain(".pdf");
    expect(input.getAttribute("accept")).toContain(".docx");
    expect(input.getAttribute("accept")).toContain(".png");
    expect(input.getAttribute("accept")).toContain(".mp4");

    const selectButton = step5.getByRole("button", { name: "选择附件文件" });
    const click = mock(() => undefined);
    input.click = click;
    fireEvent.click(selectButton);
    expect(click).toHaveBeenCalledTimes(1);

    expect(step5.getByText(/支持 PDF、Word、PPT/)).toBeTruthy();

    const file = new File(["%PDF-1.4"], "guide.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(upload).toHaveBeenCalledWith(file);
    expect(input.value).toBe("");
    expect(await getAccessibilityViolations(step5.getByRole("dialog"))).toEqual([]);
});

test("TopicWizardDialog applies MD3 tonal step rail, Step 3 three-zone hierarchy, Step 4 state-tinted policy cards, and Step 7 stacked weight bar", async () => {
    const step3 = render(<TopicWizardDialog {...makeProps({
        mode: "create",
        editingTopicId: 7,
        currentStep: 3,
        columns: ["id", "score"],
        fieldMapping: completeMapping,
        excelInfo: { rowCount: 120, colCount: 2, columns: ["id", "score"], preview: [] },
    })} />);

    // Tonal step rail with success completed steps + primary-container active pill
    const stepNav = step3.getByTestId("teacher-topic-step-navigation");
    expect(stepNav.className).toContain("bg-surface-container");
    expect(step3.getByTestId("teacher-topic-step-1").className).toContain("bg-success-muted");
    expect(step3.getByTestId("teacher-topic-step-1").className).toContain("text-success");
    expect(step3.getByTestId("teacher-topic-step-3").parentElement?.className).toContain("bg-primary-container");

    // Step 3 3-zone hierarchy: recommendation callout -> elevated StudyContractEditor -> recessed VariableDictionaryEditor
    const callout = step3.getByTestId("teacher-topic-recommend-callout");
    expect(callout.className).toContain("bg-primary-muted");
    expect(callout.className).toContain("border-primary-border");

    const contractCard = step3.getByTestId("teacher-study-contract-editor");
    expect(contractCard.className).toContain("border-primary-border");
    expect(contractCard.className).toContain("shadow-surface");

    const labelInput = await step3.findByLabelText("score 标签");
    const dictDetails = step3.getByTestId("teacher-variable-dictionary");
    await waitFor(() => expect(dictDetails.getAttribute("data-dictionary-state")).toBe("confirmed"));
    expect(dictDetails.className).toContain("bg-surface-container-low");
    expect(dictDetails.className).toContain("border-success-border");

    fireEvent.change(labelInput, { target: { value: "已修改未保存标签" } });
    await waitFor(() => expect(dictDetails.getAttribute("data-dictionary-state")).toBe("dirty"));
    expect(dictDetails.className).toContain("border-warning-border");
    expect(dictDetails.className).toContain("bg-warning-muted");
    step3.unmount();

    // Step 4 state-tinted sampling policy cards
    const policy = buildDefaultSamplingPolicy();
    policy.methods.simple = "required";
    policy.methods.systematic = "optional";
    policy.methods.pps = "disabled";
    policy.methods.stratified = "disabled";
    const step4 = render(<TopicWizardDialog {...makeProps({
        currentStep: 4,
        fieldMapping: completeMapping,
        samplingPolicy: policy,
    })} />);
    const simpleCard = step4.getByTestId("teacher-topic-sampling-card-simple");
    const systematicCard = step4.getByTestId("teacher-topic-sampling-card-systematic");
    const ppsCard = step4.getByTestId("teacher-topic-sampling-card-pps");
    expect(simpleCard.className).toContain("bg-primary-muted");
    expect(simpleCard.className).toContain("border-primary-border");
    expect(systematicCard.className).toContain("bg-surface-container-lowest");
    expect(ppsCard.className).toContain("bg-surface-container");
    step4.unmount();

    // Step 7 3-color stacked proportional weight bar + valid/invalid tonal summary
    const step7 = render(<TopicWizardDialog {...makeProps({
        currentStep: 7,
        weightConfig: { questionnaire: 25, process: 35, report: 40 },
    })} />);
    const bar = step7.getByTestId("teacher-topic-weight-bar");
    expect(bar.querySelector(".bg-chart-2")).toBeTruthy();
    expect(bar.querySelector(".bg-chart-3")).toBeTruthy();
    expect(bar.querySelector(".bg-chart-4")).toBeTruthy();
    expect(step7.getByTestId("teacher-topic-weight-summary").className).toContain("bg-success-muted");

    step7.rerender(<TopicWizardDialog {...makeProps({
        currentStep: 7,
        weightConfig: { questionnaire: 25, process: 35, report: 20 },
    })} />);
    expect(step7.getByTestId("teacher-topic-weight-summary").className).toContain("bg-destructive-muted");
    expect(await getAccessibilityViolations(step7.getByRole("dialog"))).toEqual([]);
});
