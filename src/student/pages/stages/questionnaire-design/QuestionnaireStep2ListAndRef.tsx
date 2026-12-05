import type { DragEvent, RefObject } from "react";
import { AlertCircle, ArrowDown, ArrowUp, ChevronDown, Copy, Edit2, GripVertical, List, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveQuestionBoundFields } from "@/domain/fieldwork";
import type { VariableDictionary } from "@/domain/variables/types";
import { QUESTION_SECTION_LABELS } from "@/lib/questionnaire-templates";
import type { Question, QuestionType } from "@/lib/questionnaire-types";

const questionTypeLabels: Record<QuestionType, string> = {
    boolean: "是/否题",
    single: "单选题",
    multiple: "多选题",
    scale: "评分题",
    numeric: "数值题",
};

const questionTypeColors: Record<QuestionType, string> = {
    boolean: "border-border bg-muted text-muted-foreground",
    single: "border-border bg-muted text-muted-foreground",
    multiple: "border-border bg-muted text-muted-foreground",
    scale: "border-border bg-muted text-muted-foreground",
    numeric: "border-border bg-muted text-muted-foreground",
};

interface QuestionnaireStep2ListAndRefProps {
    questions: Question[];
    recommendQuestions: Question[];
    recommendCollapsed: boolean;
    setRecommendCollapsed: (collapsed: boolean) => void;
    allRecommendedImported: boolean;
    dictionary: VariableDictionary | null;
    primaryTargetField: string | null;
    draggingId: string | null;
    dragOverId: string | null;
    addQuestionBtnRef: RefObject<HTMLButtonElement | null>;
    onAddQuestion: () => void;
    onEditQuestion: (q: Question) => void;
    onDeleteQuestion: (id: string) => void;
    onDuplicateQuestion: (q: Question) => void;
    onMoveQuestion: (index: number, direction: "up" | "down") => void;
    onOpenBindQuestion: (q: Question) => void;
    onUseRecommend: (rq: Question) => void;
    onUseAllRecommend: () => void;
    onDragStart: (id: string) => (event: DragEvent<HTMLDivElement>) => void;
    onDragOver: (id: string) => (event: DragEvent<HTMLDivElement>) => void;
    onDragLeave: (id: string) => () => void;
    onDrop: (id: string) => (event: DragEvent<HTMLDivElement>) => void;
    onDragEnd: () => void;
}

