import { StageActions } from "../../components/StageActions";
import { PageHeader } from "@/components/PageHeader";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useControlledOverlayFocusRestore } from "@/components/ui/controlled-overlay-focus";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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
import { toast } from "sonner";
import { CheckCircle, BookOpen, HelpCircle, MessageSquare, Loader2, ArrowRight, Link2, Clock } from "lucide-react";
import { getRichTextPlainLength } from "@/utils/rich-text";
import { useExperiment } from "../ExperimentLayout";
import { QuestionEditor } from "@/components/questionnaire/QuestionEditor";
import { VariableBindingDialog } from "@/components/questionnaire/VariableBindingDialog";
import { createApiClient } from "@/lib/api-client";
import type { VariableDictionary } from "@/domain/variables/types";
import {
    autoBindQuestionnaireVariables,
    evaluateQuestionnaireBurden,
    resolveQuestionBoundFields,
} from "@/domain/fieldwork";
import { RichTextEditor } from "@/components/RichTextEditor";
import { ImmersiveQuestionnairePreview } from "../../components/ImmersiveQuestionnairePreview";
import { tasksApi } from "../../api-client";
import type { Question, QuestionnaireData } from "@/lib/questionnaire-types";
import { calculateQuestionnaireScoreSummary, getInvalidOptionQuestionIndexes } from "./questionnaire-scoring";
import {
    readExperimentDraft,
    useExperimentDraft,
} from "../../experiment/experiment-draft";
import { QUESTIONNAIRE_TEMPLATES, type QuestionnaireTemplate } from "@/lib/questionnaire-templates";
import { QuestionnaireStep2ListAndRef } from "./questionnaire-design/QuestionnaireStep2ListAndRef";
import { QuestionnaireStep4DryRunAndCheck } from "./questionnaire-design/QuestionnaireStep4DryRunAndCheck";

const questionnaireApi = createApiClient("student");

interface QuestionnaireStepValidation {
    title: boolean;
    welcomeText: boolean;
    endingText: boolean;
    questionCount: boolean;
    optionCount: boolean;
    targetBindingPassed?: boolean;
    previewCompleted: boolean;
}

export function canAdvanceQuestionnaireStep(step: 1 | 2 | 3 | 4, validation: QuestionnaireStepValidation) {
    switch (step) {
        case 1:
            return validation.title && validation.welcomeText;
        case 2:
            return validation.questionCount && validation.optionCount && (validation.targetBindingPassed ?? true);
        case 3:
            return validation.endingText;
        case 4:
            return validation.previewCompleted;
    }
}

export function getPreviewCompletionState(contentFingerprint: string) {
    return {
        previewCompleted: true,
        previewContentHash: contentFingerprint,
        previewOpen: false,
    };
}

/**
 * 与第四阶段共用的问卷变量智能绑定入口（含精确标签匹配、主指标回退及唯一 1:1 选项集/量表首尾锚点/连续单位结构化匹配）。
 */
export const smartBindQuestionnaireVariables = autoBindQuestionnaireVariables;

