import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, FileText, Loader2, Pencil, Sparkles, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatScoringWeightTotal, isScoringWeightTotalValid, isValidScoringWeightValue } from "@/lib/scoring-weights";
import { QuestionEditor } from "@/components/questionnaire/QuestionEditor";
import { questionTypeLabels } from "@/lib/questionnaire-labels";
import { QUESTION_SECTION_LABELS } from "@/lib/questionnaire-templates";
import type { QuestionType } from "@/lib/questionnaire-types";
import type { VariableDictionary } from "@/domain/variables/types";
import type { Question, TopicDetail } from "../../api-client";
import { teacherApi } from "../../api-client";
import type { FieldMappingState } from "../StudyContractEditor";
import { formatOptionPrefix, parseWeightInput } from "../../topic/question-recommendation";

export function WizardStep5AttachmentsPanel({
    editingTopicId,
    attachments,
    uploadingAttachment,
    onAttachmentUpload,
    onRefreshTopicDetail,
    runAction,
}: {
    editingTopicId: number | null;
    attachments: TopicDetail["attachments"];
    uploadingAttachment: boolean;
    onAttachmentUpload: (file: File) => void;
    onRefreshTopicDetail: (id: number) => Promise<void>;
    runAction: (action: () => void | Promise<unknown>) => Promise<void>;
}) {
    const attachmentInputRef = useRef<HTMLInputElement>(null);

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
                <Label htmlFor="teacher-topic-attachment-file" className="text-foreground">教学资料上传</Label>
                <a className="text-meta font-medium text-primary hover:underline" href="/templates/调查问卷设计规范与模板.docx" download>下载标准问卷模板</a>
            </div>
            <div className="rounded-surface border border-dashed border-input bg-surface-container-low p-6 text-center transition-colors duration-100 hover:border-primary-border">
                <Upload className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="mb-1 text-label font-medium text-foreground">上传教学资料附件</p>
                <p className="mb-4 text-meta text-muted-foreground">
                    支持 PDF、Word、PPT（单文件不超过 50 MB）、图片 PNG/JPG/GIF（不超过 10 MB）及视频 MP4/WebM（不超过 120 MB）；最多 20 个附件，总计不超过 500 MB
                </p>
                <input
                    ref={attachmentInputRef}
                    id="teacher-topic-attachment-file"
                    data-testid="teacher-topic-attachment-file"
                    aria-label="选择教学资料附件文件"
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.gif,.mp4,.webm"
                    disabled={uploadingAttachment}
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) onAttachmentUpload(file);
                    }}
                />
                <Button
                    type="button"
                    variant="outline"
                    data-testid="teacher-topic-attachment-select"
                    disabled={uploadingAttachment}
                    className="bg-card"
                    onClick={() => attachmentInputRef.current?.click()}
                >
                    {uploadingAttachment ? (
                        <>
                            <Loader2 aria-hidden="true" className="mr-1.5 h-4 w-4 animate-spin" />
                            上传中...
                        </>
                    ) : (
                        <>
                            <Upload aria-hidden="true" className="mr-1.5 h-4 w-4" />
                            选择附件文件
                        </>
                    )}
                </Button>
            </div>
            {uploadingAttachment && <div role="status" aria-live="polite" className="flex items-center gap-2 text-label text-primary"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> 上传中...</div>}
            <div className="mt-4 space-y-2">
                {attachments.map((a) => (
                    <div key={a.id} className="group flex items-center justify-between rounded-surface border border-border bg-card px-4 py-3 text-label hover:bg-muted">
                        <div className="flex items-center gap-3">
                            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <span className="text-foreground">{a.fileName}</span>
                        </div>
                        <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`删除附件：${a.fileName}`}
                            title={`删除附件：${a.fileName}`}
                            className="text-muted-foreground hover:bg-destructive-muted hover:text-destructive"
                            onClick={() => void runAction(async () => {
                                const result = await teacherApi.deleteAttachment(editingTopicId!, a.id);
                                if (!result.success) throw new Error("删除失败");
                                await onRefreshTopicDetail(editingTopicId!);
                            })}
                        >
                            <X className="h-4 w-4" />
                        </Button>
                    </div>
                ))}
                {attachments.length === 0 && <div className="py-4 text-center text-label text-muted-foreground">暂无附件</div>}
            </div>
        </div>
    );
}

