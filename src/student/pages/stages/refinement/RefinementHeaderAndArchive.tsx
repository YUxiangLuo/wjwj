import { ArrowRight, ChevronDown, ChevronLeft, Layers, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import { WaveDeltaScorecard, type WaveSnapshotMetric } from "@/components/charts/WaveDeltaScorecard";
import {
    ADJUSTMENT_ACTION_LABELS,
    ADJUSTMENT_ISSUE_LABELS,
    WaveLoopSnapshot,
} from "@/components/WaveLoopSnapshot";
import type { ExperimentData, ExperimentWaveView } from "@/domain/experiment/types";
import type { AdjustmentActionKey, AdjustmentIssueKey } from "@/domain/fieldwork";
import { StageActions } from "../../../components/StageActions";

export function RefinementBriefAndScorecard({
    activeWave,
    activeWaveNum,
    formalWaves,
    viewingWaveNum,
    setViewingWaveNum,
    adjustmentBriefExpanded,
    setAdjustmentBriefExpanded,
    identifiedIssues,
    plannedActions,
    rationale,
    hasAdjustmentBrief,
    firstWaveMetric,
    activeWaveMetric,
    inspectedPriorWave,
    activeWaveHasDiagnostics,
}: {
    activeWave: ExperimentWaveView | null;
    activeWaveNum: number;
    formalWaves: ExperimentWaveView[];
    viewingWaveNum: number;
    setViewingWaveNum: (waveNum: number) => void;
    adjustmentBriefExpanded: boolean;
    setAdjustmentBriefExpanded: (updater: (prev: boolean) => boolean) => void;
    identifiedIssues: AdjustmentIssueKey[];
    plannedActions: AdjustmentActionKey[];
    rationale?: string;
    hasAdjustmentBrief: boolean;
    firstWaveMetric: WaveSnapshotMetric | null;
    activeWaveMetric: WaveSnapshotMetric | null;
    inspectedPriorWave: ExperimentWaveView | null;
    activeWaveHasDiagnostics: boolean;
}) {
    return (
        <>
            <section className="rounded-surface border border-outline-variant bg-surface-container-lowest px-4 py-2.5 shadow-surface" data-testid="student-refinement-brief-bar">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <StatusBadge intent="auxiliary" dot data-testid="student-refinement-wave-badge">
                            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                            当前执行：{activeWave?.label ?? `第 ${activeWaveNum} 轮 · 调优正式投放`}
                        </StatusBadge>
                        {hasAdjustmentBrief ? (
                            <button
                                type="button"
                                aria-expanded={adjustmentBriefExpanded}
                                aria-controls="stage4-adjustment-brief-details"
                                data-testid="student-refinement-adjustment-toggle"
                                onClick={() => setAdjustmentBriefExpanded((prev) => !prev)}
                                className="inline-flex items-center gap-1.5 rounded-pill border border-outline-variant bg-surface-container px-3 py-1 text-meta font-medium text-foreground outline-none transition-colors duration-100 hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <span>调优单：{identifiedIssues.length} 项问题 · {plannedActions.length} 项动作</span>
                                <ChevronDown
                                    className={`h-3.5 w-3.5 text-muted-foreground ${adjustmentBriefExpanded ? "rotate-180" : ""}`}
                                    aria-hidden="true"
                                />
                            </button>
                        ) : (
                            <span className="text-meta text-muted-foreground">
                                结合首轮实测参数优化问卷、样本量与抽样策略
                            </span>
                        )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {formalWaves.length >= 2 && (
                            <div className="flex flex-wrap items-center gap-1 rounded-pill bg-surface-container p-1" data-testid="student-refinement-wave-switcher">
                                {formalWaves.map((fw) => {
                                    const isCurrentActive = fw.waveNumber === (activeWave?.waveNumber ?? activeWaveNum);
                                    const isSelected = fw.waveNumber === viewingWaveNum;
                                    return (
                                        <button
                                            key={fw.waveNumber}
                                            type="button"
                                            aria-pressed={isSelected}
                                            onClick={() => setViewingWaveNum(fw.waveNumber)}
                                            data-testid={`student-refinement-switch-wave-${fw.waveNumber}`}
                                            className={`rounded-pill border px-3 py-1 text-meta transition-colors duration-100 ${
                                                isSelected
                                                    ? "border-auxiliary-border bg-auxiliary-muted font-semibold text-auxiliary-strong"
                                                    : "border-transparent font-medium text-muted-foreground hover:bg-surface-container-high hover:text-foreground"
                                            }`}
                                        >
                                            Wave {fw.waveNumber}{isCurrentActive ? "（当前）" : "（历史）"}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
                {adjustmentBriefExpanded && hasAdjustmentBrief && (
                    <div
                        id="stage4-adjustment-brief-details"
                        data-testid="student-refinement-adjustment-details"
                        className="mt-2.5 space-y-2 border-t border-border pt-2.5"
                    >
                        {identifiedIssues.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                {identifiedIssues.map((issue) => (
                                    <StatusBadge key={issue} intent="warning">
                                        问题：{ADJUSTMENT_ISSUE_LABELS[issue] ?? issue}
                                    </StatusBadge>
                                ))}
                            </div>
                        )}
                        <p className="max-w-3xl text-label text-foreground">
                            <strong className="font-medium">本轮调优动作：</strong>
                            {plannedActions.map((a) => ADJUSTMENT_ACTION_LABELS[a] ?? a).join("；") || "结合首轮实测参数优化问卷、样本量与抽样策略"}
                        </p>
                        {rationale && (
                            <p className="max-w-3xl text-meta leading-relaxed text-muted-foreground">
                                调优依据：{rationale}
                            </p>
                        )}
                    </div>
                )}
            </section>

            {firstWaveMetric && activeWaveMetric && (
                <WaveDeltaScorecard firstWave={firstWaveMetric} finalWave={activeWaveMetric} />
            )}

            {!inspectedPriorWave && activeWave && activeWave.waveNumber >= 3 && !activeWaveHasDiagnostics && (
                <div
                    role="status"
                    data-testid="student-refinement-wave3-onboarding"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-surface border border-auxiliary-border bg-auxiliary-muted px-3.5 py-2 text-meta text-foreground"
                >
                    <span className="min-w-0 flex-1">
                        已进入<strong className="font-semibold text-auxiliary-strong">第 {activeWave.waveNumber} 轮进阶微调</strong>（继承上一轮基线），按需调整问卷或样本量后重新抽样投放。
                    </span>
                    {formalWaves.length >= 2 && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 shrink-0 bg-surface-container-lowest px-2.5 text-meta"
                            onClick={() => setViewingWaveNum(formalWaves[formalWaves.length - 2]!.waveNumber)}
                        >
                            对照 Wave {formalWaves[formalWaves.length - 2]!.waveNumber} 结果
                        </Button>
                    )}
                </div>
            )}
        </>
    );
}

export function RefinementPriorWaveArchiveCard({
    wave1,
    inspectedPriorWave,
    activeWaveNumber,
    canCompleteStage4,
    analysisTarget,
    unitLabel,
    onBackToActive,
}: {
    wave1: ExperimentWaveView | null;
    inspectedPriorWave: ExperimentWaveView;
    activeWaveNumber: number;
    canCompleteStage4: boolean;
    analysisTarget: ExperimentData["analysisTarget"];
    unitLabel: string;
    onBackToActive: () => void;
}) {
    return (
        <Card
            variant="filled"
            className="border-auxiliary-border bg-surface-container-low p-5"
            data-testid="student-refinement-prior-wave-view"
        >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-subheading font-semibold text-foreground">
                            只读复盘：{inspectedPriorWave.label}
                        </h3>
                        <StatusBadge intent="auxiliary" dot>只读历史档案</StatusBadge>
                    </div>
                    <p className="text-meta text-muted-foreground">
                        此波次已归档锁定，可对照查看历史漏斗与估计结果；返回当前第 {activeWaveNumber} 轮可继续编辑与投放。
                    </p>
                </div>
                <Button
                    type="button"
                    variant={canCompleteStage4 ? "outline" : "secondary"}
                    size="sm"
                    onClick={onBackToActive}
                    data-testid="student-refinement-back-to-active-wave"
                >
                    返回当前 Wave {activeWaveNumber} 工作台
                </Button>
            </div>
            <WaveLoopSnapshot
                waves={wave1 ? [wave1, inspectedPriorWave] : [inspectedPriorWave]}
                analysisTarget={analysisTarget}
                unitLabel={unitLabel}
            />
        </Card>
    );
}

export function ExtraRefinementWaveDisclosure({
    waveCount,
    activeWaveNumber,
    creatingNewWave,
    refreshRequired,
    onCreateExtraWave,
}: {
    waveCount: number;
    activeWaveNumber: number;
    creatingNewWave: boolean;
    refreshRequired: boolean;
    onCreateExtraWave: () => void;
}) {
    return (
        <details
            data-testid="student-refinement-extra-wave-disclosure"
            className="rounded-surface border border-outline-variant bg-surface-container-low px-4 py-3"
        >
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-label font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span>进阶探索（选做）：已完成标准正式轮，如需对比更优样本量或问卷可追加微调波次</span>
                <StatusBadge intent="auxiliary">当前第 {waveCount} / 4 轮</StatusBadge>
            </summary>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-3">
                <p className="text-meta text-muted-foreground">
                    追加新波次会将当前第 {activeWaveNumber} 轮归档为只读历史记录，并基于当前基线开启新一轮参数实验。
                </p>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onCreateExtraWave}
                    disabled={creatingNewWave || refreshRequired}
                    data-testid="student-refinement-new-wave"
                    className="shrink-0 bg-card"
                >
                    {creatingNewWave ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-1.5 h-3.5 w-3.5" />}
                    追加第 {waveCount + 1} 轮进阶微调
                </Button>
            </div>
        </details>
    );
}

export function RefinementStageFooter({
    onPrev,
    completing,
    canCompleteStage4,
    refreshRequired,
    blockerText,
    showBlockerAction,
    onResolveBlocker,
    onComplete,
}: {
    onPrev: () => void;
    completing: boolean;
    canCompleteStage4: boolean;
    refreshRequired: boolean;
    blockerText?: string;
    showBlockerAction: boolean;
    onResolveBlocker: () => void;
    onComplete: () => void;
}) {
    return (
        <StageActions>
            <Button variant="outline" onClick={onPrev} disabled={completing} data-testid="student-refinement-prev">
                <ChevronLeft className="mr-1 h-4 w-4" />
                查看质检诊断单
            </Button>
            <div className="flex flex-wrap items-center justify-end gap-3">
                {blockerText && (
                    <div className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground" data-testid="student-refinement-blocker-hint">
                        <span>待完成：{blockerText}</span>
                        {showBlockerAction && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-meta"
                                onClick={onResolveBlocker}
                            >
                                前往处理
                            </Button>
                        )}
                    </div>
                )}
                <Button
                    type="button"
                    variant={canCompleteStage4 ? "default" : "outline"}
                    onClick={onComplete}
                    disabled={!canCompleteStage4 || completing || refreshRequired}
                    data-testid="student-refinement-complete"
                >
                    {completing ? (
                        <><Loader2 className="h-4 w-4 animate-spin" />正在汇总正式数据…</>
                    ) : (
                        <>完成正式投放，进入商务决策报告<ArrowRight className="h-4 w-4" /></>
                    )}
                </Button>
            </div>
        </StageActions>
    );
}
