import { AlertCircle, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/StatusBadge";
import { FieldworkFunnelChart } from "@/components/charts/FieldworkFunnelChart";
import { StratumComparisonChart } from "@/components/charts/StratumComparisonChart";
import type { CleaningConfig, MethodFieldworkDiagnostics } from "@/domain/fieldwork";
import type { MethodKey } from "@/domain/experiment/types";
import { formatStatistic } from "@/utils/statistic-format";
import { WAVE_METHOD_LABELS } from "../../../components/WaveSamplingWorkbench";

export function WaveFormalSamplingBanner({
    isPlanDirty,
    effectiveFinalSize,
    lockedTargetN,
    savingPlan,
    completedFormalMethodsCount,
    enabledMethodsCount,
    policyProgress,
    onJumpPlan,
    onSaveWavePlan,
}: {
    isPlanDirty: boolean;
    effectiveFinalSize: number;
    lockedTargetN: number;
    savingPlan: boolean;
    completedFormalMethodsCount: number;
    enabledMethodsCount: number;
    policyProgress: {
        canComplete: boolean;
        missingRequired: MethodKey[];
        minimumCompleted: number;
    };
    onJumpPlan: () => void;
    onSaveWavePlan: () => void;
}) {
    return (
        <>
            {isPlanDirty && (
                <div
                    role="status"
                    data-testid="student-refinement-unsaved-plan-warning"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-warning-border bg-warning-muted px-4 py-3 text-meta text-warning"
                >
                    <span className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        步骤 2 样本量参数已修改但尚未保存（待保存 {effectiveFinalSize} 份，当前抽样仍按旧值 {lockedTargetN} 份执行）。
                    </span>
                    <div className="flex items-center gap-2">
                        <Button type="button" variant="outline" size="sm" className="h-8 bg-card px-3 text-meta" onClick={onJumpPlan}>
                            返回步骤 2 核对
                        </Button>
                        <Button type="button" variant="secondary" size="sm" className="h-8 px-3 text-meta" disabled={savingPlan} onClick={onSaveWavePlan}>
                            保存新样本量（{effectiveFinalSize} 份）
                        </Button>
                    </div>
                </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-border bg-card px-4 py-3 text-label">
                <div className="flex flex-wrap items-center gap-5">
                    <span>正式轮目标样本量：<strong className="font-mono tabular-nums">{lockedTargetN} 份</strong></span>
                    <span>
                        已完成抽样方法：
                        <strong className={`ml-1 font-mono tabular-nums ${policyProgress.canComplete ? "text-success" : "text-warning"}`}>
                            {completedFormalMethodsCount} / {enabledMethodsCount}
                        </strong>
                    </span>
                </div>
                <span className="text-meta text-muted-foreground">
                    {policyProgress.canComplete
                        ? "抽样策略要求已满足，请点击下方「执行正式问卷投放与质检」"
                        : policyProgress.missingRequired.length > 0
                            ? `还需完成必做方法：${policyProgress.missingRequired.map((m) => WAVE_METHOD_LABELS[m]).join("、")}`
                            : `还需再完成 ${policyProgress.minimumCompleted - completedFormalMethodsCount} 种启用方法用于效率对照`}
                </span>
            </div>
        </>
    );
}

interface WaveFormalDispatchCardProps {
    cleaningConfig: CleaningConfig | undefined;
    updatingWaveCleaning: boolean;
    dispatchSeed: string;
    setDispatchSeed: (seed: string) => void;
    dispatching: boolean;
    needsFormalDispatch: boolean;
    allCompletedMethodsDispatched: boolean;
    isQuestionnaireDirty: boolean;
    targetBindingPassed: boolean;
    primaryTargetField: string | null;
    policyProgress: {
        canComplete: boolean;
        missingRequired: MethodKey[];
        minimumCompleted: number;
    };
    completedFormalMethodsCount: number;
    activeDiag: MethodFieldworkDiagnostics | null;
    refreshRequired: boolean;
    onToggleWaveCleaning: (patch: Partial<CleaningConfig>) => void;
    onDispatchFormal: () => void;
    onJumpQuestionnaire: () => void;
}

export function WaveFormalDispatchCard({
    cleaningConfig,
    updatingWaveCleaning,
    dispatchSeed,
    setDispatchSeed,
    dispatching,
    needsFormalDispatch,
    allCompletedMethodsDispatched,
    isQuestionnaireDirty,
    targetBindingPassed,
    primaryTargetField,
    policyProgress,
    completedFormalMethodsCount,
    activeDiag,
    refreshRequired,
    onToggleWaveCleaning,
    onDispatchFormal,
    onJumpQuestionnaire,
}: WaveFormalDispatchCardProps) {
    return (
        <Card variant="elevated" data-testid="student-refinement-dispatch-card">
            <CardHeader className="border-b border-border pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="flex items-center gap-2 text-section-title text-foreground">
                            <Send className="h-5 w-5 text-primary" />
                            执行正式问卷投放与回收质检
                        </CardTitle>
                        <CardDescription className="mt-1">
                            向当前轮次已完成的所有抽样方法名单同步发放问卷，检验调优后的有效样本留存率与客群结构平衡度
                        </CardDescription>
                    </div>
                    {allCompletedMethodsDispatched && !isQuestionnaireDirty ? (
                        <StatusBadge intent="success">正式轮全部名单已发放回收</StatusBadge>
                    ) : (
                        <StatusBadge intent="neutral">待执行正式轮问卷发放</StatusBadge>
                    )}
                </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-surface bg-muted p-4">
                    <div className="flex flex-wrap items-center gap-5">
                        <div className="flex items-center gap-2">
                            <Switch
                                id="formal-clean-speeder"
                                checked={cleaningConfig?.removeSpeeders ?? true}
                                disabled={updatingWaveCleaning || refreshRequired}
                                onCheckedChange={(val) => onToggleWaveCleaning({ removeSpeeders: val })}
                            />
                            <Label htmlFor="formal-clean-speeder" className="cursor-pointer text-meta">剔除闪电卷</Label>
                        </div>
                        <div className="flex items-center gap-2">
                            <Switch
                                id="formal-clean-straight"
                                checked={cleaningConfig?.removeStraightliners ?? true}
                                disabled={updatingWaveCleaning || refreshRequired}
                                onCheckedChange={(val) => onToggleWaveCleaning({ removeStraightliners: val })}
                            />
                            <Label htmlFor="formal-clean-straight" className="cursor-pointer text-meta">剔除直线卷</Label>
                        </div>
                        <div className="flex items-center gap-2">
                            <Label htmlFor="formal-dispatch-seed" className="text-meta text-muted-foreground">发放种子：</Label>
                            <Input
                                id="formal-dispatch-seed"
                                type="number"
                                placeholder="可选"
                                value={dispatchSeed}
                                onChange={(e) => setDispatchSeed(e.target.value)}
                                className="h-8 w-28 bg-card text-meta"
                            />
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant={needsFormalDispatch ? "default" : "outline"}
                        onClick={onDispatchFormal}
                        disabled={!policyProgress.canComplete || isQuestionnaireDirty || !targetBindingPassed || dispatching || refreshRequired}
                        data-testid="student-refinement-dispatch"
                        className="px-5"
                    >
                        {dispatching ? (
                            <><Loader2 className="h-4 w-4 animate-spin" />正在投放并质检…</>
                        ) : (
                            <><Send className="h-4 w-4" />{allCompletedMethodsDispatched ? "重新发放当前正式轮问卷" : "执行正式问卷投放与回收"}</>
                        )}
                    </Button>
                </div>

                {!policyProgress.canComplete && (
                    <p className="flex items-center gap-2 text-meta text-muted-foreground" data-testid="student-refinement-dispatch-policy-hint">
                        <AlertCircle className="h-4 w-4 shrink-0 text-warning" />
                        {policyProgress.missingRequired.length > 0
                            ? `请先在上方完成必做抽样方法（${policyProgress.missingRequired.map((m) => WAVE_METHOD_LABELS[m]).join("、")}），再统一发放正式轮问卷。`
                            : `请先完成至少 ${policyProgress.minimumCompleted} 种启用抽样方法（当前已完成 ${completedFormalMethodsCount} 种），再统一发放正式轮问卷。`}
                    </p>
                )}

                {!targetBindingPassed && primaryTargetField && (
                    <div
                        role="alert"
                        data-testid="student-refinement-unbound-target-warning"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-destructive-border bg-destructive-muted px-3.5 py-2 text-meta text-destructive"
                    >
                        <span className="flex items-center gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            核心商业研究指标「{primaryTargetField}」尚未关联到问卷题目，请先前往步骤 1 绑定并保存问卷。
                        </span>
                        <Button type="button" variant="outline" size="sm" className="h-7 bg-card px-2 text-meta" onClick={onJumpQuestionnaire}>
                            前往关联主指标
                        </Button>
                    </div>
                )}

                {isQuestionnaireDirty && targetBindingPassed && (
                    <div
                        role="status"
                        data-testid="student-refinement-unsaved-questionnaire-warning"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-warning-border bg-warning-muted px-3.5 py-2 text-meta text-warning"
                    >
                        <span className="flex items-center gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            步骤 1 问卷存在未保存的修订，请先保存修订问卷再执行正式问卷投放。
                        </span>
                        <Button type="button" variant="outline" size="sm" className="h-7 bg-card px-2 text-meta" onClick={onJumpQuestionnaire}>
                            前往保存修订问卷
                        </Button>
                    </div>
                )}

                {!isQuestionnaireDirty && !allCompletedMethodsDispatched && completedFormalMethodsCount > 0 && (
                    <p className="flex items-center gap-2 text-meta text-warning">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        您已更新抽样名单或问卷，请点击「执行正式问卷投放与回收」获取最新实证答卷后再进入第五阶段。
                    </p>
                )}

                {activeDiag && (
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,28rem),1fr))] gap-4 pt-2">
                        <FieldworkFunnelChart
                            totalEstimatedCost={activeDiag.totalEstimatedCost}
                            unitEffectiveCost={activeDiag.unitEffectiveCost}
                            stages={[
                                { key: "inv", label: "1. 正式发放邀约", count: activeDiag.invitedCount, description: `${WAVE_METHOD_LABELS[activeDiag.method]}名单`, tone: "primary" },
                                { key: "con", label: "2. 成功触达", count: activeDiag.contactedCount, description: `失联 ${activeDiag.notContactedCount} 份`, tone: "info" },
                                { key: "raw", label: "3. 原始完答", count: activeDiag.completedRawCount, description: `拒访 ${activeDiag.refusedCount} · 弃答 ${activeDiag.breakoffCount}`, tone: "warning" },
                                { key: "val", label: "4. 质检有效卷", count: activeDiag.cleanedValidCount, description: `有效率 ${formatStatistic(activeDiag.effectiveRatePct, 1)}%`, tone: "success" },
                            ]}
                        />
                        {activeDiag.stratumField && activeDiag.strata.length > 0 && (
                            <StratumComparisonChart
                                stratumField={activeDiag.stratumField}
                                rows={activeDiag.strata}
                            />
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
