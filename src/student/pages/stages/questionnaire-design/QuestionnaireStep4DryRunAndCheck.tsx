import type { RefObject } from "react";
import { AlertCircle, CheckCircle, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ScoreItem {
    label: string;
    status: "pass" | "warning" | "fail";
    message: string;
    points: number;
}

interface QuestionnaireStep4DryRunAndCheckProps {
    title: string;
    welcomeTextLength: number;
    endingTextLength: number;
    questionCount: number;
    invalidOptionQuestions: number[];
    validation: {
        title: boolean;
        welcomeText: boolean;
        endingText: boolean;
        questionCount: boolean;
        optionCount: boolean;
        previewCompleted: boolean;
    };
    basicValidationPassed: boolean;
    previewCompleted: boolean;
    isPreviewValid: boolean;
    requiresTargetBinding: boolean;
    targetBindingPassed: boolean;
    primaryTargetField: string | null;
    primaryTargetQuestionIndex: number | null;
    requiredMissingCount: number;
    warningCount: number;
    structureScore: number;
    scoreItems: ScoreItem[];
    previewTriggerRef: RefObject<HTMLButtonElement | null>;
    onOpenPreview: () => void;
    onJumpStep: (step: 1 | 2 | 3 | 4) => void;
    onAutoBindVariables: () => void;
}

export function QuestionnaireStep4DryRunAndCheck({
    title,
    welcomeTextLength,
    endingTextLength,
    questionCount,
    invalidOptionQuestions,
    validation,
    basicValidationPassed,
    previewCompleted,
    isPreviewValid,
    requiresTargetBinding,
    targetBindingPassed,
    primaryTargetField,
    primaryTargetQuestionIndex,
    requiredMissingCount,
    warningCount,
    structureScore,
    scoreItems,
    previewTriggerRef,
    onOpenPreview,
    onJumpStep,
    onAutoBindVariables,
}: QuestionnaireStep4DryRunAndCheckProps) {
    return (
        <div className="space-y-6">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-4">
                <Card
                    variant="elevated"
                    data-testid="student-questionnaire-dryrun-card"
                    className={`h-fit overflow-hidden ${
                        isPreviewValid
                            ? "border-success-border bg-success-muted"
                            : "border-primary-border bg-primary-muted"
                    }`}
                >
                    {isPreviewValid ? (
                        <CardContent className="py-5">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-surface bg-surface-container-lowest">
                                        <CheckCircle className="h-5 w-5 text-success" />
                                    </div>
                                    <div>
                                        <h3 className="text-body font-semibold text-foreground">受访者视角试填已完成</h3>
                                        <p className="text-label text-muted-foreground">已完成交互自检；这不代表已验证题意、信度或效度。正式认知预试还需邀请目标人群代表，记录理解偏差与修订依据。</p>
                                    </div>
                                </div>
                                <Button
                                    ref={previewTriggerRef}
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={onOpenPreview}
                                    data-testid="student-questionnaire-redo-preview"
                                    className="shrink-0 bg-surface-container-lowest px-4"
                                >
                                    <RotateCcw className="w-4 h-4" />
                                    重新预试
                                </Button>
                            </div>
                        </CardContent>
                    ) : (
                        <div>
                            <div className="border-b border-primary-border px-6 py-4">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 items-center justify-center rounded-surface bg-surface-container-lowest">
                                        <Play className="h-5 w-5 text-primary" />
                                    </div>
                                    <div>
                                        <h3 className="text-subheading font-semibold text-foreground">受访者视角试填</h3>
                                        <p className="mt-0.5 text-meta text-muted-foreground">以受访者身份完整填写一次问卷</p>
                                    </div>
                                </div>
                            </div>
                            <CardContent className="py-5">
                                <div className="flex flex-col items-start gap-4">
                                    <p className="text-label text-muted-foreground leading-relaxed">
                                        完整试填当前问卷，检查题意和作答方式。试填答案不进入抽样或分析。
                                    </p>
                                    <Button
                                        ref={previewTriggerRef}
                                        type="button"
                                        onClick={onOpenPreview}
                                        disabled={!basicValidationPassed}
                                        data-testid="student-questionnaire-start-preview"
                                        className="px-6"
                                    >
                                        <Play className="w-4 h-4" />
                                        开始受访者视角试填
                                    </Button>
                                    {!basicValidationPassed && (
                                        <p className="text-meta text-warning">请先点击右侧校验清单中的快捷跳转补齐未完成项，即可解锁试填。</p>
                                    )}
                                    {basicValidationPassed && previewCompleted && !isPreviewValid && (
                                        <p role="status" className="rounded-control border border-warning-border bg-warning-muted px-3 py-2 text-meta text-warning">
                                            问卷内容在上次试填后已发生修改，请重新完成一次受访者视角试填以核验最新版本。
                                        </p>
                                    )}
                                </div>
                            </CardContent>
                        </div>
                    )}
                </Card>

                <Card variant="outlined" className="h-fit">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-label text-foreground">校验清单</CardTitle>
                        <CardDescription className="text-muted-foreground">完成以下项目后可进入下一阶段</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="divide-y divide-outline-variant rounded-surface bg-surface-container-low px-3.5">
                            <div className="flex items-center justify-between gap-2.5 py-2.5">
                                <div className="flex items-center gap-2.5">
                                    {validation.title ? (
                                        <CheckCircle className="w-4 h-4 text-success shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                                    )}
                                    <span className={`text-label ${validation.title ? "text-foreground" : "text-destructive"}`}>
                                        问卷标题：{title ? "已填写" : "未填写"}
                                    </span>
                                </div>
                                {!validation.title && (
                                    <Button type="button" size="sm" variant="outline" onClick={() => onJumpStep(1)} className="h-7 shrink-0 bg-card px-2 text-meta">
                                        去填写
                                    </Button>
                                )}
                            </div>
                            <div className="flex items-center justify-between gap-2.5 py-2.5">
                                <div className="flex items-center gap-2.5">
                                    {validation.welcomeText ? (
                                        <CheckCircle className="w-4 h-4 text-success shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                                    )}
                                    <span className={`text-label ${validation.welcomeText ? "text-foreground" : "text-destructive"}`}>
                                        欢迎语：{welcomeTextLength} 字 {validation.welcomeText ? "" : "(20-1000字)"}
                                    </span>
                                </div>
                                {!validation.welcomeText && (
                                    <Button type="button" size="sm" variant="outline" onClick={() => onJumpStep(1)} className="h-7 shrink-0 bg-card px-2 text-meta">
                                        去填写
                                    </Button>
                                )}
                            </div>
                            <div className="flex items-center justify-between gap-2.5 py-2.5">
                                <div className="flex items-center gap-2.5">
                                    {validation.questionCount ? (
                                        <CheckCircle className="w-4 h-4 text-success shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                                    )}
                                    <span className={`text-label ${validation.questionCount ? "text-foreground" : "text-destructive"}`}>
                                        题目数量：{questionCount} 道 {validation.questionCount ? "" : "(本实验要求5-50道)"}
                                    </span>
                                </div>
                                {!validation.questionCount && (
                                    <Button type="button" size="sm" variant="outline" onClick={() => onJumpStep(2)} className="h-7 shrink-0 bg-card px-2 text-meta">
                                        去补齐
                                    </Button>
                                )}
                            </div>
                            <div className="flex items-center justify-between gap-2.5 py-2.5">
                                <div className="flex items-center gap-2.5">
                                    {validation.optionCount ? (
                                        <CheckCircle className="w-4 h-4 text-success shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                                    )}
                                    <span className={`text-label ${validation.optionCount ? "text-foreground" : "text-destructive"}`}>
                                        作答配置：{validation.optionCount ? "配置有效" : `Q${invalidOptionQuestions.slice(0, 5).join("、")} 需检查`}
                                    </span>
                                </div>
                                {!validation.optionCount && (
                                    <Button type="button" size="sm" variant="outline" onClick={() => onJumpStep(2)} className="h-7 shrink-0 bg-card px-2 text-meta">
                                        去修正
                                    </Button>
                                )}
                            </div>
                            <div className="flex items-center justify-between gap-2.5 py-2.5">
                                <div className="flex items-center gap-2.5">
                                    {validation.endingText ? (
                                        <CheckCircle className="w-4 h-4 text-success shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                                    )}
                                    <span className={`text-label ${validation.endingText ? "text-foreground" : "text-destructive"}`}>
                                        结束语：{endingTextLength} 字 {validation.endingText ? "" : "(20-1000字)"}
                                    </span>
                                </div>
                                {!validation.endingText && (
                                    <Button type="button" size="sm" variant="outline" onClick={() => onJumpStep(3)} className="h-7 shrink-0 bg-card px-2 text-meta">
                                        去填写
                                    </Button>
                                )}
                            </div>
                            {requiresTargetBinding && (
                                <div className="flex items-center justify-between gap-2.5 py-2.5">
                                    <div className="flex items-center gap-2.5">
                                        {targetBindingPassed ? (
                                            <CheckCircle className="w-4 h-4 text-success shrink-0" />
                                        ) : (
                                            <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                                        )}
                                        <span className={`text-label ${targetBindingPassed ? "text-foreground" : "text-destructive"}`}>
                                            核心指标绑定（{primaryTargetField}）：{targetBindingPassed ? `已关联 Q${(primaryTargetQuestionIndex ?? 0) + 1}` : "尚未绑定对应测量题"}
                                        </span>
                                    </div>
                                    {!targetBindingPassed && (
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            <Button type="button" size="sm" variant="outline" onClick={onAutoBindVariables} className="h-7 bg-card px-2 text-meta">
                                                智能绑定
                                            </Button>
                                            <Button type="button" size="sm" variant="ghost" onClick={() => onJumpStep(2)} className="h-7 px-2 text-meta">
                                                去题目列表
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                            <div className="flex items-center gap-2.5 py-2.5">
                                {validation.previewCompleted ? (
                                    <CheckCircle className="w-4 h-4 text-success shrink-0" />
                                ) : (
                                    <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
                                )}
                                <span className={`text-label ${validation.previewCompleted ? "text-foreground" : "text-destructive"}`}>
                                    受访者视角试填：{validation.previewCompleted ? "已完成" : "未完成（必须以受访者身份完整填写一次；答案不进入估计）"}
                                </span>
                            </div>
                        </div>
                        {requiredMissingCount === 0 ? (
                            <div className="rounded-surface border border-success-border bg-success-muted px-3 py-2 text-label text-success">
                                问卷结构完整，可进入下一阶段。
                                {warningCount > 0 ? ` 另有 ${warningCount} 项建议优化。` : ""}
                            </div>
                        ) : (
                            <div className="rounded-surface border border-destructive-border bg-destructive-muted px-3 py-2 text-label text-destructive" data-testid="student-questionnaire-blocking-summary">
                                仍有 {requiredMissingCount} 项必填检测未通过，需修复后才能继续。
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <Card variant="filled" className="h-fit" data-testid="student-questionnaire-structure">
                <CardHeader className="pb-2">
                    <CardTitle className="text-label text-foreground">结构完整度检查</CardTitle>
                    <CardDescription className="text-muted-foreground">仅检查可机械验证的格式，满分100分</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-baseline gap-2">
                            <span className="text-label text-muted-foreground">结构完整度</span>
                            <span className="text-subheading font-semibold text-foreground">{structureScore} / 100</span>
                        </div>
                        <div className="text-meta text-muted-foreground">
                            {structureScore === 100
                                ? "自动格式检查通过"
                                : structureScore >= 70
                                    ? "仍有格式项待完善"
                                    : "请先完善基础结构"}
                        </div>
                    </div>
                    <p className="text-meta leading-relaxed text-muted-foreground">
                        100分不代表问卷具有良好效度、信度或无偏措辞。单一概念、题序、选项互斥与穷尽等仍需人工复核和预测试。
                    </p>
                    <div className="divide-y divide-border border-t border-border">
                        {scoreItems.map((item) => (
                            <div key={item.label} className="flex items-baseline justify-between gap-3 py-3">
                                <div className="min-w-0">
                                    <span className="text-label text-foreground">{item.label}</span>
                                    <span
                                        className={`text-meta ml-2 ${item.status === "pass"
                                            ? "text-success"
                                            : item.status === "warning"
                                                ? "text-warning"
                                                : "text-destructive"
                                            }`}
                                    >
                                        {item.message}
                                    </span>
                                </div>
                                <span className="text-meta font-mono text-muted-foreground shrink-0 ml-2">{item.points} 分</span>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