export function WizardStep6QuestionsPanel({
    fieldMapping,
    recommendQuestions,
    setRecommendQuestions,
    confirmedDictionary,
    generateNotice,
    onGenerateRecommendQuestions,
}: {
    fieldMapping: FieldMappingState;
    recommendQuestions: Question[];
    setRecommendQuestions: (value: Question[] | ((prev: Question[]) => Question[])) => void;
    confirmedDictionary: VariableDictionary | null;
    generateNotice: string | null;
    onGenerateRecommendQuestions: () => void;
}) {
    const [questionEditorOpen, setQuestionEditorOpen] = useState(false);
    const [editingQuestion, setEditingQuestion] = useState<Question | undefined>(undefined);

    const handleAddQuestion = () => {
        setEditingQuestion(undefined);
        setQuestionEditorOpen(true);
    };

    const handleEditQuestion = (q: Question) => {
        setEditingQuestion(q);
        setQuestionEditorOpen(true);
    };

    const handleSaveQuestion = (saved: Question) => {
        setRecommendQuestions((prev) => {
            const idx = prev.findIndex((q) => q.id === saved.id);
            if (idx >= 0) {
                const next = [...prev];
                next[idx] = saved;
                return next;
            }
            return [...prev, saved];
        });
    };

    const handleDeleteQuestion = (idx: number) => {
        setRecommendQuestions((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleMoveQuestion = (idx: number, direction: "up" | "down") => {
        setRecommendQuestions((prev) => {
            const next = [...prev];
            const targetIdx = direction === "up" ? idx - 1 : idx + 1;
            if (targetIdx < 0 || targetIdx >= next.length) return prev;
            const temp = next[idx]!;
            next[idx] = next[targetIdx]!;
            next[targetIdx] = temp;
            return next;
        });
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <Label className="text-foreground">推荐题目（已配置 {recommendQuestions.length} / 30 题）</Label>
                    <p className="mt-0.5 text-meta text-muted-foreground">
                        学生设计问卷时可一键引用推荐题目；数值题与匹配类别选项的单选题可直接绑定课题变量。
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    {(fieldMapping.numeric.length + fieldMapping.stratified.length + fieldMapping.others.length) > 0 && recommendQuestions.length < 30 && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid="teacher-topic-question-generate"
                            onClick={onGenerateRecommendQuestions}
                        >
                            <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" />
                            按映射字段生成推荐题
                        </Button>
                    )}
                    <Button
                        data-testid="teacher-topic-question-add"
                        variant="secondary"
                        size="sm"
                        disabled={recommendQuestions.length >= 30}
                        onClick={handleAddQuestion}
                    >
                        + 添加题目
                    </Button>
                </div>
            </div>
            {generateNotice && (
                <p
                    role="status"
                    data-testid="teacher-topic-question-generate-notice"
                    className="rounded-surface border border-warning-border bg-warning-muted px-3.5 py-2.5 text-meta text-warning"
                >
                    {generateNotice}
                </p>
            )}
            <div
                role="region"
                tabIndex={0}
                aria-label="推荐题目列表"
                className="custom-scrollbar max-h-[400px] space-y-2.5 overflow-y-auto pr-1"
            >
                {recommendQuestions.map((q, idx) => {
                    const qt = q.type as QuestionType;
                    const optionsArr = q.options ?? [];
                    return (
                        <div key={q.id} className="group relative rounded-surface border border-outline-variant bg-surface-container-lowest p-4 transition-colors duration-100 hover:border-input">
                            <div className="flex items-start gap-3">
                                <div className="flex flex-col gap-0.5 pt-0.5">
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`上移第 ${idx + 1} 题`}
                                        className="h-6 w-6 text-muted-foreground hover:text-foreground"
                                        disabled={idx === 0}
                                        onClick={() => handleMoveQuestion(idx, "up")}
                                    >
                                        <ArrowUp className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`下移第 ${idx + 1} 题`}
                                        className="h-6 w-6 text-muted-foreground hover:text-foreground"
                                        disabled={idx === recommendQuestions.length - 1}
                                        onClick={() => handleMoveQuestion(idx, "down")}
                                    >
                                        <ArrowDown className="h-3.5 w-3.5" />
                                    </Button>
                                </div>

                                <div className="min-w-0 flex-1">
                                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                                        <span className="font-mono text-meta text-muted-foreground">{idx + 1}.</span>
                                        <span className="rounded-control border border-border bg-muted px-2 py-0.5 text-meta text-muted-foreground">
                                            {questionTypeLabels[qt] ?? "未知"}
                                        </span>
                                        {q.section && QUESTION_SECTION_LABELS[q.section] && (
                                            <span className="rounded-control border border-border bg-muted px-2 py-0.5 text-meta text-muted-foreground">
                                                {QUESTION_SECTION_LABELS[q.section]}
                                            </span>
                                        )}
                                    </div>
                                    <p data-testid={`teacher-topic-question-content-${idx}`} className="text-label leading-relaxed text-foreground">
                                        {q.content || <span className="italic text-muted-foreground">未填写题目内容</span>}
                                    </p>
                                    {(q.type === "single" || q.type === "multiple") && optionsArr.length > 0 && (
                                        <div
                                            role={optionsArr.length > 12 ? "region" : undefined}
                                            tabIndex={optionsArr.length > 12 ? 0 : undefined}
                                            aria-label={optionsArr.length > 12 ? `第 ${idx + 1} 题选项列表` : undefined}
                                            className={optionsArr.length > 12 ? "custom-scrollbar mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-control pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" : "mt-2 flex flex-wrap gap-1.5"}
                                        >
                                            {optionsArr.map((opt, i) => (
                                                <span key={i} className="rounded-control bg-muted px-2 py-0.5 text-meta text-muted-foreground">
                                                    {formatOptionPrefix(i)} {opt}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                    {q.type === "boolean" && (
                                        <p className="mt-1 text-meta text-muted-foreground">选项：是 / 否</p>
                                    )}
                                    {q.type === "scale" && (
                                        <p className="mt-1 text-meta text-muted-foreground">
                                            量表：{q.scaleMin ?? 1}–{q.scaleMax ?? 10} 分
                                            {q.scaleMinLabel || q.scaleMaxLabel
                                                ? `（${q.scaleMinLabel ?? ""} — ${q.scaleMaxLabel ?? ""}）`
                                                : ""}
                                        </p>
                                    )}
                                    {q.type === "numeric" && (q.unit || q.numericMin !== undefined || q.numericMax !== undefined) && (
                                        <p className="mt-1 text-meta tabular-nums text-muted-foreground">
                                            数值设置：
                                            {q.unit ? `单位「${q.unit}」` : "无单位"}
                                            {(q.numericMin !== undefined || q.numericMax !== undefined)
                                                ? ` · 量程 ${q.numericMin ?? "-∞"} ～ ${q.numericMax ?? "+∞"}`
                                                : ""}
                                        </p>
                                    )}
                                </div>

                                <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`编辑第 ${idx + 1} 题`}
                                        className="h-8 w-8 text-muted-foreground hover:bg-secondary hover:text-foreground"
                                        onClick={() => handleEditQuestion(q)}
                                    >
                                        <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`删除第 ${idx + 1} 题`}
                                        className="h-8 w-8 text-muted-foreground hover:bg-destructive-muted hover:text-destructive"
                                        onClick={() => handleDeleteQuestion(idx)}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        </div>
                    );
                })}
                {recommendQuestions.length === 0 && <div className="py-8 text-center text-label text-muted-foreground">暂无推荐题目，点击「+ 添加题目」开始创建</div>}
            </div>

            <QuestionEditor
                open={questionEditorOpen}
                onOpenChange={setQuestionEditorOpen}
                question={editingQuestion}
                dictionary={confirmedDictionary}
                allowExtendedSingleOptions={Boolean(confirmedDictionary)}
                onSave={handleSaveQuestion}
            />
        </div>
    );
}

export function WizardStep7WeightsPanel({
    isPublishedTopic,
    weightConfig,
    setWeightConfig,
}: {
    isPublishedTopic: boolean;
    weightConfig: { questionnaire: number; process: number; report: number };
    setWeightConfig: (value: { questionnaire: number; process: number; report: number } | ((prev: { questionnaire: number; process: number; report: number }) => { questionnaire: number; process: number; report: number })) => void;
}) {
    const qPrecisionErr = !isValidScoringWeightValue(weightConfig.questionnaire);
    const pPrecisionErr = !isValidScoringWeightValue(weightConfig.process);
    const rPrecisionErr = !isValidScoringWeightValue(weightConfig.report);
    const hasPrecisionErr = qPrecisionErr || pPrecisionErr || rPrecisionErr;
    const qOut = qPrecisionErr || weightConfig.questionnaire < 10 || weightConfig.questionnaire > 50;
    const pOut = pPrecisionErr || weightConfig.process < 20 || weightConfig.process > 60;
    const rOut = rPrecisionErr || weightConfig.report < 10 || weightConfig.report > 50;
    const totalValid = isScoringWeightTotalValid(weightConfig);
    const formattedSum = formatScoringWeightTotal(weightConfig);
    const weightsValid = !qOut && !pOut && !rOut && totalValid;
    const qSafe = Number.isFinite(weightConfig.questionnaire) ? Math.max(0, weightConfig.questionnaire) : 0;
    const pSafe = Number.isFinite(weightConfig.process) ? Math.max(0, weightConfig.process) : 0;
    const rSafe = Number.isFinite(weightConfig.report) ? Math.max(0, weightConfig.report) : 0;
    const barScale = Math.max(100, qSafe + pSafe + rSafe);
    const qBarPct = (qSafe / barScale) * 100;
    const pBarPct = (pSafe / barScale) * 100;
    const rBarPct = (rSafe / barScale) * 100;

    return (
        <div className="space-y-5">
            {isPublishedTopic ? (
                <div className="rounded-surface border border-outline-variant bg-surface-container-low px-4 py-3 text-label text-muted-foreground">
                    该实验模板已发布，评分规则不可修改，仅可查看当前权重。
                </div>
            ) : (
                <p className="text-meta text-muted-foreground">
                    配置三项成绩的加权比例（三项之和须等于 100%，发布后锁定为批改与总分计算基准）。
                </p>
            )}
            <div className="grid grid-cols-3 gap-5">
                <div className={cn("relative space-y-3 overflow-hidden rounded-surface border bg-surface-container-lowest p-5 shadow-surface", !isPublishedTopic && qOut ? "border-destructive-border" : "border-outline-variant")}>
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-chart-2" />
                    <div>
                        <div className="flex items-center gap-2">
                            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-circle bg-chart-2" />
                            <Label htmlFor="teacher-topic-weight-questionnaire" className="text-subheading font-semibold text-foreground">问卷设计权重</Label>
                        </div>
                        <p className={`mt-1 text-meta tabular-nums ${!isPublishedTopic && qOut ? "text-destructive" : "text-muted-foreground"}`}>允许范围：10% – 50%</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Input
                            id="teacher-topic-weight-questionnaire"
                            data-testid="teacher-topic-weight-questionnaire"
                            type="number"
                            min={10}
                            max={50}
                            step={0.01}
                            aria-invalid={!isPublishedTopic && qOut}
                            disabled={isPublishedTopic}
                            value={weightConfig.questionnaire}
                            onChange={(e) => setWeightConfig(prev => ({
                                ...prev,
                                questionnaire: parseWeightInput(e.target, prev.questionnaire),
                            }))}
                            className="h-14 bg-card text-center text-page-title font-semibold tabular-nums"
                        />
                        <span className="text-section-title font-semibold text-muted-foreground">%</span>
                    </div>
                </div>
                <div className={cn("relative space-y-3 overflow-hidden rounded-surface border bg-surface-container-lowest p-5 shadow-surface", !isPublishedTopic && pOut ? "border-destructive-border" : "border-outline-variant")}>
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-chart-3" />
                    <div>
                        <div className="flex items-center gap-2">
                            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-circle bg-chart-3" />
                            <Label htmlFor="teacher-topic-weight-process" className="text-subheading font-semibold text-foreground">实验过程权重</Label>
                        </div>
                        <p className={`mt-1 text-meta tabular-nums ${!isPublishedTopic && pOut ? "text-destructive" : "text-muted-foreground"}`}>允许范围：20% – 60%</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Input
                            id="teacher-topic-weight-process"
                            data-testid="teacher-topic-weight-process"
                            type="number"
                            min={20}
                            max={60}
                            step={0.01}
                            aria-invalid={!isPublishedTopic && pOut}
                            disabled={isPublishedTopic}
                            value={weightConfig.process}
                            onChange={(e) => setWeightConfig(prev => ({
                                ...prev,
                                process: parseWeightInput(e.target, prev.process),
                            }))}
                            className="h-14 bg-card text-center text-page-title font-semibold tabular-nums"
                        />
                        <span className="text-section-title font-semibold text-muted-foreground">%</span>
                    </div>
                </div>
                <div className={cn("relative space-y-3 overflow-hidden rounded-surface border bg-surface-container-lowest p-5 shadow-surface", !isPublishedTopic && rOut ? "border-destructive-border" : "border-outline-variant")}>
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-chart-4" />
                    <div>
                        <div className="flex items-center gap-2">
                            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-circle bg-chart-4" />
                            <Label htmlFor="teacher-topic-weight-report" className="text-subheading font-semibold text-foreground">实验报告权重</Label>
                        </div>
                        <p className={`mt-1 text-meta tabular-nums ${!isPublishedTopic && rOut ? "text-destructive" : "text-muted-foreground"}`}>允许范围：10% – 50%</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Input
                            id="teacher-topic-weight-report"
                            data-testid="teacher-topic-weight-report"
                            type="number"
                            min={10}
                            max={50}
                            step={0.01}
                            aria-invalid={!isPublishedTopic && rOut}
                            disabled={isPublishedTopic}
                            value={weightConfig.report}
                            onChange={(e) => setWeightConfig(prev => ({
                                ...prev,
                                report: parseWeightInput(e.target, prev.report),
                            }))}
                            className="h-14 bg-card text-center text-page-title font-semibold tabular-nums"
                        />
                        <span className="text-section-title font-semibold text-muted-foreground">%</span>
                    </div>
                </div>
            </div>
            <div
                data-testid="teacher-topic-weight-summary"
                className={cn(
                    "space-y-3 rounded-surface border px-4 py-3.5 transition-colors duration-100",
                    weightsValid
                        ? "border-success-border bg-success-muted"
                        : "border-destructive-border bg-destructive-muted",
                )}
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <span className="text-label font-medium text-foreground">当前总权重</span>
                        {!isPublishedTopic && !weightsValid && (
                            <p className="mt-0.5 text-meta text-destructive">
                                {hasPrecisionErr
                                    ? "分项权重最多保留两位小数"
                                    : !totalValid
                                        ? `当前总和为 ${formattedSum}%，须调整至 100%`
                                        : "存在超出允许范围的分项权重，请按卡片范围提示调整"}
                            </p>
                        )}
                    </div>
                    <span className={`text-page-title font-semibold tabular-nums ${weightsValid ? "text-success" : "text-destructive"}`}>
                        {formattedSum}%
                    </span>
                </div>
                <div
                    data-testid="teacher-topic-weight-bar"
                    role="img"
                    aria-label={`评分权重比例：问卷设计 ${weightConfig.questionnaire}%，实验过程 ${weightConfig.process}%，实验报告 ${weightConfig.report}%`}
                    className="flex h-2.5 overflow-hidden rounded-pill bg-surface-container-highest"
                >
                    <div className="bg-chart-2 transition-[width] duration-100" style={{ width: `${qBarPct}%` }} title={`问卷设计 ${weightConfig.questionnaire}%`} />
                    <div className="bg-chart-3 transition-[width] duration-100" style={{ width: `${pBarPct}%` }} title={`实验过程 ${weightConfig.process}%`} />
                    <div className="bg-chart-4 transition-[width] duration-100" style={{ width: `${rBarPct}%` }} title={`实验报告 ${weightConfig.report}%`} />
                </div>
                <div className="flex flex-wrap items-center gap-5 text-meta text-foreground">
                    <span className="flex items-center gap-1.5 tabular-nums"><span aria-hidden="true" className="h-2 w-2 rounded-circle bg-chart-2" />问卷设计 {weightConfig.questionnaire}%</span>
                    <span className="flex items-center gap-1.5 tabular-nums"><span aria-hidden="true" className="h-2 w-2 rounded-circle bg-chart-3" />实验过程 {weightConfig.process}%</span>
                    <span className="flex items-center gap-1.5 tabular-nums"><span aria-hidden="true" className="h-2 w-2 rounded-circle bg-chart-4" />实验报告 {weightConfig.report}%</span>
                </div>
            </div>
        </div>
    );
}
