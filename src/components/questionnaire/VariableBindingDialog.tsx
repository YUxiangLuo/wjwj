import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Question, QuestionType } from "@/lib/questionnaire-types";
import type { RawValue, VariableDefinition, VariableDictionary } from "@/domain/variables/types";
import { bindingCategories, questionSignature } from "@/domain/variables/question-binding";
import { MAX_CATEGORIES_PER_VARIABLE, valueKey } from "@/domain/variables/dictionary";
import { QUESTION_SECTION_LABELS } from "@/lib/questionnaire-templates";

interface Props {
    open: boolean;
    onOpenChange(open: boolean): void;
    question: Question;
    dictionary: VariableDictionary;
    taskId: number;
    otherBoundFields?: ReadonlyMap<string, number>;
    onConfirm(question: Question): void;
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
    boolean: "是/否题",
    single: "单选题",
    multiple: "多选题",
    scale: "评分题",
    numeric: "数值题",
};

function answerLabels(question: Question) {
    if (question.type === "multiple") return ["是", "否"];
    if (question.type === "boolean") return ["是", "否"];
    if (question.type === "single") return question.options ?? [];
    if (question.type === "scale") return Array.from({ length: (question.scaleMax ?? 10) - (question.scaleMin ?? 1) + 1 }, (_, i) => String((question.scaleMin ?? 1) + i));
    return [];
}

function eligible(question: Question, variable: VariableDefinition) {
    if (question.type === "numeric") return variable.kind === "continuous" && variable.unit === (question.unit ?? "");
    const categories = bindingCategories(variable);
    if (question.type === "scale") return variable.kind === "ordinal" && categories.length === answerLabels(question).length;
    if (question.type === "single") {
        const extra = answerLabels(question).length - categories.length;
        return (variable.kind === "nominal" || variable.kind === "ordinal")
            && (extra === 0 || (extra === 1 && variable.missing.length > 0));
    }
    const count = question.type === "multiple" ? 2 : answerLabels(question).length;
    return variable.kind === "nominal" && categories.length === count;
}

function describeMatchingRule(question: Question): string {
    if (question.type === "numeric") {
        const unitLabel = question.unit?.trim() ? `单位同为「${question.unit.trim()}」` : "无单位（单位留空）";
        return `本题为「数值题」，仅能关联数据字典中${unitLabel}的连续型变量。`;
    }
    if (question.type === "scale") {
        const points = (question.scaleMax ?? 10) - (question.scaleMin ?? 1) + 1;
        return `本题为「${points} 点评分题」，仅能关联含 ${points} 个有效等级的有序变量。`;
    }
    if (question.type === "single") {
        const count = (question.options ?? []).length;
        return `本题为「单选题」（${count} 个选项），需关联含 ${count} 个有效类别（或 ${Math.max(1, count - 1)} 个有效类别加 1 个缺失类别）的名义/有序变量。`;
    }
    if (question.type === "boolean") {
        const screeningNote = question.section === "screening"
            ? "提示：受访资格甄别题通常仅用于开场筛选，若抽样框中无对应二值名义字段则无需绑定。"
            : "";
        return `本题为「是/否题」，仅能关联含 2 个有效类别的名义变量。${screeningNote}`;
    }
    return "本题为「多选题」，每个选项需分别关联含 2 个有效类别（是/否）的二值名义变量。";
}

function missingLabel(value: RawValue, variable: VariableDefinition) {
    const label = variable.categories.find(category => valueKey(category.value) === valueKey(value))?.label
        ?? (value === null ? "空白" : typeof value === "string" ? `“${value}”` : String(value));
    return `${label}（缺失，不计入有效分母）`;
}

