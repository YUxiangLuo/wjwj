import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/StatusBadge";
import { FieldworkFunnelChart } from "@/components/charts/FieldworkFunnelChart";
import type { SamplePlanData } from "@/domain/experiment/types";
import type { MethodFieldworkDiagnostics } from "@/domain/fieldwork";
import { formatStatistic } from "@/utils/statistic-format";
import { WAVE_METHOD_LABELS } from "../../../components/WaveSamplingWorkbench";

export function PilotDispatchCard({
    hasSavedPlan,
    isPlanDirty,
    planValidationError,
    completedPilotMethodsCount,
    allPilotMethodsDispatched,
    hasStalePilotSampling,
    needsStep3Dispatch,
    dispatchSeed,
    setDispatchSeed,
    dispatching,
    refreshRequired,
    savedPlan,
    pilotDiag,
    onDispatchPilot,
}: {
    hasSavedPlan: boolean;
    isPlanDirty: boolean;
    planValidationError: string | null;
    completedPilotMethodsCount: number;
    allPilotMethodsDispatched: boolean;
    hasStalePilotSampling: boolean;
    needsStep3Dispatch: boolean;
    dispatchSeed: string;
    setDispatchSeed: (seed: string) => void;
    dispatching: boolean;
    refreshRequired: boolean;
    savedPlan: SamplePlanData | null;
    pilotDiag: MethodFieldworkDiagnostics | null;
    onDispatchPilot: () => void;
}) {
    return (
        <Card variant="elevated" data-testid="student-pilot-dispatch-card">
            <CardHeader className="border-b border-border pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="flex items-center gap-2 text-section-title text-foreground">
                            <Send className="h-5 w-5 text-primary" />
                            步骤 3 · 向试投名单发放问卷并模拟市场回收
                        </CardTitle>
                        <CardDescription className="mt-1">
                            系统将按您设计的阶段一问卷题量、隐私说明、变量绑定和数值范围，模拟受访者的真实触达、拒访、弃答及敷衍作答行为。
                        </CardDescription>
                    </div>
                    {allPilotMethodsDispatched ? (
                        <StatusBadge intent="success">首轮问卷已回收</StatusBadge>
                    ) : hasStalePilotSampling ? (
                        <StatusBadge intent="warning">名单已更新待重发</StatusBadge>
                    ) : completedPilotMethodsCount > 0 ? (
                        <StatusBadge intent="info">名单就绪待发放</StatusBadge>
                    ) : (
                        <StatusBadge intent="neutral">待抽取名单后解锁</StatusBadge>
                    )}
                </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
                <div className="flex flex-wrap items-end justify-between gap-4 rounded-surface bg-muted p-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="pilot-dispatch-seed" className="text-meta text-muted-foreground">
                            实地发放模拟种子（可选，留空自动生成随机回执流）
                        </Label>
                        <Input
                            id="pilot-dispatch-seed"
                            type="number"
                            placeholder="留空随机模拟"
                            value={dispatchSeed}
                            onChange={(e) => setDispatchSeed(e.target.value)}
                            className="h-9 w-48 bg-card"
                        />
                    </div>
                    <Button
                        type="button"
                        variant={needsStep3Dispatch ? "default" : "outline"}
                        onClick={onDispatchPilot}
                        disabled={completedPilotMethodsCount === 0 || isPlanDirty || planValidationError !== null || dispatching || refreshRequired}
                        data-testid="student-pilot-dispatch"
                        className="px-5"
                    >
                        {dispatching ? (
                            <><Loader2 className="h-4 w-4 animate-spin" />正在发放并回收答卷…</>
                        ) : (
                            <><Send className="h-4 w-4" />{allPilotMethodsDispatched ? "重新模拟发放试投问卷" : "发放首轮试投问卷"}</>
                        )}
                    </Button>
                </div>

                {completedPilotMethodsCount === 0 && (
                    <p role="status" data-testid="student-pilot-dispatch-locked-hint" className="rounded-control border border-dashed border-border bg-muted px-4 py-3 text-meta text-muted-foreground">
                        {!hasSavedPlan
                            ? "解锁说明：请先在上方完成「步骤 1 · 保存首轮样本量方案」并在「步骤 2 · 抽取受访者名单」，随后即可发放试投问卷。"
                            : "解锁说明：请先在上方「步骤 2」抽取至少一种试投受访者名单，随后即可点击「发放首轮试投问卷」。"}
                    </p>
                )}

                {completedPilotMethodsCount > 0 && isPlanDirty && (
                    <p role="status" className="rounded-control border border-warning-border bg-warning-muted px-4 py-3 text-meta text-warning">
                        步骤 1 的样本量参数有未保存修改，请先在步骤 1 点击「更新首轮样本量方案」并重新核对抽样名单后再发放问卷。
                    </p>
                )}

                {completedPilotMethodsCount > 0 && !allPilotMethodsDispatched && !hasStalePilotSampling && !isPlanDirty && (
                    <div role="status" className="flex items-center gap-2.5 rounded-control bg-muted px-4 py-3 text-meta text-foreground">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                        <span>首轮受访者名单已就绪！请点击上方「发放首轮试投问卷」执行虚拟市场触达与回收模拟。</span>
                    </div>
                )}

                {hasStalePilotSampling && (
                    <div
                        role="status"
                        data-testid="student-pilot-stale-dispatch-warning"
                        className="flex items-start gap-2.5 rounded-control border border-warning-border bg-warning-muted px-4 py-3 text-meta text-warning"
                    >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>您已重新抽取或新增试投受访者名单，请点击上方「发放首轮试投问卷」同步最新名单的回收数据后再进入质检诊断阶段。</span>
                    </div>
                )}

                {pilotDiag && !hasStalePilotSampling && (
                    <div className="space-y-4" data-testid="student-pilot-dispatch-result">
                        <FieldworkFunnelChart
                            targetRequiredCount={savedPlan ? Math.round(savedPlan.finalSampleSize * (1 - savedPlan.nonResponseRate)) : undefined}
                            totalEstimatedCost={pilotDiag.totalEstimatedCost}
                            unitEffectiveCost={pilotDiag.unitEffectiveCost}
                            stages={[
                                {
                                    key: "invited",
                                    label: "1. 发出试投问卷",
                                    count: pilotDiag.invitedCount,
                                    description: `按${WAVE_METHOD_LABELS[pilotDiag.method]}名单触达`,
                                    tone: "primary",
                                },
                                {
                                    key: "contacted",
                                    label: "2. 成功触达受访者",
                                    count: pilotDiag.contactedCount,
                                    description: `渠道失联 ${pilotDiag.notContactedCount} 份`,
                                    tone: "info",
                                },
                                {
                                    key: "completed_raw",
                                    label: "3. 原始回收完答卷",
                                    count: pilotDiag.completedRawCount,
                                    description: `拒访 ${pilotDiag.refusedCount} 份 · 中途弃答 ${pilotDiag.breakoffCount} 份`,
                                    tone: "warning",
                                },
                                {
                                    key: "cleaned_valid",
                                    label: "4. 初步有效答卷",
                                    count: pilotDiag.cleanedValidCount,
                                    description: `检出可疑闪电卷 ${pilotDiag.speederCount} 份 · 直线卷 ${pilotDiag.straightlinerCount} 份`,
                                    tone: "success",
                                },
                            ]}
                        />

                        <div className="flex items-start gap-2.5 rounded-surface border border-warning-border bg-warning-muted p-4 text-label text-warning">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                                <p className="font-semibold">首轮试投已完成回收！请进入下一阶段深入质检与诊断：</p>
                                <p className="mt-1 text-meta leading-relaxed">
                                    首轮实测综合无回答/损耗率达 <strong>{pilotDiag.empiricalNonResponseRatePct}%</strong>
                                    {pilotDiag.speederCount + pilotDiag.straightlinerCount > 0
                                        ? `，且混入 ${pilotDiag.speederCount + pilotDiag.straightlinerCount} 份疑似敷衍废卷`
                                        : ""}
                                    {pilotDiag.maxStratumBiasPp != null && pilotDiag.maxStratumBiasPp >= 4
                                        ? `，最大客群结构偏倚达 ${formatStatistic(pilotDiag.maxStratumBiasPp, 1)} 个百分点`
                                        : ""}
                                    。下一步我们将执行废卷清洗并制定二轮抽样调优方案！
                                </p>
                            </div>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

export function PilotReadinessSidebar({
    hasSavedPlan,
    isPlanDirty,
    planValidationError,
    planSavedSize,
    completedPilotMethodsCount,
    allPilotMethodsDispatched,
    hasStalePilotSampling,
    pilotDiag,
}: {
    hasSavedPlan: boolean;
    isPlanDirty: boolean;
    planValidationError: string | null;
    planSavedSize: number;
    completedPilotMethodsCount: number;
    allPilotMethodsDispatched: boolean;
    hasStalePilotSampling: boolean;
    pilotDiag: MethodFieldworkDiagnostics | null;
}) {
    const step1Done = hasSavedPlan && !isPlanDirty && !planValidationError;
    const step2Done = completedPilotMethodsCount > 0;
    const step3Done = allPilotMethodsDispatched;

    return (
        <aside className="sticky top-40 space-y-4">
            <Card variant="filled" data-testid="student-pilot-checklist-card">
                <CardHeader className="border-b border-outline-variant pb-3">
                    <CardTitle className="text-subheading text-foreground">首轮试投通关清单</CardTitle>
                    <CardDescription>完成三步闭环即可进入阶段三质检台</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-4 text-label">
                    <div className={`flex items-center gap-2.5 rounded-control border p-3 ${step1Done ? "border-success-border bg-success-muted font-medium text-success" : isPlanDirty ? "border-warning-border bg-warning-muted font-medium text-warning" : "border-outline-variant bg-surface-container-lowest text-muted-foreground"}`}>
                        {step1Done ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                        ) : isPlanDirty ? (
                            <AlertCircle className="h-4 w-4 shrink-0" />
                        ) : (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-circle border border-outline-variant bg-surface-container-low font-mono text-meta">1</span>
                        )}
                        <span>{step1Done ? `1. 保存试投样本量规划（${planSavedSize} 份）` : isPlanDirty ? "1. 参数已改动，需更新方案" : "1. 保存试投样本量规划"}</span>
                    </div>
                    <div className={`flex items-center gap-2.5 rounded-control border p-3 ${step2Done ? "border-success-border bg-success-muted font-medium text-success" : "border-outline-variant bg-surface-container-lowest text-muted-foreground"}`}>
                        {step2Done ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                        ) : (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-circle border border-outline-variant bg-surface-container-low font-mono text-meta">2</span>
                        )}
                        <span>2. 抽取首轮受访者名单{step2Done ? "（已就绪）" : ""}</span>
                    </div>
                    <div className={`flex items-center gap-2.5 rounded-control border p-3 ${step3Done ? "border-success-border bg-success-muted font-medium text-success" : hasStalePilotSampling ? "border-warning-border bg-warning-muted font-medium text-warning" : "border-outline-variant bg-surface-container-lowest text-muted-foreground"}`}>
                        {step3Done ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                        ) : hasStalePilotSampling ? (
                            <AlertCircle className="h-4 w-4 shrink-0" />
                        ) : (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-circle border border-outline-variant bg-surface-container-low font-mono text-meta">3</span>
                        )}
                        <span>
                            3. {hasStalePilotSampling ? "名单已更新，需重新发放问卷" : `发放问卷并回收试投答卷${pilotDiag && step3Done ? `（有效 ${pilotDiag.cleanedValidCount} 份）` : ""}`}
                        </span>
                    </div>
                </CardContent>
            </Card>

            <Card variant="filled" data-testid="student-pilot-tips-card">
                <CardHeader className="pb-2">
                    <CardTitle className="text-label font-semibold text-foreground">为什么商业调研必须先试投？</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-meta leading-relaxed text-muted-foreground">
                    <p>1. 检验问卷长度与题序是否引发受访者中途弃答或闪电敷衍作答。</p>
                    <p>2. 检验数值题上下限是否误截断真实极端值或零值客户。</p>
                    <p>3. 获取实测有效回收率与样本标准差 s，避免正式大规模投放盲目拍脑袋。</p>
                </CardContent>
            </Card>
        </aside>
    );
}
