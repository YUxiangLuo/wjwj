import { useState, useEffect, useId } from "react";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, GripVertical } from "lucide-react";
import type { Question, QuestionSection, QuestionType } from "@/lib/questionnaire-types";
import type { VariableDictionary } from "@/domain/variables/types";
import { QUESTION_SECTION_LABELS } from "@/lib/questionnaire-templates";
import { getDuplicateOptionIndexes } from "@/lib/questionnaire-options";
import { bindingCategories, questionSignature } from "@/domain/variables/question-binding";
import {
    DICTIONARY_MAX_SINGLE_OPTIONS,
    hasNonEmptyVariableBinding,
    STANDARD_MAX_CHOICE_OPTIONS,
} from "@/lib/validate-question";

interface QuestionEditorProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    question?: Question;
    dictionary?: VariableDictionary | null;
    allowExtendedSingleOptions?: boolean;
    onSave: (question: Question) => void;
}

const questionTypeLabels: Record<QuestionType, string> = {
    boolean: "是/否题",
    single: "单选题",
    multiple: "多选题",
    scale: "评分题",
    numeric: "数值题",
};

const questionTypeDescriptions: Record<QuestionType, string> = {
    boolean: "固定「是」「否」两个选项",
    single: "从多个选项中选择一个",
    multiple: "从多个选项中选择多个",
    scale: "有序评分题，可选择常用的 Likert 型题项或一般评分预设",
    numeric: "输入指定单位和精度的数值",
};

interface LikertPreset {
    label: string;
    scaleMin: number;
    scaleMax: number;
    scaleMinLabel: string;
    scaleMaxLabel: string;
}

const LIKERT_PRESETS: LikertPreset[] = [
    { label: "5点 Likert 型题项（非常不同意—非常同意）", scaleMin: 1, scaleMax: 5, scaleMinLabel: "非常不同意", scaleMaxLabel: "非常同意" },
    { label: "5点评分（非常不满意—非常满意）", scaleMin: 1, scaleMax: 5, scaleMinLabel: "非常不满意", scaleMaxLabel: "非常满意" },
    { label: "5点评分（从不—总是）", scaleMin: 1, scaleMax: 5, scaleMinLabel: "从不", scaleMaxLabel: "总是" },
    { label: "7点 Likert 型题项（非常不同意—非常同意）", scaleMin: 1, scaleMax: 7, scaleMinLabel: "非常不同意", scaleMaxLabel: "非常同意" },
    { label: "7点评分（非常不满意—非常满意）", scaleMin: 1, scaleMax: 7, scaleMinLabel: "非常不满意", scaleMaxLabel: "非常满意" },
    { label: "10点评分（非常不满意—非常满意）", scaleMin: 1, scaleMax: 10, scaleMinLabel: "非常不满意", scaleMaxLabel: "非常满意" },
];