export function VariableBindingDialog({ open, onOpenChange, question, dictionary, taskId, otherBoundFields, onConfirm }: Props) {
    const [workingQuestion, setWorkingQuestion] = useState<Question>(question);
    const slots = workingQuestion.type === "multiple" ? workingQuestion.options ?? [] : [undefined];
    const [fields, setFields] = useState<string[]>([]);
    const [missingAnswer, setMissingAnswer] = useState("");
    const [missingKey, setMissingKey] = useState("");
    useEffect(() => {
        if (!open) return;
        setWorkingQuestion(question);
        const initialSlots = question.type === "multiple" ? question.options ?? [] : [undefined];
        const mappings = initialSlots.map(option => question.variableBinding?.mappings.find(mapping => mapping.option === option));
        setFields(mappings.map(mapping => mapping?.field ?? ""));
        const variable = dictionary.variables.find(item => item.field === mappings[0]?.field);
        const missing = mappings[0]?.answers.find(item => variable?.missing.some(value => valueKey(value) === valueKey(item.value)));
        setMissingAnswer(missing?.answer ?? "");
        setMissingKey(missing ? valueKey(missing.value) : variable?.missing.length === 1 ? valueKey(variable.missing[0]!) : "");
    }, [open, question, dictionary]);
    const candidates = useMemo(() => dictionary.variables.filter(variable => eligible(workingQuestion, variable)), [dictionary, workingQuestion]);
    const syncableVariables = useMemo(
        () => workingQuestion.type === "single"
            ? dictionary.variables.filter((variable) =>
                (variable.kind === "nominal" || variable.kind === "ordinal")
                && bindingCategories(variable).length >= 2
                && bindingCategories(variable).length <= MAX_CATEGORIES_PER_VARIABLE
                && !eligible(workingQuestion, variable),
            )
            : [],
        [dictionary, workingQuestion],
    );
    const selected = candidates.find(variable => variable.field === fields[0]);
    const needsMissing = workingQuestion.type === "single" && selected
        && answerLabels(workingQuestion).length === bindingCategories(selected).length + 1;
    const missingValue = selected?.missing.find(value => valueKey(value) === missingKey);
    const valid = fields.length === slots.length && fields.every(field => candidates.some(variable => variable.field === field))
        && new Set(fields).size === fields.length
        && (!needsMissing || (answerLabels(workingQuestion).includes(missingAnswer) && missingValue !== undefined));
    const optionsSynced = workingQuestion !== question;
    const answersFor = (variable: VariableDefinition) => {
        let categoryIndex = 0;
        const categories = bindingCategories(variable);
        return answerLabels(workingQuestion).map(answer => ({ answer, value: needsMissing && answer === missingAnswer
            ? missingValue! : categories[categoryIndex++]!.value }));
    };
    const applyDictionaryOptions = (field: string) => {
        const variable = dictionary.variables.find((item) => item.field === field);
        if (!variable || workingQuestion.type !== "single") return;
        const nextOptions = bindingCategories(variable).map((category) => category.label);
        if (nextOptions.length < 2) return;
        setWorkingQuestion({ ...workingQuestion, options: nextOptions });
        setFields([variable.field]);
        setMissingAnswer("");
        setMissingKey(variable.missing.length === 1 ? valueKey(variable.missing[0]!) : "");
    };
    const confirm = () => {
        if (!valid) return;
        const mappings = fields.map((field, index) => {
            const variable = candidates.find(item => item.field === field)!;
            return { field, ...(slots[index] === undefined ? {} : { option: slots[index] }), answers: answersFor(variable) };
        });
        onConfirm({
            ...workingQuestion,
            variableBinding: {
                taskId,
                source: dictionary.source,
                revision: dictionary.revision,
                signature: questionSignature(workingQuestion),
                mappings,
            },
        });
        onOpenChange(false);
    };
    const unbind = () => {
        const { variableBinding: _removed, ...unbound } = question;
        onConfirm(unbound);
        onOpenChange(false);
    };
    const hasExistingBinding = Boolean(question.variableBinding);
    const hasExtendedSingleOptions = question.type === "single" && (question.options?.length ?? 0) > 10;
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto bg-card">
                <DialogHeader>
                    <DialogTitle>关联总体变量</DialogTitle>
                    <DialogDescription>
                        有效选项按字典类别顺序建立一一映射；单选题如有缺失选项，请明确指定。关联不会转换单位或改变作答。
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-2">
                    <div className="rounded-surface border border-border bg-muted p-3 space-y-1">
                        <div className="text-meta font-medium text-muted-foreground">
                            {QUESTION_SECTION_LABELS[workingQuestion.section ?? "main"]} · {QUESTION_TYPE_LABELS[workingQuestion.type]}
                            {workingQuestion.type === "numeric" && ` · 单位：${workingQuestion.unit?.trim() || "无"}`}
                            {workingQuestion.type === "scale" && ` · ${workingQuestion.scaleMin ?? 1}–${workingQuestion.scaleMax ?? 5} 分`}
                            {workingQuestion.type === "single" && ` · ${(workingQuestion.options ?? []).length} 个选项`}
                        </div>
                        <p className="text-label font-medium text-foreground break-words">{workingQuestion.content}</p>
                    </div>

                    {candidates.length === 0 ? (
                        <div className="space-y-3">
                            <div role="alert" className="rounded-surface border border-warning-border bg-warning-muted p-3.5 space-y-1.5 text-warning">
                                <p className="text-label font-semibold">当前字典没有类型、类别数量及单位均匹配的字段。</p>
                                <p className="text-meta leading-relaxed">{describeMatchingRule(workingQuestion)}</p>
                            </div>
                            {syncableVariables.length > 0 && (
                                <div className="space-y-2 rounded-surface border border-border bg-muted p-3.5">
                                    <Label className="text-foreground">按字典变量同步本题选项并关联</Label>
                                    <p className="text-meta text-muted-foreground">
                                        可直接采用下方分类变量的全部有效类别作为本题选项（支持最多 {MAX_CATEGORIES_PER_VARIABLE} 个类别）。
                                    </p>
                                    <Select value="" onValueChange={applyDictionaryOptions}>
                                        <SelectTrigger className="w-full bg-card" aria-label="按字典变量同步选项" data-testid="variable-binding-sync-select">
                                            <SelectValue placeholder="选择分类变量以同步其全部有效类别" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {syncableVariables.map(variable => {
                                                const catCount = bindingCategories(variable).length;
                                                const distinctField = variable.label.trim() !== variable.field.trim();
                                                const otherQNum = otherBoundFields?.get(variable.field);
                                                return (
                                                    <SelectItem key={variable.field} value={variable.field}>
                                                        {variable.label}（{distinctField ? `${variable.field} · ` : ""}{catCount} 类）{otherQNum ? ` · 已在 Q${otherQNum} 绑定` : ""}
                                                    </SelectItem>
                                                );
                                            })}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            {optionsSynced && selected && (
                                <p role="status" data-testid="variable-binding-synced-notice" className="rounded-surface border border-info-border bg-info-muted px-3 py-2 text-meta text-info">
                                    已按「{selected.label}」的 {workingQuestion.options?.length ?? 0} 个有效类别同步本题选项；点击「确认关联」后将一并更新本题选项与绑定。
                                </p>
                            )}
                            {slots.map((option, index) => (
                                <div className="space-y-2" key={option ?? "single"}>
                                    <Label>{option === undefined ? "变量字段" : `选项“${option}”的二值字段`}</Label>
                                    <Select value={fields[index] ?? ""} onValueChange={value => {
                                        setFields(current => current.map((field, i) => i === index ? value : field));
                                        setMissingAnswer("");
                                        const variable = candidates.find(item => item.field === value);
                                        setMissingKey(variable?.missing.length === 1 ? valueKey(variable.missing[0]!) : "");
                                    }}>
                                        <SelectTrigger className="w-full" aria-label={option === undefined ? "选择变量字段" : `选择选项${option}的变量字段`}>
                                            <SelectValue placeholder="请选择" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {candidates.map(variable => {
                                                const distinctField = variable.label.trim() !== variable.field.trim();
                                                const otherQNum = otherBoundFields?.get(variable.field);
                                                return (
                                                    <SelectItem
                                                        key={variable.field}
                                                        value={variable.field}
                                                        disabled={fields.some((field, i) => i !== index && field === variable.field)}
                                                    >
                                                        {variable.label}{distinctField ? `（${variable.field}）` : ""}{otherQNum ? ` · 已在 Q${otherQNum} 绑定` : ""}
                                                    </SelectItem>
                                                );
                                            })}
                                        </SelectContent>
                                    </Select>
                                    {fields[index] && otherBoundFields?.has(fields[index]!) && (
                                        <p className="text-meta text-warning">
                                            提示：字段「{fields[index]}」已在第 Q{otherBoundFields.get(fields[index]!)} 题绑定，建议避免重复测量同一指标。
                                        </p>
                                    )}
                                    {fields[index] && workingQuestion.type !== "numeric" && (!needsMissing || valid) && (() => {
                                        const variable = candidates.find(item => item.field === fields[index]);
                                        if (!variable) return null;
                                        const previewAnswers = answersFor(variable);
                                        const previewText = previewAnswers.map(item => `${item.answer} → ${variable.missing.some(value => valueKey(value) === valueKey(item.value))
                                            ? missingLabel(item.value, variable)
                                            : bindingCategories(variable).find(category => valueKey(category.value) === valueKey(item.value))?.label}`).join("；");
                                        return (
                                            <p className={previewAnswers.length > 10
                                                ? "max-h-40 overflow-y-auto rounded-control border border-border bg-muted px-3 py-2 text-meta text-muted-foreground"
                                                : "text-meta text-muted-foreground"}
                                            >
                                                {previewText}
                                            </p>
                                        );
                                    })()}
                                </div>
                            ))}
                            {needsMissing && selected && (
                                <div className="space-y-2">
                                    <Label>不计入有效分母的选项</Label>
                                    <Select value={missingAnswer} onValueChange={setMissingAnswer}>
                                        <SelectTrigger className="w-full" aria-label="选择缺失选项">
                                            <SelectValue placeholder="请选择，系统不会自动推断" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {answerLabels(workingQuestion).map(answer => (
                                                <SelectItem key={answer} value={answer}>{answer}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {selected.missing.length > 1 ? (
                                        <>
                                            <Label>对应的缺失值</Label>
                                            <Select value={missingKey} onValueChange={setMissingKey}>
                                                <SelectTrigger className="w-full" aria-label="选择缺失值">
                                                    <SelectValue placeholder="请选择" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {selected.missing.map(value => (
                                                        <SelectItem key={valueKey(value)} value={valueKey(value)}>{missingLabel(value, selected)}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </>
                                    ) : (
                                        <p className="text-meta text-muted-foreground">对应{missingLabel(selected.missing[0]!, selected)}</p>
                                    )}
                                </div>
                            )}
                            {syncableVariables.length > 0 && (
                                <details className="rounded-surface border border-border bg-muted px-3 py-2.5">
                                    <summary className="cursor-pointer text-meta font-medium text-muted-foreground">
                                        需要关联其他类别数的变量？可按字典有效类别同步本题选项
                                    </summary>
                                    <div className="mt-2">
                                        <Select value="" onValueChange={applyDictionaryOptions}>
                                            <SelectTrigger className="w-full bg-card" aria-label="按字典变量同步选项" data-testid="variable-binding-sync-select">
                                                <SelectValue placeholder="选择分类变量以同步其全部有效类别" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {syncableVariables.map(variable => {
                                                    const catCount = bindingCategories(variable).length;
                                                    const distinctField = variable.label.trim() !== variable.field.trim();
                                                    const otherQNum = otherBoundFields?.get(variable.field);
                                                    return (
                                                        <SelectItem key={variable.field} value={variable.field}>
                                                            {variable.label}（{distinctField ? `${variable.field} · ` : ""}{catCount} 类）{otherQNum ? ` · 已在 Q${otherQNum} 绑定` : ""}
                                                        </SelectItem>
                                                    );
                                                })}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </details>
                            )}
                        </>
                    )}
                    {hasExistingBinding && hasExtendedSingleOptions && (
                        <p className="rounded-surface border border-warning-border bg-warning-muted px-3 py-2 text-meta text-warning">
                            提示：本题包含 {(question.options ?? []).length} 个选项（超过常规单选题 10 项上限，依赖字典变量绑定豁免）。解除关联后需将选项精简至 10 项以内或重新关联变量方可保存问卷。
                        </p>
                    )}
                </div>
                <DialogFooter>
                    {hasExistingBinding && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={unbind}
                            data-testid="variable-binding-unbind"
                            className="mr-auto border-destructive-border text-destructive hover:bg-destructive-muted hover:text-destructive"
                        >
                            解除关联
                        </Button>
                    )}
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
                    {candidates.length > 0 && <Button type="button" onClick={confirm} disabled={!valid}>确认关联</Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
