import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowRight, ArrowUp, CheckCircle2, Edit2, Link2, Loader2, Plus, Trash2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import { QuestionEditor } from "@/components/questionnaire/QuestionEditor";
import { VariableBindingDialog } from "@/components/questionnaire/VariableBindingDialog";
import { resolveQuestionBoundFields } from "@/domain/fieldwork";
import type { VariableDictionary } from "@/domain/variables/types";
import type { Question } from "@/lib/questionnaire-types";

interface WaveQuestionnaireRefinerProps {
    taskId?: number;
    dictionary: VariableDictionary | null;
    primaryTargetField: string | null;
    targetBindingPassed: boolean;
    qList: Question[];
    setQList: (value: Question[] | ((prev: Question[]) => Question[])) => void;
    wave1EstimatedDurationSec: number;
    wave1QuestionCount: number;
    currentEstimatedDurationSec: number;
    currentQuestionCount: number;
    isQuestionnaireDirty: boolean;
    savingQuestionnaire: boolean;
    canCompleteStage4: boolean;
    refreshRequired: boolean;
    onAutoBindWaveQuestions: () => void;
    onSaveQuestionnaire: () => void;
    onGoToPlan: () => void;
}

export function WaveQuestionnaireRefiner({
    taskId,
    dictionary,
    primaryTargetField,
    targetBindingPassed,
    qList,
    setQList,
    wave1EstimatedDurationSec,
    wave1QuestionCount,
    currentEstimatedDurationSec,
    currentQuestionCount,
    isQuestionnaireDirty,
    savingQuestionnaire,
    canCompleteStage4,
    refreshRequired,
    onAutoBindWaveQuestions,
    onSaveQuestionnaire,
    onGoToPlan,
}: WaveQuestionnaireRefinerProps) {
    const [editingQuestion, setEditingQuestion] = useState<Question | undefined>(undefined);
    const [questionEditorOpen, setQuestionEditorOpen] = useState(false);
    const [questionToDelete, setQuestionToDelete] = useState<Question | null>(null);
    const [bindingQuestion, setBindingQuestion] = useState<Question | null>(null);
    const [lastBindingQuestion, setLastBindingQuestion] = useState<Question | null>(null);
    const addWaveQuestionBtnRef = useRef<HTMLButtonElement>(null);

    return (
        <>
            <Card variant="elevated">
                <CardHeader className="border-b border-border pb-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <CardTitle className="text-section-title text-foreground">修订正式轮问卷（降低弃答率与修复量程边界）</CardTitle>
                            <CardDescription className="mt-1">
                                首轮预计耗时 {wave1EstimatedDurationSec}s（{wave1QuestionCount} 题） → 当前正式轮预计耗时{" "}
                                <strong className="text-foreground">{currentEstimatedDurationSec}s（{currentQuestionCount} 题）</strong>
                            </CardDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {dictionary && (
                                <Button type="button" variant={canCompleteStage4 ? "outline" : "secondary"} size="sm" onClick={onAutoBindWaveQuestions}>
                                    <Link2 className="h-3.5 w-3.5" />
                                    一键智能绑定变量
                                </Button>
                            )}
                            <Button
                                ref={addWaveQuestionBtnRef}
                                type="button"
                                size="sm"
                                disabled={qList.length >= 50}
                                onClick={() => {
                                    setEditingQuestion(undefined);
                                    setQuestionEditorOpen(true);
                                }}
                                variant="outline"
                            >
                                <Plus className="h-4 w-4" />
                                新增题目
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant={isQuestionnaireDirty ? "default" : "outline"}
                                onClick={onSaveQuestionnaire}
                                disabled={savingQuestionnaire || qList.length < 5 || qList.length > 50 || !targetBindingPassed || refreshRequired}
                                data-testid="student-refinement-save-questionnaire"
                            >
                                {savingQuestionnaire ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                保存修订问卷
                            </Button>
                            {!isQuestionnaireDirty && targetBindingPassed && (
                                <Button
                                    type="button"
                                    variant={canCompleteStage4 ? "outline" : "secondary"}
                                    size="sm"
                                    onClick={onGoToPlan}
                                    data-testid="student-refinement-skip-questionnaire"
                                >
                                    无需改卷，进入实测样本量重算
                                    <ArrowRight className="h-4 w-4" />
                                </Button>
                            )}
                        </div>
                    </div>
                    {!targetBindingPassed && primaryTargetField && (
                        <p role="alert" className="mt-3 rounded-control border border-destructive-border bg-destructive-muted px-3 py-2 text-meta text-destructive">
                            核心商业研究指标「{primaryTargetField}」尚未关联到题目，请点击「一键智能绑定变量」或题目右侧「关联变量」后再保存。
                        </p>
                    )}
                    {isQuestionnaireDirty && targetBindingPassed && (
                        <p role="status" className="mt-3 rounded-control border border-warning-border bg-warning-muted px-3 py-2 text-meta text-warning">
                            当前问卷有未保存的修订，请点击右上角「保存修订问卷」并在步骤 3 重新执行正式问卷投放。
                        </p>
                    )}
                </CardHeader>
                <CardContent className="divide-y divide-outline-variant pt-2">
                    {qList.map((q, idx) => {
                        const boundFields = q.variableBinding ? q.variableBinding.mappings.map((m) => m.field) : [];
                        const isPrimaryTarget = Boolean(primaryTargetField && boundFields.includes(primaryTargetField));
                        return (
                            <div
                                key={q.id}
                                data-primary-target={isPrimaryTarget ? "true" : undefined}
                                className={`flex items-start justify-between gap-3 py-3.5 ${
                                    isPrimaryTarget ? "border-l-[3px] border-l-primary bg-primary-muted px-3" : ""
                                }`}
                            >
                                <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className={`font-mono text-meta font-semibold ${isPrimaryTarget ? "text-primary" : "text-muted-foreground"}`}>Q{idx + 1}</span>
                                        <span className="text-label font-medium text-foreground">{q.content}</span>
                                        {q.variableBinding ? (
                                            <StatusBadge intent={isPrimaryTarget ? "primary" : "success"}>已绑定 {boundFields.join(",")}</StatusBadge>
                                        ) : (
                                            <StatusBadge intent="neutral">未绑定变量</StatusBadge>
                                        )}
                                        {q.type === "numeric" && (q.numericMin !== undefined || q.numericMax !== undefined) && (
                                            <span className="text-meta text-muted-foreground">
                                                范围 [{q.numericMin ?? "-∞"}, {q.numericMax ?? "+∞"}]
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    {dictionary && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            data-testid={`student-refinement-bind-${q.id}`}
                                            onClick={() => {
                                                setLastBindingQuestion(q);
                                                setBindingQuestion(q);
                                            }}
                                        >
                                            {q.variableBinding ? "改绑" : "关联变量"}
                                        </Button>
                                    )}
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`上移第 ${idx + 1} 题`}
                                        disabled={idx === 0}
                                        onClick={() => {
                                            const next = [...qList];
                                            const [item] = next.splice(idx, 1);
                                            if (item) next.splice(idx - 1, 0, item);
                                            setQList(next);
                                        }}
                                    >
                                        <ArrowUp className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`下移第 ${idx + 1} 题`}
                                        disabled={idx === qList.length - 1}
                                        onClick={() => {
                                            const next = [...qList];
                                            const [item] = next.splice(idx, 1);
                                            if (item) next.splice(idx + 1, 0, item);
                                            setQList(next);
                                        }}
                                    >
                                        <ArrowDown className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`编辑第 ${idx + 1} 题`}
                                        onClick={() => {
                                            setEditingQuestion(q);
                                            setQuestionEditorOpen(true);
                                        }}
                                    >
                                        <Edit2 className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`删除第 ${idx + 1} 题`}
                                        disabled={qList.length <= 5}
                                        className="text-destructive hover:bg-destructive-muted hover:text-destructive"
                                        onClick={() => setQuestionToDelete(q)}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        );
                    })}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                        <span className="text-meta text-muted-foreground">
                            {isQuestionnaireDirty
                                ? "已修改问卷题目，请先点击「保存修订问卷」再进入下一步样本量重算。"
                                : "若当前问卷题量与量程已满足要求，可直接跳过改卷进入步骤 2 重算样本量。"}
                        </span>
                        <Button
                            type="button"
                            variant={!canCompleteStage4 && !isQuestionnaireDirty && targetBindingPassed ? "default" : "outline"}
                            disabled={isQuestionnaireDirty || !targetBindingPassed}
                            onClick={onGoToPlan}
                            data-testid="student-refinement-next-to-plan"
                            className="px-5"
                        >
                            下一步：代入实测参数重算样本量
                            <ArrowRight className="h-4 w-4" />
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <QuestionEditor
                open={questionEditorOpen}
                onOpenChange={setQuestionEditorOpen}
                question={editingQuestion}
                onSave={(saved) => {
                    if (editingQuestion?.variableBinding && !saved.variableBinding) {
                        toast.info("题意或作答规则已修改，原变量关联已清除，请重新确认");
                    }
                    setQList((prev) => {
                        const exists = prev.some((item) => item.id === saved.id);
                        return exists ? prev.map((item) => (item.id === saved.id ? saved : item)) : [...prev, saved];
                    });
                }}
            />

            {(() => {
                const activeBindingQuestion = bindingQuestion ?? lastBindingQuestion ?? qList[0] ?? null;
                if (!activeBindingQuestion || !dictionary || !taskId) return null;
                return (
                    <VariableBindingDialog
                        open={bindingQuestion !== null}
                        onOpenChange={(open) => { if (!open) setBindingQuestion(null); }}
                        question={activeBindingQuestion}
                        dictionary={dictionary}
                        taskId={taskId}
                        otherBoundFields={new Map(
                            qList.flatMap((item, idx) =>
                                item.id === activeBindingQuestion.id
                                    ? []
                                    : resolveQuestionBoundFields(item).map((f) => [f, idx + 1] as const),
                            ),
                        )}
                        onConfirm={(updated) => setQList((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))}
                    />
                );
            })()}

            <AlertDialog
                open={questionToDelete !== null}
                onOpenChange={(open) => {
                    if (!open) setQuestionToDelete(null);
                }}
                fallbackFocusRef={addWaveQuestionBtnRef}
            >
                <AlertDialogContent className="border-border bg-card text-foreground" data-testid="student-refinement-delete-question-dialog">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-foreground">确认删除</AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground">
                            {questionToDelete
                                ? `确定要删除题目「${questionToDelete.content}」吗？删除后需点击「保存修订问卷」生效。`
                                : "确定要删除这道题目吗？"}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>取消</AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            data-testid="student-refinement-delete-question-confirm"
                            onClick={() => {
                                if (questionToDelete) {
                                    setQList((prev) => prev.filter((item) => item.id !== questionToDelete.id));
                                    setQuestionToDelete(null);
                                }
                            }}
                        >
                            删除
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