function generateId(): string {
    return `q_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

function parseStrictNumber(raw: string): number {
    const trimmed = raw.trim();
    if (!trimmed) return Number.NaN;
    return Number(trimmed);
}

function formatOptionPrefix(index: number): string {
    return index < 26 ? `${String.fromCharCode(65 + index)}.` : `${index + 1}.`;
}

export function QuestionEditor({
    open,
    onOpenChange,
    question,
    dictionary,
    allowExtendedSingleOptions = false,
    onSave,
}: QuestionEditorProps) {
    const isEditing = !!question;
    const optionErrorId = useId();

    const [type, setType] = useState<QuestionType>(question?.type ?? "single");
    const [content, setContent] = useState(question?.content ?? "");
    const [section, setSection] = useState<QuestionSection>(question?.section ?? "main");
    const [options, setOptions] = useState<string[]>(question?.options ?? ["", ""]);
    const [minSelect, setMinSelect] = useState(question?.minSelect ?? 1);
    const [maxSelect, setMaxSelect] = useState(question?.maxSelect ?? 3);
    const [scaleMin, setScaleMin] = useState(String(question?.scaleMin ?? 1));
    const [scaleMax, setScaleMax] = useState(String(question?.scaleMax ?? 5));
    const [scaleMinLabel, setScaleMinLabel] = useState(question?.scaleMinLabel ?? "非常不同意");
    const [scaleMaxLabel, setScaleMaxLabel] = useState(question?.scaleMaxLabel ?? "非常同意");
    const [unit, setUnit] = useState(question?.unit ?? "");
    const [numericMin, setNumericMin] = useState(question?.numericMin?.toString() ?? "");
    const [numericMax, setNumericMax] = useState(question?.numericMax?.toString() ?? "");
    const [decimalPlaces, setDecimalPlaces] = useState(question?.decimalPlaces ?? 0);
    const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

    const dirty = JSON.stringify([
        isEditing ? type : "single",
        content,
        section,
        options,
        minSelect,
        maxSelect,
        scaleMin,
        scaleMax,
        scaleMinLabel,
        scaleMaxLabel,
        unit,
        numericMin,
        numericMax,
        decimalPlaces,
    ]) !== JSON.stringify([
        isEditing ? (question?.type ?? "single") : "single",
        question?.content ?? "",
        question?.section ?? "main",
        question?.options ?? ["", ""],
        question?.minSelect ?? 1,
        question?.maxSelect ?? 3,
        String(question?.scaleMin ?? 1),
        String(question?.scaleMax ?? 5),
        question?.scaleMinLabel ?? "非常不同意",
        question?.scaleMaxLabel ?? "非常同意",
        question?.unit ?? "",
        question?.numericMin?.toString() ?? "",
        question?.numericMax?.toString() ?? "",
        question?.decimalPlaces ?? 0,
    ]);
    const requestOpenChange = (nextOpen: boolean) => {
        if (!nextOpen && dirty) {
            setDiscardConfirmOpen(true);
            return;
        }
        setDiscardConfirmOpen(false);
        onOpenChange(nextOpen);
    };
    useEffect(() => {
        if (!open || !dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [open, dirty]);

    useEffect(() => {
        setDiscardConfirmOpen(false);
        if (question) {
            setType(question.type);
            setContent(question.content);
            setSection(question.section ?? "main");
            setOptions(question.options ?? ["", ""]);
            setMinSelect(question.minSelect ?? 1);
            setMaxSelect(question.maxSelect ?? 3);
            setScaleMin(String(question.scaleMin ?? 1));
            setScaleMax(String(question.scaleMax ?? 5));
            setScaleMinLabel(question.scaleMinLabel ?? "非常不同意");
            setScaleMaxLabel(question.scaleMaxLabel ?? "非常同意");
            setUnit(question.unit ?? ""); setNumericMin(question.numericMin?.toString() ?? ""); setNumericMax(question.numericMax?.toString() ?? ""); setDecimalPlaces(question.decimalPlaces ?? 0);
        } else {
            setType("single");
            setContent("");
            setSection("main");
            setOptions(["", ""]);
            setMinSelect(1);
            setMaxSelect(3);
            setScaleMin("1");
            setScaleMax("5");
            setScaleMinLabel("非常不同意");
            setScaleMaxLabel("非常同意");
            setUnit(""); setNumericMin(""); setNumericMax(""); setDecimalPlaces(0);
        }
    }, [question, open]);

    const dictionaryCategoricalVariables = (dictionary?.variables ?? []).filter(
        (variable) => (variable.kind === "nominal" || variable.kind === "ordinal")
            && bindingCategories(variable).length >= 2
            && bindingCategories(variable).length <= DICTIONARY_MAX_SINGLE_OPTIONS - 1,
    );
    const hasExtendedDictionaryVariable = dictionaryCategoricalVariables.some(
        (variable) => bindingCategories(variable).length > STANDARD_MAX_CHOICE_OPTIONS
            || (bindingCategories(variable).length === STANDARD_MAX_CHOICE_OPTIONS && variable.missing.length > 0),
    );
    const allowExtendedSingle = type === "single" && (
        allowExtendedSingleOptions
        || hasExtendedDictionaryVariable
        || hasNonEmptyVariableBinding(question?.variableBinding)
        || (question?.options?.length ?? 0) > STANDARD_MAX_CHOICE_OPTIONS
        || options.length > STANDARD_MAX_CHOICE_OPTIONS
    );
    const maxOptions = allowExtendedSingle ? DICTIONARY_MAX_SINGLE_OPTIONS : STANDARD_MAX_CHOICE_OPTIONS;

    const parsedScaleMin = parseStrictNumber(scaleMin);
    const parsedScaleMax = parseStrictNumber(scaleMax);
    const isValidScaleRange = Number.isInteger(parsedScaleMin)
        && Number.isInteger(parsedScaleMax)
        && parsedScaleMin >= 1
        && parsedScaleMax <= 10
        && parsedScaleMin < parsedScaleMax;

    const addOption = () => {
        if (options.length < maxOptions) {
            setOptions([...options, ""]);
        }
    };

    const removeOption = (index: number) => {
        if (options.length > 2) {
            setOptions(options.filter((_, i) => i !== index));
        }
    };

    const updateOption = (index: number, value: string) => {
        const newOptions = [...options];
        newOptions[index] = value;
        setOptions(newOptions);
    };

    const duplicateOptions = type === "single" || type === "multiple" ? getDuplicateOptionIndexes(options) : [];
    const duplicateMessage = `第 ${duplicateOptions.join("、")} 个选项内容重复，请修改后保存。`;

    const buildCandidateQuestion = (): Question => {
        const candidate: Question = {
            id: question?.id ?? "draft",
            type,
            content: content.trim(),
            section,
        };
        if (type === "single" || type === "multiple") {
            candidate.options = options.filter((o) => o.trim());
        }
        if (type === "multiple") {
            const validCount = candidate.options?.length ?? 3;
            candidate.minSelect = Math.max(1, Math.min(minSelect, validCount));
            candidate.maxSelect = Math.max(candidate.minSelect, Math.min(maxSelect, validCount));
        }
        if (type === "scale") {
            candidate.scaleMin = parsedScaleMin;
            candidate.scaleMax = parsedScaleMax;
            candidate.scaleMinLabel = scaleMinLabel;
            candidate.scaleMaxLabel = scaleMaxLabel;
        }
        if (type === "numeric") {
            candidate.unit = unit.trim();
            candidate.decimalPlaces = decimalPlaces;
            if (numericMin !== "") candidate.numericMin = Number(numericMin);
            if (numericMax !== "") candidate.numericMax = Number(numericMax);
        }
        return candidate;
    };

    const validationHint = (): string | null => {
        if (!content.trim()) return "请填写题目内容后再保存。";
        if (content.length > 500) return "题目内容不能超过 500 字。";
        if (type === "single" || type === "multiple") {
            const validOptions = options.filter((o) => o.trim());
            if (validOptions.length < 2) return "请至少填写 2 个非空选项。";
            if (validOptions.length > maxOptions) {
                return `当前题型选项数量不能超过 ${maxOptions} 个。`;
            }
            if (validOptions.some((o) => o.trim().length > 200)) {
                return "单个选项内容不能超过 200 字。";
            }
            if (duplicateOptions.length > 0) return duplicateMessage;
        }
        if (type === "multiple") {
            const validCount = options.filter((o) => o.trim()).length;
            if (minSelect < 1) return "多选题最少选择数不能小于 1。";
            if (maxSelect < minSelect) return "最多选择数不能小于最少选择数。";
            if (maxSelect > validCount) return `最多选择数（${maxSelect}）不能超过当前有效选项数（${validCount}）。`;
        }
        if (type === "scale") {
            if (!Number.isFinite(parsedScaleMin) || !Number.isInteger(parsedScaleMin)
                || !Number.isFinite(parsedScaleMax) || !Number.isInteger(parsedScaleMax)) {
                return "评分最小值和最大值须为 1–10 之间的整数。";
            }
            if (parsedScaleMin < 1 || parsedScaleMax > 10) {
                return "评分范围须在 1–10 分之间。";
            }
            if (parsedScaleMin >= parsedScaleMax) {
                return "评分最小值必须小于评分最大值，请调整量表范围。";
            }
        }
        if (type === "numeric") {
            if (!Number.isSafeInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 10) {
                return "小数位数需为 0–10 之间的整数。";
            }
            if (numericMin !== "" && !Number.isFinite(Number(numericMin))) return "请输入有效的最小值。";
            if (numericMax !== "" && !Number.isFinite(Number(numericMax))) return "请输入有效的最大值。";
            if (numericMin !== "" && numericMax !== "" && Number(numericMin) > Number(numericMax)) {
                return "最小值不能大于最大值，请核对上下限范围。";
            }
        }
        return null;
    };

    const currentValidationHint = validationHint();
    const isValid = () => currentValidationHint === null;

    const existingBindingFields = question?.variableBinding?.mappings.map((m) => m.field).filter(Boolean) ?? [];
    const hasActiveValidBinding = Boolean(
        question?.variableBinding
        && existingBindingFields.length > 0
        && question.variableBinding.signature === questionSignature(question),
    );
    const willInvalidateBinding = Boolean(
        hasActiveValidBinding
        && question?.variableBinding
        && questionSignature(buildCandidateQuestion()) !== question.variableBinding.signature,
    );

    const handleSave = () => {
        if (!isValid()) return;

        const savedQuestion: Question = {
            ...buildCandidateQuestion(),
            id: question?.id ?? generateId(),
        };
        if (question?.recommendSourceId) {
            savedQuestion.recommendSourceId = question.recommendSourceId;
        }
        if (question?.variableBinding) {
            const signature = questionSignature(question);
            // Seed objects and JSONB reads can have different property orders.
            // Preserve only a still-valid association with unchanged semantics.
            if (question.variableBinding.signature === signature && questionSignature(savedQuestion) === signature) {
                savedQuestion.variableBinding = question.variableBinding;
            }
        }

        onSave(savedQuestion);
        onOpenChange(false);
    };

    return (
        <>
        <Dialog open={open} onOpenChange={requestOpenChange}>
            <DialogContent
                className="flex max-h-[85vh] max-w-2xl flex-col gap-0 overflow-hidden bg-card p-0 text-foreground"
                data-testid="student-question-editor"
            >
                <DialogHeader className="shrink-0 border-b border-border px-6 pt-6 pr-12 pb-4">
                    <DialogTitle className="text-section-title font-semibold text-foreground">
                        {isEditing ? "编辑题目" : "添加题目"}
                    </DialogTitle>
                    <DialogDescription>
                        配置题目类型、题干、选项和作答规则。
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4" data-testid="student-question-editor-body">
                    {hasActiveValidBinding && (
                        <div
                            role="status"
                            data-testid="question-binding-status"
                            className={`rounded-surface border px-3.5 py-2.5 text-meta leading-relaxed ${
                                willInvalidateBinding
                                    ? "border-warning-border bg-warning-muted text-warning"
                                    : "border-info-border bg-info-muted text-info"
                            }`}
                        >
                            {willInvalidateBinding
                                ? `注意：当前修改改变了题意或作答规则，点击保存后将自动解除与「${existingBindingFields.join("、")}」的原变量关联。保存后请点击「关联变量」或「一键智能绑定变量」重新确认。`
                                : `本题当前已关联数据字典字段「${existingBindingFields.join("、")}」。若修改题干、所属部分、选项或量纲规则，保存后需重新确认关联。`}
                        </div>
                    )}

                    <div className="space-y-2">
                        <Label className="text-foreground">问卷部分</Label>
                        <Select value={section} onValueChange={(value) => setSection(value as QuestionSection)}>
                            <SelectTrigger aria-label="选择题目所属问卷部分" className="w-full bg-card"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {(Object.keys(QUESTION_SECTION_LABELS) as QuestionSection[]).map((key) => (
                                    <SelectItem key={key} value={key}>{QUESTION_SECTION_LABELS[key]}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {isEditing ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-surface border border-border bg-muted px-3.5 py-2.5">
                            <span className="text-label font-medium text-foreground">
                                当前题型：{questionTypeLabels[type]}
                            </span>
                            <span className="text-meta text-muted-foreground">
                                {questionTypeDescriptions[type]}（如需更换题型，请新建题目并删除本题）
                            </span>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <Label className="text-muted-foreground">题目类型</Label>
                            <div
                                role="radiogroup"
                                aria-label="题目类型"
                                className="grid w-full grid-cols-5 gap-1 rounded-control border border-border bg-background p-1"
                                data-testid="student-question-type-list"
                            >
                                {(Object.keys(questionTypeLabels) as QuestionType[]).map((t) => (
                                    <button
                                        key={t}
                                        type="button"
                                        role="radio"
                                        aria-checked={type === t}
                                        data-testid={`student-question-type-${t}`}
                                        onClick={() => setType(t)}
                                        className={`rounded-control px-2 py-1.5 text-meta font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                            type === t
                                                ? "bg-accent text-accent-foreground"
                                                : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                        }`}
                                    >
                                        {questionTypeLabels[t]}
                                    </button>
                                ))}
                            </div>
                            <p className="text-meta text-muted-foreground pl-1">
                                {questionTypeDescriptions[type]}（定量调查支持以上 5 种结构化题型，便于统计编码与推断）。
                            </p>
                        </div>
                    )}

                    <div className="space-y-2">
                        <Label htmlFor="content" className="text-foreground">
                            题目内容 <span className="text-destructive">*</span>
                        </Label>
                        <Textarea
                            id="content"
                            placeholder="请输入题目内容"
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            rows={3}
                            maxLength={500}
                            data-testid="student-question-content"
                            className="bg-card border-input text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-ring"
                        />
                        <p className="text-meta text-muted-foreground text-right">
                            {content.length}/500
                        </p>
                    </div>

                    {type === "boolean" && (
                        <div className="p-4 bg-muted rounded-surface border border-input">
                            <p className="text-label text-muted-foreground">
                                是/否题固定提供「是」和「否」两个选项
                            </p>
                        </div>
                    )}

                    {(type === "single" || type === "multiple") && (
                        <div className="space-y-3">
                            <div className="flex justify-between items-center">
                                <Label className="text-foreground">
                                    选项（{allowExtendedSingle ? `2-${maxOptions}个，超10项需关联字典变量` : "2-10个"}）
                                </Label>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={addOption}
                                    disabled={options.length >= maxOptions}
                                    data-testid="student-question-add-option"
                                    className="border-primary-border text-primary hover:bg-primary-muted hover:text-primary"
                                >
                                    <Plus className="w-4 h-4 mr-1" />
                                    添加选项
                                </Button>
                            </div>
                            {type === "single" && dictionaryCategoricalVariables.length > 0 && (
                                <div className="space-y-1.5 rounded-surface border border-border bg-muted px-3 py-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <Label className="text-meta font-medium text-foreground">从变量字典一键填充选项（可选）</Label>
                                        <span className="text-meta text-muted-foreground">按字典有效类别顺序填充，便于精确绑定</span>
                                    </div>
                                    <Select
                                        value=""
                                        onValueChange={(field) => {
                                            const variable = dictionaryCategoricalVariables.find((v) => v.field === field);
                                            if (!variable) return;
                                            const labels = bindingCategories(variable).map((c) => c.label);
                                            if (labels.length >= 2) {
                                                setOptions(labels);
                                            }
                                        }}
                                    >
                                        <SelectTrigger
                                            aria-label="从变量字典填充选项"
                                            data-testid="question-editor-fill-from-dictionary"
                                            className="bg-card"
                                        >
                                            <SelectValue placeholder="选择分类变量以填充其全部有效类别" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {dictionaryCategoricalVariables.map((variable) => {
                                                const catCount = bindingCategories(variable).length;
                                                const distinctField = variable.label.trim() !== variable.field.trim();
                                                const hasExplicitMissingCode = variable.missing.some((v) => v !== null && v !== "");
                                                return (
                                                    <SelectItem key={variable.field} value={variable.field}>
                                                        {variable.label}（{distinctField ? `${variable.field} · ` : ""}{catCount} 类{hasExplicitMissingCode ? " · 含缺失定义" : ""}）
                                                    </SelectItem>
                                                );
                                            })}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                            {type === "single" && options.length > STANDARD_MAX_CHOICE_OPTIONS && !hasActiveValidBinding && (
                                <p className="text-meta text-muted-foreground">
                                    当前单选题共 {options.length} 个选项；超过 10 个选项的单选题须在保存后关联对应的变量字典字段才能提交。
                                </p>
                            )}
                            {duplicateOptions.length > 0 && <p id={optionErrorId} role="alert" className="text-meta text-destructive" data-testid="question-option-error">{duplicateMessage}</p>}
                            <div className={options.length > STANDARD_MAX_CHOICE_OPTIONS ? "max-h-72 space-y-2 overflow-y-auto pr-1" : "space-y-2"}>
                                {options.map((option, index) => (
                                    <div key={index} className="flex items-center gap-2">
                                        <GripVertical className="w-4 h-4 text-muted-foreground" />
                                        <span className="text-label text-muted-foreground w-8 shrink-0 font-mono">
                                            {formatOptionPrefix(index)}
                                        </span>
                                        <Input
                                            placeholder={`选项 ${index + 1}`}
                                            aria-invalid={duplicateOptions.includes(index + 1) || undefined}
                                            aria-describedby={duplicateOptions.includes(index + 1) ? optionErrorId : undefined}
                                            value={option}
                                            onChange={(e) => updateOption(index, e.target.value)}
                                            maxLength={200}
                                            data-testid={`student-question-option-${index + 1}`}
                                            className="flex-1 bg-card border-input text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-ring"
                                        />
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label={`删除选项 ${index + 1}`}
                                            onClick={() => removeOption(index)}
                                            disabled={options.length <= 2}
                                            data-testid={`student-question-remove-option-${index + 1}`}
                                            className="h-9 w-9 text-muted-foreground hover:text-destructive hover:bg-destructive-muted"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {type === "multiple" && (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="minSelect" className="text-muted-foreground">最少选择数</Label>
                                <Input
                                    id="minSelect"
                                    type="number"
                                    min={1}
                                    max={options.length}
                                    value={minSelect}
                                    onChange={(e) => setMinSelect(parseInt(e.target.value) || 1)}
                                    data-testid="student-question-min-select"
                                    className="bg-card border-input text-foreground focus:border-ring"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="maxSelect" className="text-muted-foreground">最多选择数</Label>
                                <Input
                                    id="maxSelect"
                                    type="number"
                                    min={1}
                                    max={options.length}
                                    value={maxSelect}
                                    onChange={(e) => setMaxSelect(parseInt(e.target.value) || options.length)}
                                    data-testid="student-question-max-select"
                                    className="bg-card border-input text-foreground focus:border-ring"
                                />
                            </div>
                        </div>
                    )}

                    {type === "scale" && (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label className="text-muted-foreground">常用评分预设</Label>
                                <div className="grid grid-cols-2 gap-2" data-testid="student-question-scale-presets">
                                    {LIKERT_PRESETS.map((preset, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => {
                                                setScaleMin(String(preset.scaleMin));
                                                setScaleMax(String(preset.scaleMax));
                                                setScaleMinLabel(preset.scaleMinLabel);
                                                setScaleMaxLabel(preset.scaleMaxLabel);
                                            }}
                                            data-testid={`student-question-scale-preset-${idx}`}
                                            className={`rounded-surface border px-3 py-2 text-left text-meta transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                                parsedScaleMin === preset.scaleMin && parsedScaleMax === preset.scaleMax && scaleMinLabel === preset.scaleMinLabel && scaleMaxLabel === preset.scaleMaxLabel
                                                    ? "border-primary bg-primary-muted text-primary"
                                                    : "border-border text-muted-foreground hover:border-input"
                                            }`}
                                        >
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="scaleMin" className="text-muted-foreground">评分最小值</Label>
                                    <Input
                                        id="scaleMin"
                                        type="number"
                                        min={1}
                                        max={10}
                                        step={1}
                                        aria-invalid={!isValidScaleRange || undefined}
                                        value={scaleMin}
                                        onChange={(e) => setScaleMin(e.target.value)}
                                        data-testid="student-question-scale-min"
                                        className="bg-card border-input text-foreground focus:border-ring"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="scaleMax" className="text-muted-foreground">评分最大值</Label>
                                    <Input
                                        id="scaleMax"
                                        type="number"
                                        min={1}
                                        max={10}
                                        step={1}
                                        aria-invalid={!isValidScaleRange || undefined}
                                        value={scaleMax}
                                        onChange={(e) => setScaleMax(e.target.value)}
                                        data-testid="student-question-scale-max"
                                        className="bg-card border-input text-foreground focus:border-ring"
                                    />
                                </div>
                            </div>
                            <p className="text-label text-muted-foreground">
                                评分范围：{scaleMin.trim() || "—"} - {scaleMax.trim() || "—"} 分
                            </p>
                            {isValidScaleRange && (parsedScaleMax - parsedScaleMin + 1) % 2 === 0 && (
                                <p className="rounded-surface border border-warning-border bg-warning-muted px-3 py-2 text-meta text-warning">
                                    当前为偶数个评分点。典型 Likert 型题项通常使用 5 点或 7 点以保留中立选项；10 点一般评分可以使用，但应明确它不是典型 Likert 型题项。
                                </p>
                            )}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="scaleMinLabel" className="text-muted-foreground">左端标签 ({scaleMin.trim() || "—"}分)</Label>
                                    <Input
                                        id="scaleMinLabel"
                                        placeholder="例如：非常不同意"
                                        value={scaleMinLabel}
                                        onChange={(e) => setScaleMinLabel(e.target.value)}
                                        maxLength={50}
                                        data-testid="student-question-scale-min-label"
                                        className="bg-card border-input text-foreground focus:border-ring"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="scaleMaxLabel" className="text-muted-foreground">右端标签 ({scaleMax.trim() || "—"}分)</Label>
                                    <Input
                                        id="scaleMaxLabel"
                                        placeholder="例如：非常同意"
                                        value={scaleMaxLabel}
                                        onChange={(e) => setScaleMaxLabel(e.target.value)}
                                        maxLength={50}
                                        data-testid="student-question-scale-max-label"
                                        className="bg-card border-input text-foreground focus:border-ring"
                                    />
                                </div>
                            </div>
                        </div>
                    )}
                    {type === "numeric" && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2"><Label htmlFor="numericMin">最小值（可选）</Label><Input id="numericMin" type="number" value={numericMin} onChange={e => setNumericMin(e.target.value)} data-testid="student-question-numeric-min" /></div>
                                <div className="space-y-2"><Label htmlFor="numericMax">最大值（可选）</Label><Input id="numericMax" type="number" value={numericMax} onChange={e => setNumericMax(e.target.value)} data-testid="student-question-numeric-max" /></div>
                                <div className="space-y-2"><Label htmlFor="numericUnit">单位（不自动换算）</Label><Input id="numericUnit" value={unit} onChange={e => setUnit(e.target.value)} maxLength={50} data-testid="student-question-numeric-unit" /></div>
                                <div className="space-y-2"><Label htmlFor="decimalPlaces">小数位数</Label><Input id="decimalPlaces" type="number" min={0} max={10} value={decimalPlaces} onChange={e => setDecimalPlaces(Number(e.target.value))} data-testid="student-question-decimal-places" /></div>
                            </div>
                            <p className="text-meta text-muted-foreground">上下限均包含；必须严格按指定小数位填写，留空不会视为 0。</p>
                        </div>
                    )}
                </div>

                <div className="shrink-0 space-y-2 border-t border-border bg-card px-6 py-4" data-testid="student-question-editor-footer">
                    {(dirty || isEditing) && currentValidationHint && duplicateOptions.length === 0 && (
                        <p role="status" data-testid="question-validation-hint" className="text-meta text-warning">
                            {currentValidationHint}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <Button
                            variant="outline"
                            onClick={() => requestOpenChange(false)}
                            data-testid="student-question-cancel"
                            className="border-input bg-transparent text-foreground hover:bg-muted hover:text-foreground"
                        >
                            取消
                        </Button>
                        <Button
                            onClick={handleSave}
                            disabled={!isValid()}
                            data-testid="student-question-save"
                        >
                            保存
                        </Button>
                    </DialogFooter>
                </div>
            </DialogContent>
        </Dialog>

        <AlertDialog open={discardConfirmOpen} onOpenChange={setDiscardConfirmOpen}>
            <AlertDialogContent data-testid="question-editor-discard-dialog">
                <AlertDialogHeader>
                    <AlertDialogTitle>放弃未保存的修改？</AlertDialogTitle>
                    <AlertDialogDescription>
                        关闭会丢弃本题未保存的修改。确定关闭吗？
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel data-testid="question-editor-discard-cancel">
                        继续编辑
                    </AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        data-testid="question-editor-discard-confirm"
                        onClick={() => {
                            setDiscardConfirmOpen(false);
                            onOpenChange(false);
                        }}
                    >
                        放弃并关闭
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    );
}

export default QuestionEditor;