function generateId(): string {
    return `q_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export function QuestionnaireDesign() {
    const { experiment, completeStage, refreshRequired } = useExperiment();

    const restoredDraft = useMemo(() => readExperimentDraft<{
        questionnaire: QuestionnaireData;
        step: 1 | 2 | 3 | 4;
        previewCompleted: boolean;
        previewContentHash: string;
    }>({
        experimentId: experiment?.id,
        experimentVersion: experiment?.version,
        stage: 1,
    }), [experiment?.id, experiment?.version]);

    const serverData = experiment?.questionnaire as QuestionnaireData | null;
    const initialData = restoredDraft?.questionnaire ?? serverData;

    const [step, setStep] = useState<1 | 2 | 3 | 4>(restoredDraft?.step ?? 1);
    const [title, setTitle] = useState(initialData?.title ?? "");
    const [welcomeText, setWelcomeText] = useState(initialData?.welcomeText ?? "");
    const [endingText, setEndingText] = useState(initialData?.endingText ?? "");
    const [questions, setQuestions] = useState<Question[]>(initialData?.questions ?? []);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editingQuestion, setEditingQuestion] = useState<Question | undefined>();
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [questionToDelete, setQuestionToDelete] = useState<string | null>(null);
    const [isCompleting, setIsCompleting] = useState(false);
    const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
    const [pendingTemplate, setPendingTemplate] = useState<QuestionnaireTemplate | null>(null);
    const [templateHintOpen, setTemplateHintOpen] = useState(false);
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [dragOverId, setDragOverId] = useState<string | null>(null);
    const [recommendQuestions, setRecommendQuestions] = useState<Question[]>([]);
    const [recommendCollapsed, setRecommendCollapsed] = useState(false);
    const [dictionary, setDictionary] = useState<VariableDictionary | null>(null);
    const [bindingQuestion, setBindingQuestion] = useState<Question | null>(null);
    const [lastBindingQuestion, setLastBindingQuestion] = useState<Question | null>(null);
    const prevStepRef = useRef(step);

    useEffect(() => {
        if (prevStepRef.current === step) return;
        prevStepRef.current = step;
        if (typeof window !== "undefined") {
            window.scrollTo?.({ top: 0, behavior: "auto" });
        }
        const mainEl = typeof document !== "undefined" ? document.getElementById("main-content") : null;
        if (mainEl && typeof mainEl.scrollTo === "function") {
            mainEl.scrollTo({ top: 0, behavior: "auto" });
        }
    }, [step]);

    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewCompleted, setPreviewCompleted] = useState(restoredDraft?.previewCompleted ?? false);
    const [previewContentHash, setPreviewContentHash] = useState(restoredDraft?.previewContentHash ?? "");
    const previewTriggerRef = useRef<HTMLButtonElement>(null);
    const addQuestionBtnRef = useRef<HTMLButtonElement>(null);
    const templatePickerBtnRef = useRef<HTMLButtonElement>(null);
    useControlledOverlayFocusRestore(previewOpen, previewTriggerRef);

    useEffect(() => {
        async function loadRecommendQuestions() {
            if (!experiment?.taskId) return;
            try {
                const res = await tasksApi.get(experiment.taskId);
                if (res.success && res.data?.recommendQuestions) {
                    setRecommendQuestions(res.data.recommendQuestions);
                }
            } catch {
                // ignore
            }
        }
        loadRecommendQuestions();
    }, [experiment?.taskId]);
    useEffect(() => {
        if (!experiment?.taskId) return;
        const controller = new AbortController();
        questionnaireApi.request<{ dictionary: VariableDictionary | null }>(`/api/student/tasks/${experiment.taskId}/variables`, { signal: controller.signal })
            .then(response => { if (response.success) setDictionary(response.data?.dictionary ?? null); })
            .catch(() => undefined);
        return () => controller.abort();
    }, [experiment?.taskId]);
    const questionnaireData = useMemo<QuestionnaireData>(() => ({
        title,
        welcomeText,
        endingText,
        questions,
    }), [title, welcomeText, endingText, questions]);

    const contentFingerprint = useMemo(
        () => `${title}|${welcomeText}|${endingText}|${questions.map(q =>
            q.id + q.type + (q.section ?? "main") + q.content
            + (q.options ?? []).join(";")
            + (q.minSelect ?? "") + (q.maxSelect ?? "")
            + (q.scaleMin ?? "") + (q.scaleMax ?? "")
            + (q.scaleMinLabel ?? "") + (q.scaleMaxLabel ?? "")
            + (q.unit ?? "") + (q.numericMin ?? "") + (q.numericMax ?? "") + (q.decimalPlaces ?? "")
        ).join(",")}`,
        [title, welcomeText, endingText, questions],
    );
    const isPreviewValid = previewCompleted && previewContentHash === contentFingerprint;
    const questionnaireDraft = useMemo(() => ({
        questionnaire: questionnaireData,
        step,
        previewCompleted: isPreviewValid,
        previewContentHash: isPreviewValid ? previewContentHash : "",
    }), [isPreviewValid, previewContentHash, questionnaireData, step]);
    const questionnaireBaseline = useMemo(() => ({
        questionnaire: {
            title: serverData?.title ?? "",
            welcomeText: serverData?.welcomeText ?? "",
            endingText: serverData?.endingText ?? "",
            questions: serverData?.questions ?? [],
        },
        step: 1 as const,
        previewCompleted: false,
        previewContentHash: "",
    }), [serverData]);
    const clearDraft = useExperimentDraft({
        experimentId: experiment?.id,
        experimentVersion: experiment?.version,
        stage: 1,
        data: questionnaireDraft,
        baseline: questionnaireBaseline,
        enabled: Boolean(experiment),
    });
    const handlePreviewComplete = useCallback(() => {
        setPreviewCompleted(true);
        setPreviewContentHash(contentFingerprint);
        setPreviewOpen(false);
    }, [contentFingerprint]);

    const steps = [
        { num: 1, title: "问卷开场" },
        { num: 2, title: "设计题目" },
        { num: 3, title: "结束语" },
        { num: 4, title: "检查与试填" },
    ];

    const handleAddQuestion = () => {
        setEditingQuestion(undefined);
        setEditorOpen(true);
    };

    const handleEditQuestion = (question: Question) => {
        setEditingQuestion(question);
        setEditorOpen(true);
    };

    const handleSaveQuestion = (question: Question) => {
        if (editingQuestion) {
            if (editingQuestion.variableBinding && !question.variableBinding) toast.info("题意或作答规则已修改，原变量关联已清除，请重新确认");
            setQuestions(questions.map((q) => (q.id === question.id ? question : q)));
        } else {
            setQuestions([...questions, question]);
        }
    };

    const handleDeleteQuestion = (id: string) => {
        setQuestionToDelete(id);
        setDeleteConfirmOpen(true);
    };

    const confirmDelete = () => {
        if (questionToDelete) {
            setQuestions(questions.filter((q) => q.id !== questionToDelete));
            setQuestionToDelete(null);
        }
        setDeleteConfirmOpen(false);
    };

    const handleDuplicateQuestion = (question: Question) => {
        const duplicate: Question = {
            ...question,
            id: generateId(),
            content: question.content + " (复制)",
            recommendSourceId: undefined,
            variableBinding: undefined,
        };
        const index = questions.findIndex((q) => q.id === question.id);
        const newQuestions = [...questions];
        newQuestions.splice(index + 1, 0, duplicate);
        setQuestions(newQuestions);
    };

    const moveQuestion = (index: number, direction: "up" | "down") => {
        const nextIndex = direction === "up" ? index - 1 : index + 1;
        if (nextIndex < 0 || nextIndex >= questions.length) return;
        const newQuestions = [...questions];
        const [item] = newQuestions.splice(index, 1);
        if (!item) return;
        newQuestions.splice(nextIndex, 0, item);
        setQuestions(newQuestions);
    };

    const handleDragStart = (id: string) => (event: React.DragEvent<HTMLDivElement>) => {
        setDraggingId(id);
        setDragOverId(null);
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
    };

    const handleDragOver = (id: string) => (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        if (id !== dragOverId) {
            setDragOverId(id);
        }
        event.dataTransfer.dropEffect = "move";
    };

    const handleDragLeave = (id: string) => () => {
        if (dragOverId === id) {
            setDragOverId(null);
        }
    };

    const handleDrop = (id: string) => (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        const sourceId = event.dataTransfer.getData("text/plain") || draggingId;
        setDragOverId(null);
        if (!sourceId || sourceId === id) {
            setDraggingId(null);
            return;
        }
        setQuestions((prev) => {
            const fromIndex = prev.findIndex((q) => q.id === sourceId);
            const toIndex = prev.findIndex((q) => q.id === id);
            if (fromIndex < 0 || toIndex < 0) return prev;
            const next = [...prev];
            const [item] = next.splice(fromIndex, 1);
            if (!item) return prev;
            next.splice(toIndex, 0, item);
            return next;
        });
        setDraggingId(null);
    };

    const handleDragEnd = () => {
        setDraggingId(null);
        setDragOverId(null);
    };

    const handleUseRecommend = (rq: Question) => {
        let duplicate = false;
        setQuestions((prev) => {
            if (prev.some((q) => q.recommendSourceId === rq.id)) {
                duplicate = true;
                return prev;
            }
            const baseQuestion: Question = {
                ...rq,
                id: generateId(),
                recommendSourceId: rq.id,
                variableBinding: undefined,
            };
            if (dictionary && experiment?.taskId) {
                const autoBound = smartBindQuestionnaireVariables({
                    questionnaire: { title, welcomeText, endingText, questions: [...prev, baseQuestion] },
                    dictionary,
                    taskId: experiment.taskId,
                    targetField: experiment.analysisTarget?.target.field,
                });
                return autoBound.questionnaire.questions;
            }
            return [...prev, baseQuestion];
        });
        if (duplicate) {
            toast.error("该推荐题目已在问卷中，请勿重复添加");
        }
    };

    const allRecommendedImported = useMemo(
        () => recommendQuestions.length > 0 && recommendQuestions.every((rq) => questions.some((q) => q.recommendSourceId === rq.id)),
        [recommendQuestions, questions],
    );

    const handleUseAllRecommend = () => {
        if (recommendQuestions.length === 0 || allRecommendedImported) return;
        setQuestions((prev) => {
            const existingSourceIds = new Set(prev.map((q) => q.recommendSourceId).filter(Boolean));
            const additions = recommendQuestions
                .filter((rq) => !existingSourceIds.has(rq.id))
                .slice(0, Math.max(0, 50 - prev.length))
                .map((rq) => ({
                    ...rq,
                    id: generateId(),
                    recommendSourceId: rq.id,
                    variableBinding: undefined,
                }));
            const merged = [...prev, ...additions];
            if (dictionary && experiment?.taskId) {
                return smartBindQuestionnaireVariables({
                    questionnaire: { title, welcomeText, endingText, questions: merged },
                    dictionary,
                    taskId: experiment.taskId,
                    targetField: experiment.analysisTarget?.target.field,
                }).questionnaire.questions;
            }
            return merged;
        });
        toast.success("已导入推荐题目并自动匹配变量字典");
    };

    const handleAutoBindVariables = () => {
        if (!dictionary || !experiment?.taskId) return;
        const result = smartBindQuestionnaireVariables({
            questionnaire: questionnaireData,
            dictionary,
            taskId: experiment.taskId,
            targetField: experiment.analysisTarget?.target.field,
        });
        if (result.newlyBoundCount > 0) {
            setQuestions(result.questionnaire.questions);
            toast.success(`已自动关联 ${result.newlyBoundCount} 道题目的数据字典变量`);
        } else {
            toast.info("当前没有可自动匹配的新题目，甄别题无需绑定，其余题目可点击单题右侧“关联变量”手动指定");
        }
    };

    const applyTemplate = (template: QuestionnaireTemplate) => {
        setTitle(template.questionnaire.title);
        setWelcomeText(template.questionnaire.welcomeText);
        setEndingText(template.questionnaire.endingText);
        setQuestions(template.questionnaire.questions.map((question) => ({ ...question, id: generateId() })));
        setPreviewCompleted(false);
        setPreviewContentHash("");
        setPendingTemplate(null);
        setTemplateHintOpen(true);
        toast.success(`已套用“${template.name}”问卷骨架，可继续修改`);
    };

    const requestTemplate = (template: QuestionnaireTemplate) => {
        setTemplatePickerOpen(false);
        const hasExistingContent = Boolean(title.trim() || welcomeTextLength > 0 || endingTextLength > 0 || questions.length > 0);
        if (hasExistingContent) setPendingTemplate(template);
        else applyTemplate(template);
    };

    const invalidOptionQuestions = useMemo(() => getInvalidOptionQuestionIndexes(questions), [questions]);

    const welcomeTextLength = useMemo(() => getRichTextPlainLength(welcomeText), [welcomeText]);
    const endingTextLength = useMemo(() => getRichTextPlainLength(endingText), [endingText]);

    const burdenProfile = useMemo(
        () => evaluateQuestionnaireBurden(questionnaireData, dictionary, experiment?.analysisTarget?.target ?? null),
        [questionnaireData, dictionary, experiment?.analysisTarget?.target],
    );
    const primaryTargetField = experiment?.analysisTarget && !experiment.analysisTarget.inferred
        ? experiment.analysisTarget.target.field
        : null;
    const requiresTargetBinding = Boolean(dictionary && primaryTargetField);
    const targetBindingPassed = !requiresTargetBinding || burdenProfile.primaryTargetBound;

    const validation = {
        title: title.trim().length >= 1 && title.length <= 100,
        welcomeText: welcomeTextLength >= 20 && welcomeTextLength <= 1000,
        endingText: endingTextLength >= 20 && endingTextLength <= 1000,
        questionCount: questions.length >= 5 && questions.length <= 50,
        optionCount: invalidOptionQuestions.length === 0,
        targetBindingPassed,
        previewCompleted: isPreviewValid,
    };

    const basicValidationPassed =
        validation.title &&
        validation.welcomeText &&
        validation.endingText &&
        validation.questionCount &&
        validation.optionCount &&
        targetBindingPassed;

    const canProceed = basicValidationPassed && validation.previewCompleted;
    const canAdvanceToNextStep = canAdvanceQuestionnaireStep(step, validation);
    const hasUnboundExtendedSingle = questions.some(
        (q) => q.type === "single"
            && (q.options?.filter((o) => o.trim()).length ?? 0) > 10
            && !(q.variableBinding?.mappings?.length),
    );
    const stepHint = step === 1
        ? !validation.title ? "请填写 1–100 字的问卷标题。" : !validation.welcomeText ? "欢迎语需 20–1000 字，说明调查目的与隐私保护方式。" : "开场已就绪，可以继续设计题目。"
        : step === 2 ? !validation.questionCount ? "本实验需要 5–50 道题，请先补齐题目。" : !validation.optionCount ? (hasUnboundExtendedSingle ? "超过 10 个选项的单选题须先关联数据字典变量，或删减至 10 项以内。" : "部分题目的选项或量表范围配置无效，请先编辑修正。") : !targetBindingPassed ? `请将核心指标「${primaryTargetField}」关联到对应题目（可点上方一键智能绑定）。` : "题目与核心测量绑定已就绪，可以继续写结束语。"
            : step === 3 ? !validation.endingText ? "结束语需 20–1000 字，感谢受访者并说明调查结束。" : "结束语已就绪，接下来检查并试填。"
                : !basicValidationPassed ? "请先修正校验清单中的必填或核心变量绑定项，再开始试填。" : !isPreviewValid ? "请完整试填当前版本，检查题意和作答方式。" : "检查已完成，可以保存问卷并进入首轮试投。";

    const { scoreItems, structureScore } = useMemo(() => calculateQuestionnaireScoreSummary({
        title,
        welcomeText,
        endingText,
        questions,
        invalidOptionQuestions,
    }), [endingText, invalidOptionQuestions, questions, title, welcomeText]);

    const checklistFlags = [
        validation.title,
        validation.welcomeText,
        validation.endingText,
        validation.questionCount,
        validation.optionCount,
        ...(requiresTargetBinding ? [targetBindingPassed] : []),
        validation.previewCompleted,
    ];
    const requiredMissingCount = checklistFlags.filter((ok) => !ok).length;
    const warningCount = scoreItems.filter((item) => item.status === "warning").length;

    const handleConfirmComplete = async () => {
        if (!canProceed || isCompleting || refreshRequired) return;
        setIsCompleting(true);
        try {
            const completed = await completeStage(1, { questionnaire: questionnaireData });
            if (completed) clearDraft.clear();
        } finally { setIsCompleting(false); }
    };

    const renderStep = () => {
        switch (step) {
            case 1:
                return (
                    <div className="flex flex-wrap items-start gap-5">
                        <Card variant="elevated" className="min-w-0 flex-[3_1_36rem]">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-foreground">
                                    <MessageSquare className="w-5 h-5 text-primary" />
                                    问卷开场
                                </CardTitle>
                                <CardDescription className="text-muted-foreground">填写标题，并在欢迎语中说明调查目的和填写方式</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-2">
                                    <Label htmlFor="title" className="text-foreground">问卷标题 *</Label>
                                    <Input
                                        id="title"
                                        placeholder="请输入问卷标题"
                                        value={title}
                                        onChange={(e) => setTitle(e.target.value)}
                                        maxLength={100}
                                        data-testid="student-questionnaire-title"
                                        className="bg-card border-input focus:border-ring"
                                    />
                                    <p className="text-meta text-muted-foreground text-right">{title.length}/100</p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="welcome" className="text-foreground">欢迎语 *（至少20字）</Label>
                                    <RichTextEditor
                                        dataTestId="student-questionnaire-welcome"
                                        editorTestId="student-questionnaire-welcome-editor"
                                        id="welcome"
                                        ariaLabel="欢迎语"
                                        showWordCount={false}
                                        placeholder="请输入欢迎语，说明调查目的、预计用时等"
                                        value={welcomeText}
                                        onChange={setWelcomeText}
                                        editorClassName="min-h-[220px]"
                                    />
                                    <div className="flex justify-between text-meta">
                                        <span className={welcomeTextLength > 1000 ? "text-destructive" : welcomeTextLength < 20 ? "text-muted-foreground" : "text-success"}>
                                            {welcomeTextLength > 1000
                                                ? `已超出 ${welcomeTextLength - 1000} 字`
                                                : welcomeTextLength < 20
                                                    ? `还需 ${20 - welcomeTextLength} 字`
                                                    : "✓ 符合要求"}
                                        </span>
                                        <span className="text-muted-foreground">{welcomeTextLength}/1000</span>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                        <Card variant="filled" className="min-w-0 flex-[1_1_18rem] h-fit" data-testid="student-questionnaire-opening-reference">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-body text-foreground">
                                    <HelpCircle className="w-4 h-4 text-primary" />
                                    欢迎语写法
                                </CardTitle>
                                <CardDescription className="text-muted-foreground">让受访者知道为什么填写、如何作答。</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4 text-label leading-relaxed text-muted-foreground">
                                <p>建议说明调查目的、预计用时与隐私保护方式。</p>
                                <p>保持简洁友好，最好控制在 200 字以内。</p>
                                <div className="border-t border-outline-variant pt-4 text-meta">
                                    <span className="font-semibold block mb-1 text-foreground">示例：</span>
                                    感谢参与本次调查，本问卷约 3 分钟完成，数据仅用于教学分析。
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                );

            case 2:
                return (
                    <QuestionnaireStep2ListAndRef
                        questions={questions}
                        recommendQuestions={recommendQuestions}
                        recommendCollapsed={recommendCollapsed}
                        setRecommendCollapsed={setRecommendCollapsed}
                        allRecommendedImported={allRecommendedImported}
                        dictionary={dictionary}
                        primaryTargetField={primaryTargetField}
                        draggingId={draggingId}
                        dragOverId={dragOverId}
                        addQuestionBtnRef={addQuestionBtnRef}
                        onAddQuestion={handleAddQuestion}
                        onEditQuestion={handleEditQuestion}
                        onDeleteQuestion={handleDeleteQuestion}
                        onDuplicateQuestion={handleDuplicateQuestion}
                        onMoveQuestion={moveQuestion}
                        onOpenBindQuestion={(q) => {
                            setLastBindingQuestion(q);
                            setBindingQuestion(q);
                        }}
                        onUseRecommend={handleUseRecommend}
                        onUseAllRecommend={handleUseAllRecommend}
                        onDragStart={handleDragStart}
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        onDragEnd={handleDragEnd}
                    />
                );

            case 3:
                return (
                    <div className="min-w-0">
                        <Card variant="elevated" className="w-full">
                            <CardHeader>
                                <CardTitle className="text-foreground">结束语设置</CardTitle>
                                <CardDescription className="text-muted-foreground">填写致谢和必要的后续说明</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-2">
                                    <Label htmlFor="ending" className="text-foreground">结束语 *（至少20字）</Label>
                                    <RichTextEditor
                                        dataTestId="student-questionnaire-ending"
                                        editorTestId="student-questionnaire-ending-editor"
                                        id="ending"
                                        ariaLabel="结束语"
                                        showWordCount={false}
                                        placeholder="请输入结束语，如致谢词等"
                                        value={endingText}
                                        onChange={setEndingText}
                                        editorClassName="min-h-[220px]"
                                    />
                                    <div className="flex justify-between text-meta">
                                        <span className={endingTextLength > 1000 ? "text-destructive" : endingTextLength < 20 ? "text-muted-foreground" : "text-success"}>
                                            {endingTextLength > 1000
                                                ? `已超出 ${endingTextLength - 1000} 字`
                                                : endingTextLength < 20
                                                    ? `还需 ${20 - endingTextLength} 字`
                                                    : "✓ 符合要求"}
                                        </span>
                                        <span className="text-muted-foreground">{endingTextLength}/1000</span>
                                    </div>
                                </div>
                                <div className="rounded-surface bg-muted p-3.5 text-meta text-muted-foreground flex items-start gap-2">
                                    <HelpCircle className="w-4 h-4 shrink-0 mt-0.5 text-muted-foreground" />
                                    可在结束语中说明后续操作或联系方式。
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                );

            case 4:
                return (
                    <QuestionnaireStep4DryRunAndCheck
                        title={title}
                        welcomeTextLength={welcomeTextLength}
                        endingTextLength={endingTextLength}
                        questionCount={questions.length}
                        invalidOptionQuestions={invalidOptionQuestions}
                        validation={validation}
                        basicValidationPassed={basicValidationPassed}
                        previewCompleted={previewCompleted}
                        isPreviewValid={isPreviewValid}
                        requiresTargetBinding={requiresTargetBinding}
                        targetBindingPassed={targetBindingPassed}
                        primaryTargetField={primaryTargetField}
                        primaryTargetQuestionIndex={burdenProfile.primaryTargetQuestionIndex ?? null}
                        requiredMissingCount={requiredMissingCount}
                        warningCount={warningCount}
                        structureScore={structureScore}
                        scoreItems={scoreItems}
                        previewTriggerRef={previewTriggerRef}
                        onOpenPreview={() => setPreviewOpen(true)}
                        onJumpStep={setStep}
                        onAutoBindVariables={handleAutoBindVariables}
                    />
                );
        }
    };

    const templateResearchQuestion = experiment?.studyContract?.contract.researchQuestion?.trim() ?? "";

    return (
        <div className="min-w-0 space-y-5" data-testid="student-stage-questionnaire">
            <PageHeader border={false} className="flex-wrap">
                <nav aria-label="问卷设计步骤" data-testid="student-questionnaire-steps" className="flex flex-wrap gap-2">
                    {steps.map(s => {
                        const isCurrent = step === s.num;
                        const isCompleted = canAdvanceQuestionnaireStep(s.num as 1 | 2 | 3 | 4, validation);
                        return <button key={s.num} type="button" onClick={() => setStep(s.num as 1 | 2 | 3 | 4)}
                            data-testid={`student-questionnaire-step-${s.num}`} aria-current={isCurrent ? "step" : undefined} aria-label={`第 ${s.num} 步: ${s.title}`}
                            className={`flex min-h-10 items-center gap-2 rounded-pill border px-4 text-label transition-colors duration-100 ${
                                isCurrent
                                    ? "border-primary-border bg-primary-container font-semibold text-primary-container-foreground"
                                    : isCompleted
                                        ? "border-success-border bg-success-muted font-medium text-success hover:border-success"
                                        : "border-outline-variant bg-surface-container-lowest font-medium text-muted-foreground hover:bg-surface-container hover:text-foreground"
                            }`}>
                            {isCompleted ? <CheckCircle className="h-4 w-4 text-success" /> : <span className="tabular-nums">{s.num}</span>}{s.title}
                        </button>;
                    })}
                </nav>
                <Button ref={templatePickerBtnRef} type="button" variant="outline" size="sm" onClick={() => setTemplatePickerOpen(true)}><BookOpen className="h-4 w-4" />使用问卷模板</Button>
            </PageHeader>

            <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-border bg-card px-4 py-3"
                data-testid="student-questionnaire-burden-bar"
            >
                <div className="flex flex-wrap items-center gap-4 text-meta">
                    <span className="inline-flex items-center gap-1.5 text-foreground">
                        <Clock className="h-4 w-4 text-muted-foreground" />
                        预估填答耗时：<strong className="font-medium tabular-nums">{burdenProfile.estimatedDurationSec} 秒</strong>
                        <span className={burdenProfile.burdenLevel === "high" ? "text-warning font-medium" : "text-success"}>
                            （{burdenProfile.burdenLevel === "low" ? "轻量化易回收" : burdenProfile.burdenLevel === "moderate" ? "时长适中" : "题量偏重，易触发中途弃答"}）
                        </span>
                    </span>
                    {dictionary && (
                        <span className="inline-flex items-center gap-1.5 text-foreground">
                            <Link2 className="h-4 w-4 text-muted-foreground" />
                            数据字典测量绑定：<strong className="font-medium tabular-nums">{burdenProfile.boundFields.length} / {dictionary.variables.filter((v) => v.kind !== "identifier").length}</strong> 个指标
                            {primaryTargetField && (
                                <span className={burdenProfile.primaryTargetBound ? "text-success font-medium" : "text-destructive font-medium"}>
                                    · 主指标「{primaryTargetField}」{burdenProfile.primaryTargetBound ? "已绑定" : "待绑定"}
                                </span>
                            )}
                        </span>
                    )}
                </div>
                {dictionary && questions.length > 0 && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleAutoBindVariables}
                        data-testid="student-questionnaire-auto-bind"
                    >
                        <Link2 className="h-3.5 w-3.5" />
                        一键智能绑定变量
                    </Button>
                )}
            </div>

            {templateHintOpen && (
                <div role="status" className="flex flex-wrap items-start justify-between gap-3 rounded-surface bg-muted p-3.5 text-label text-foreground" data-testid="student-questionnaire-template-hint">
                    <p>{templateResearchQuestion
                        ? `已套用通用骨架。「目标行为」「类别一」等是占位措辞，请改成研究目标中的具体对象：${templateResearchQuestion}`
                        : "已套用通用骨架。「目标行为」「类别一」等是占位措辞，请对照页面上方的研究目标修改。"}</p>
                    <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => setTemplateHintOpen(false)}>知道了</Button>
                </div>
            )}

            {renderStep()}

            <StageActions>
                <div className="min-w-0 space-y-2">
                    <p className="text-meta text-muted-foreground" role="status">{stepHint}</p>
                </div>
                <div className="flex items-center gap-3">
                    {step > 1 && <Button type="button" variant="outline" onClick={() => setStep((step - 1) as 1 | 2 | 3 | 4)} disabled={isCompleting} data-testid="student-questionnaire-prev">上一步</Button>}
                    {step < 4 ? <Button type="button" variant={step === 2 && questions.length === 0 ? "outline" : "default"} onClick={() => setStep((step + 1) as 1 | 2 | 3 | 4)} disabled={!canAdvanceToNextStep} data-testid="student-questionnaire-next">继续：{steps[step]?.title}<ArrowRight className="h-4 w-4" /></Button>
                        : <Button type="button" variant={canProceed ? "default" : "outline"} onClick={() => void handleConfirmComplete()} disabled={!canProceed || isCompleting || refreshRequired} data-testid="student-questionnaire-complete">
                            {isCompleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}保存并开启首轮试投
                        </Button>}
                </div>
            </StageActions>

            <Dialog open={templatePickerOpen} onOpenChange={setTemplatePickerOpen}>
                <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto" data-testid="student-questionnaire-templates">
                    <DialogHeader><DialogTitle>选择一个问卷起点</DialogTitle><DialogDescription>模板提供开场、甄别题、主体题、背景资料和结束语。请按你的研究目标修改，套用模板不等于完成设计。</DialogDescription></DialogHeader>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-3">
                        {QUESTIONNAIRE_TEMPLATES.map(template => <section key={template.id} className="flex flex-col rounded-surface border border-border bg-card p-4">
                            <h3 className="text-subheading font-semibold">{template.name}</h3><p className="my-3 flex-1 text-label leading-relaxed text-muted-foreground">{template.description}</p>
                            <div className="flex justify-start pt-1">
                                <Button type="button" variant="outline" size="sm" className="px-4" onClick={() => requestTemplate(template)}>使用此模板</Button>
                            </div>
                        </section>)}
                    </div>
                    <div className="flex flex-wrap gap-3 border-t border-border pt-4">
                        <Button asChild variant="outline"><a href="/templates/调查问卷设计规范与模板.pdf" target="_blank" rel="noreferrer">查看设计规范</a></Button>
                        <Button asChild variant="outline"><a href="/templates/调查问卷设计规范与模板.docx" download>下载 DOCX 模板</a></Button>
                    </div>
                </DialogContent>
            </Dialog>

            <QuestionEditor
                open={editorOpen}
                onOpenChange={setEditorOpen}
                question={editingQuestion}
                dictionary={dictionary}
                onSave={handleSaveQuestion}
            />
            {(() => {
                const activeBindingQuestion = bindingQuestion ?? lastBindingQuestion ?? questions[0] ?? null;
                if (!activeBindingQuestion || !dictionary || !experiment?.taskId) return null;
                return (
                    <VariableBindingDialog
                        open={bindingQuestion !== null}
                        onOpenChange={open => { if (!open) setBindingQuestion(null); }}
                        question={activeBindingQuestion}
                        dictionary={dictionary}
                        taskId={experiment.taskId}
                        otherBoundFields={new Map(
                            questions.flatMap((item, idx) =>
                                item.id === activeBindingQuestion.id
                                    ? []
                                    : resolveQuestionBoundFields(item).map((f) => [f, idx + 1] as const),
                            ),
                        )}
                        onConfirm={question => setQuestions(current => current.map(item => item.id === question.id ? question : item))}
                    />
                );
            })()}

            <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen} fallbackFocusRef={addQuestionBtnRef}>
                <AlertDialogContent className="bg-card border-border text-foreground" data-testid="student-questionnaire-delete-dialog">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-foreground">确认删除</AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground">
                            确定要删除这道题目吗？此操作无法撤销。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>取消</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmDelete} data-testid="student-questionnaire-delete-confirm" variant="destructive">删除</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={pendingTemplate !== null} onOpenChange={(open) => !open && setPendingTemplate(null)} fallbackFocusRef={templatePickerBtnRef}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>替换当前问卷内容？</AlertDialogTitle>
                        <AlertDialogDescription>套用“{pendingTemplate?.name ?? ""}”会替换当前标题、欢迎语、全部题目和结束语。此操作不能自动合并现有内容。</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => pendingTemplate && applyTemplate(pendingTemplate)}>确认替换</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {previewOpen && (
                <ImmersiveQuestionnairePreview
                    questionnaire={questionnaireData}
                    onComplete={handlePreviewComplete}
                    onClose={() => setPreviewOpen(false)}
                />
            )}
        </div>
    );
}

export default QuestionnaireDesign;