export function QuestionnaireStep2ListAndRef({
    questions,
    recommendQuestions,
    recommendCollapsed,
    setRecommendCollapsed,
    allRecommendedImported,
    dictionary,
    primaryTargetField,
    draggingId,
    dragOverId,
    addQuestionBtnRef,
    onAddQuestion,
    onEditQuestion,
    onDeleteQuestion,
    onDuplicateQuestion,
    onMoveQuestion,
    onOpenBindQuestion,
    onUseRecommend,
    onUseAllRecommend,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDrop,
    onDragEnd,
}: QuestionnaireStep2ListAndRefProps) {
    return (
        <div className="flex flex-wrap items-start gap-5">
            <div className="min-w-0 flex-[3_1_36rem] space-y-4">
                <Card variant="elevated">
                    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b border-outline-variant pb-4">
                        <div>
                            <CardTitle className="text-foreground flex items-center gap-2">
                                <List className="w-5 h-5 text-primary" />
                                题目列表
                            </CardTitle>
                            <CardDescription className="text-muted-foreground mt-1">
                                已添加 {questions.length} 道题目（本实验要求：5-50题）
                            </CardDescription>
                        </div>
                        <Button
                            ref={addQuestionBtnRef}
                            type="button"
                            variant={questions.length > 0 ? "secondary" : "default"}
                            onClick={onAddQuestion}
                            disabled={questions.length >= 50}
                            data-testid="student-questionnaire-add-question"
                            className="px-5"
                        >
                            <Plus className="w-4 h-4" />
                            添加题目
                        </Button>
                    </CardHeader>
                    <CardContent className="space-y-4 pt-6" data-testid="student-questionnaire-list">
                        {questions.length === 0 ? (
                            <div className="text-center py-16 text-muted-foreground bg-surface-container-low rounded-surface border border-dashed border-outline-variant">
                                <p>暂无题目，请先添加题目</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-outline-variant">
                                {questions.map((q, index) => {
                                    const boundFields = q.variableBinding ? resolveQuestionBoundFields(q) : [];
                                    const isPrimaryTarget = Boolean(primaryTargetField && boundFields.includes(primaryTargetField));
                                    return (
                                        <div
                                            key={q.id}
                                            data-testid={`student-questionnaire-item-${q.id}`}
                                            data-primary-target={isPrimaryTarget ? "true" : undefined}
                                            className={`flex flex-wrap items-start gap-3 px-3 py-5 transition-colors duration-100 group ${
                                                dragOverId === q.id && draggingId !== q.id
                                                    ? "ring-1 ring-ring bg-primary-muted"
                                                    : isPrimaryTarget
                                                        ? "border-l-[3px] border-l-primary bg-primary-muted"
                                                        : "bg-surface-container-lowest hover:bg-surface-container-low"
                                            } ${draggingId === q.id ? "opacity-50" : ""}`}
                                            draggable
                                            onDragStart={onDragStart(q.id)}
                                            onDragOver={onDragOver(q.id)}
                                            onDragLeave={onDragLeave(q.id)}
                                            onDrop={onDrop(q.id)}
                                            onDragEnd={onDragEnd}
                                        >
                                            <GripVertical className="mt-1 h-4 w-4 shrink-0 cursor-grab text-muted-foreground" aria-label="拖动可调整题目顺序" />
                                            <span className={`mt-0.5 w-8 shrink-0 text-label font-semibold ${isPrimaryTarget ? "text-primary" : "text-muted-foreground"}`}>Q{index + 1}</span>
                                            <div className="min-w-0 flex-[1_1_24rem] space-y-2">
                                                <button type="button" onClick={() => onEditQuestion(q)} className="w-full break-words text-left text-body font-semibold text-foreground hover:text-primary">{q.content}</button>
                                                <div className="flex flex-wrap gap-2">
                                                    <Badge variant="outline" className={`${questionTypeColors[q.type]} px-2 py-0.5 text-meta whitespace-nowrap`}>
                                                        {questionTypeLabels[q.type]}
                                                    </Badge>
                                                    {q.variableBinding && (
                                                        <Badge
                                                            variant="outline"
                                                            className={
                                                                isPrimaryTarget
                                                                    ? "border-primary-border bg-primary-container text-primary-container-foreground font-medium"
                                                                    : "border-success-border bg-success-muted text-success"
                                                            }
                                                        >
                                                            已关联变量{boundFields.length > 0 ? `：${boundFields.join("、")}` : ""}{isPrimaryTarget ? "（主指标）" : ""}
                                                        </Badge>
                                                    )}
                                                    <Badge variant="outline" className="whitespace-nowrap border-outline-variant bg-surface-container-lowest px-2 py-0.5 text-meta text-muted-foreground">
                                                        {QUESTION_SECTION_LABELS[q.section ?? "main"]}
                                                    </Badge>
                                                </div>
                                                {q.options && q.options.length > 0 && (
                                                    <p className="text-meta leading-relaxed text-muted-foreground">
                                                        {q.options.length > 12
                                                            ? `选项（共 ${q.options.length} 项）：${q.options.slice(0, 10).join("；")} …`
                                                            : `选项：${q.options.join("；")}`}
                                                    </p>
                                                )}
                                                {q.type === "scale" && (
                                                    <p className="text-meta leading-relaxed text-muted-foreground">
                                                        量表：{q.scaleMin ?? 1}–{q.scaleMax ?? 5} 分（{q.scaleMinLabel || "最低"} — {q.scaleMaxLabel || "最高"}）
                                                    </p>
                                                )}
                                                {q.type === "numeric" && (
                                                    <p className="text-meta leading-relaxed text-muted-foreground">
                                                        数值规则：{q.unit ? `单位「${q.unit}」 · ` : ""}范围 {q.numericMin ?? "不限"} ~ {q.numericMax ?? "不限"} · {q.decimalPlaces ?? 0} 位小数
                                                    </p>
                                                )}
                                            </div>
                                            <div className="ml-auto flex shrink-0 flex-wrap gap-1">
                                                {dictionary && (
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        data-testid={`student-questionnaire-bind-${q.id}`}
                                                        onClick={() => onOpenBindQuestion(q)}
                                                    >
                                                        {q.variableBinding ? "修改关联" : "关联变量"}
                                                    </Button>
                                                )}
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`上移第 ${index + 1} 题`}
                                                    data-testid={`student-questionnaire-move-up-${q.id}`}
                                                    className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-muted"
                                                    onClick={() => onMoveQuestion(index, "up")}
                                                    disabled={index === 0}
                                                >
                                                    <ArrowUp className="w-4 h-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`下移第 ${index + 1} 题`}
                                                    data-testid={`student-questionnaire-move-down-${q.id}`}
                                                    className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-muted"
                                                    onClick={() => onMoveQuestion(index, "down")}
                                                    disabled={index === questions.length - 1}
                                                >
                                                    <ArrowDown className="w-4 h-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`复制第 ${index + 1} 题`}
                                                    data-testid={`student-questionnaire-duplicate-${q.id}`}
                                                    className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-muted"
                                                    onClick={() => onDuplicateQuestion(q)}
                                                    disabled={questions.length >= 50}
                                                >
                                                    <Copy className="w-4 h-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`编辑第 ${index + 1} 题`}
                                                    data-testid={`student-questionnaire-edit-${q.id}`}
                                                    className="h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-muted"
                                                    onClick={() => onEditQuestion(q)}
                                                >
                                                    <Edit2 className="w-4 h-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    aria-label={`删除第 ${index + 1} 题`}
                                                    data-testid={`student-questionnaire-delete-${q.id}`}
                                                    className="h-9 w-9 text-destructive hover:text-destructive hover:bg-destructive-muted"
                                                    onClick={() => onDeleteQuestion(q.id)}
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </CardContent>
                </Card>

                {questions.length < 5 && (
                    <div className="p-3 bg-warning-muted text-warning border border-warning-border rounded-surface text-label flex items-center gap-2">
                        <AlertCircle className="w-4 h-4" />
                        按本实验要求，还需添加 {5 - questions.length} 道题目才能继续
                    </div>
                )}
            </div>
            <div className="min-w-0 flex-[1_1_18rem] space-y-5" data-testid="student-questionnaire-reference">
                <Card variant="filled">
                    <CardHeader
                        role="button"
                        tabIndex={0}
                        aria-expanded={!recommendCollapsed}
                        aria-controls="student-recommended-question-list"
                        className="cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => setRecommendCollapsed(!recommendCollapsed)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setRecommendCollapsed(!recommendCollapsed);
                            }
                        }}
                    >
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-body text-foreground">推荐题目</CardTitle>
                            <ChevronDown className={`h-4 w-4 text-muted-foreground ${recommendCollapsed ? "" : "rotate-180"}`} />
                        </div>
                        <CardDescription className="text-muted-foreground">可直接引用教师提供的推荐题目</CardDescription>
                    </CardHeader>
                    {!recommendCollapsed && (
                        <CardContent
                            id="student-recommended-question-list"
                            role="region"
                            tabIndex={0}
                            aria-label="教师推荐题目列表"
                            className="divide-y divide-border max-h-[400px] overflow-y-auto custom-scrollbar"
                        >
                            {recommendQuestions.length > 0 && (
                                <div className="flex justify-start pb-3">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={onUseAllRecommend}
                                        disabled={questions.length >= 50 || allRecommendedImported}
                                        data-testid="student-questionnaire-use-all-recommend"
                                        className="bg-card px-3.5"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        {allRecommendedImported ? "全部推荐题已在问卷中" : "一键导入全部推荐题并绑定"}
                                    </Button>
                                </div>
                            )}
                            {recommendQuestions.length === 0 && (
                                <div className="rounded-surface border border-dashed border-input bg-card p-4 text-label text-muted-foreground text-center">
                                    暂无推荐题目
                                </div>
                            )}
                            {recommendQuestions.map((rq) => {
                                const recommendAlreadyInQuestionnaire = questions.some((q) => q.recommendSourceId === rq.id);
                                return (
                                    <div key={rq.id} className="flex items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="text-label font-medium text-foreground line-clamp-2">{rq.content}</div>
                                            <div className="text-meta text-muted-foreground">
                                                类型：{questionTypeLabels[rq.type]}
                                            </div>
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={recommendAlreadyInQuestionnaire || questions.length >= 50}
                                            className="shrink-0 bg-card px-3"
                                            onClick={() => onUseRecommend(rq)}
                                        >
                                            {recommendAlreadyInQuestionnaire ? "已在问卷中" : "使用此题"}
                                        </Button>
                                    </div>
                                );
                            })}
                        </CardContent>
                    )}
                </Card>
                <Card variant="filled">
                    <CardHeader>
                        <CardTitle className="text-body text-foreground">设计建议</CardTitle>
                    </CardHeader>
                    <CardContent className="text-label text-muted-foreground space-y-2">
                        <p>• 每题只询问一个明确概念，并说明必要的时间范围。</p>
                        <p>• 使用目标人群能理解的简短、中性措辞，避免诱导。</p>
                        <p>• 封闭题选项应尽量互斥、穷尽并按逻辑排序。</p>
                        <p>• 题型和题量应由测量目标决定；提交前请完成一次受访者视角试填。预试答案不进入抽样或分析。</p>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
