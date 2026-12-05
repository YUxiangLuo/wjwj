import { CheckCircle2, Coins, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { MethodFieldworkDiagnostics } from "@/domain/fieldwork";
import { formatStatistic } from "@/utils/statistic-format";

interface WaveFormalPlanCardProps {
    N: number;
    estimationType: "mean" | "proportion";
    unitLabel: string;
    wave1Diag: MethodFieldworkDiagnostics | null;
    wave1SampleSize: number | null;
    verifiedEmpiricalVariance: number | null;
    populationVariance: number | null;
    isPlanInheritedPrior: boolean;
    isPlanUnconfirmedFromPilot: boolean;
    confidenceLevel: string;
    setConfidenceLevel: (v: string) => void;
    marginOfErrorInput: string;
    setMarginOfErrorInput: (v: string) => void;
    marginOfError: number;
    nonResponsePctInput: string;
    setNonResponsePctInput: (v: string) => void;
    nonResponsePct: number;
    varianceSource: "wave1_empirical" | "population";
    setVarianceSource: (v: "wave1_empirical" | "population") => void;
    activeVariance: number | null | undefined;
    designEffectInput: string;
    setDesignEffectInput: (v: string) => void;
    designEffect: number;
    customFinalSizeInput: string | null;
    setCustomFinalSizeInput: (v: string | null) => void;
    bounds: { min: number; max: number };
    stepDetails: { formulaLabel: string; n0: number; n2: number };
    recommendedSize: number;
    effectiveFinalSize: number;
    isFinalSizeValid: boolean;
    estimatedFormalCost: number;
    expectedFormalCompletes: number;
    planValidationError: string | null;
    needsFormalPlanSave: boolean;
    canCompleteStage4: boolean;
    savingPlan: boolean;
    statsLoading: boolean;
    refreshRequired: boolean;
    onImportWave1Empirical: () => void;
    onSaveWavePlan: () => void;
}

export function WaveFormalPlanCard({
    N,
    estimationType,
    unitLabel,
    wave1Diag,
    wave1SampleSize,
    verifiedEmpiricalVariance,
    populationVariance,
    isPlanInheritedPrior,
    isPlanUnconfirmedFromPilot,
    confidenceLevel,
    setConfidenceLevel,
    marginOfErrorInput,
    setMarginOfErrorInput,
    marginOfError,
    nonResponsePctInput,
    setNonResponsePctInput,
    nonResponsePct,
    varianceSource,
    setVarianceSource,
    activeVariance,
    designEffectInput,
    setDesignEffectInput,
    designEffect,
    customFinalSizeInput,
    setCustomFinalSizeInput,
    bounds,
    stepDetails,
    recommendedSize,
    effectiveFinalSize,
    isFinalSizeValid,
    estimatedFormalCost,
    expectedFormalCompletes,
    planValidationError,
    needsFormalPlanSave,
    canCompleteStage4,
    savingPlan,
    statsLoading,
    refreshRequired,
    onImportWave1Empirical,
    onSaveWavePlan,
}: WaveFormalPlanCardProps) {
    return (
        <Card variant="elevated">
            <CardHeader className="border-b border-border pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="text-section-title text-foreground">基于首轮实测参数重算正式投放样本量</CardTitle>
                        <CardDescription className="mt-1">
                            用首轮试投获得的实测无回答率与样本标准差替代盲目猜测，确保质检清洗后仍满足目标商业决策精度
                        </CardDescription>
                    </div>
                    {wave1Diag && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={onImportWave1Empirical}
                            data-testid="student-refinement-import-empirical"
                            className="shrink-0"
                        >
                            <RefreshCw className="h-4 w-4" />
                            {estimationType === "proportion" ? "一键代入首轮实测无回答率" : "一键代入首轮实测无回答率与样本方差"}
                        </Button>
                    )}
                </div>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
                {isPlanInheritedPrior && (
                    <p role="status" className="rounded-control bg-muted px-3.5 py-2.5 text-meta text-muted-foreground">
                        正式投放阶段须采用首轮实测样本方差 s² 或抽样框总体方差 σ²（不能沿用试投轮的先验猜测值），请核对下方参数并保存正式轮样本量。
                    </p>
                )}
                {!isPlanInheritedPrior && isPlanUnconfirmedFromPilot && (
                    <p role="status" data-testid="student-refinement-pilot-plan-notice" className="rounded-control bg-muted px-3.5 py-2.5 text-meta text-muted-foreground">
                        当前表单初始沿用了首轮试投参数（n={wave1SampleSize}）。建议点击右上角「一键代入首轮实测无回答率」并收紧正式轮目标误差限，随后点击底部「保存正式轮样本量并去抽样」。
                    </p>
                )}
                <div className="grid grid-cols-3 items-end gap-4">
                    <div className="min-w-0 space-y-2">
                        <Label className="text-foreground">正式轮置信水平</Label>
                        <Select
                            value={confidenceLevel}
                            onValueChange={(v) => {
                                setConfidenceLevel(v);
                                setCustomFinalSizeInput(null);
                            }}
                        >
                            <SelectTrigger aria-label="选择正式轮置信水平" className="w-full min-w-0 bg-card [&>span]:truncate">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="90">90% (Z = 1.645)</SelectItem>
                                <SelectItem value="95">95% (Z = 1.960)</SelectItem>
                                <SelectItem value="99">99% (Z = 2.576)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="formal-margin-error" className="text-foreground">
                            {estimationType === "mean"
                                ? `正式轮目标误差限 e${unitLabel ? `（${unitLabel}）` : ""}`
                                : "正式轮目标误差限 E (1%–10%)"}
                        </Label>
                        <Input
                            id="formal-margin-error"
                            type="number"
                            min={estimationType === "proportion" ? 1 : 0.1}
                            max={estimationType === "proportion" ? 10 : undefined}
                            step={estimationType === "mean" ? 0.5 : 1}
                            value={marginOfErrorInput}
                            aria-invalid={!Number.isFinite(marginOfError) || marginOfError <= 0 || (estimationType === "proportion" && (marginOfError < 1 || marginOfError > 10)) || undefined}
                            onChange={(e) => {
                                setMarginOfErrorInput(e.target.value);
                                setCustomFinalSizeInput(null);
                            }}
                            className="bg-card tabular-nums"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="formal-nrr" className="text-foreground">
                            预期无回答/损耗率 (%)
                            {wave1Diag && <span className="ml-1 text-meta text-muted-foreground">（首轮实测 {wave1Diag.empiricalNonResponseRatePct}%）</span>}
                        </Label>
                        <Input
                            id="formal-nrr"
                            type="number"
                            min={0}
                            max={50}
                            step="any"
                            value={nonResponsePctInput}
                            aria-invalid={!Number.isFinite(nonResponsePct) || nonResponsePct < 0 || nonResponsePct > 50 || undefined}
                            onChange={(e) => {
                                setNonResponsePctInput(e.target.value);
                                setCustomFinalSizeInput(null);
                            }}
                            className="bg-card tabular-nums"
                        />
                    </div>
                </div>

                {estimationType === "mean" && (
                    <div className="grid grid-cols-2 items-end gap-4 rounded-surface bg-muted p-4">
                        <div className="min-w-0 space-y-2">
                            <Label className="text-foreground">正式轮方差参数依据</Label>
                            <Select
                                value={varianceSource}
                                onValueChange={(v) => {
                                    setVarianceSource(v as "wave1_empirical" | "population");
                                    setCustomFinalSizeInput(null);
                                }}
                            >
                                <SelectTrigger aria-label="选择正式轮方差参数依据" className="w-full min-w-0 bg-card [&>span]:truncate">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="wave1_empirical" disabled={verifiedEmpiricalVariance === null}>
                                        首轮质检后实测样本方差 s²{verifiedEmpiricalVariance === null ? "（首轮有效样本不足以计算）" : "（闭环实证推荐）"}
                                    </SelectItem>
                                    <SelectItem value="population" disabled={!populationVariance}>
                                        抽样框已知总体方差 σ²（教学基准）
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label className="text-foreground">当前代入方差数值</Label>
                            <div className="flex h-9 items-center justify-between rounded-control border border-border bg-card px-3 font-mono text-label tabular-nums">
                                <span>{activeVariance ? formatStatistic(activeVariance, 2) : "—"}</span>
                                {activeVariance && (
                                    <span className="text-meta text-muted-foreground">
                                        标准差 ≈ {formatStatistic(Math.sqrt(activeVariance), 2)}{unitLabel ? ` ${unitLabel}` : ""}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-4 rounded-surface bg-muted p-4">
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-muted-foreground">
                            <span>四步推导（{stepDetails.formulaLabel}）</span>
                            <span className="font-mono tabular-nums text-foreground">
                                n₀={stepDetails.n0} → FPC={stepDetails.n2} → 推荐 {recommendedSize} 份
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Label htmlFor="formal-final-size" className="shrink-0 text-label font-medium text-foreground">
                                正式轮发放样本量：
                            </Label>
                            <Input
                                id="formal-final-size"
                                type="number"
                                min={bounds.min}
                                max={bounds.max}
                                value={customFinalSizeInput ?? String(recommendedSize)}
                                aria-invalid={!isFinalSizeValid || undefined}
                                onChange={(e) => setCustomFinalSizeInput(e.target.value)}
                                data-testid="student-refinement-final-size"
                                className="h-9 w-28 bg-card font-mono font-medium tabular-nums"
                            />
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setCustomFinalSizeInput(null)}
                                className="bg-card text-meta"
                            >
                                采用推荐值 {recommendedSize}
                            </Button>
                        </div>
                        <p className="text-meta text-muted-foreground">
                            首轮发放：{wave1SampleSize ?? "—"} 份 → 正式轮规划：{isFinalSizeValid ? effectiveFinalSize : "—"} 份（范围 {bounds.min}–{bounds.max}）
                        </p>
                        {wave1SampleSize != null && isFinalSizeValid && effectiveFinalSize <= wave1SampleSize && effectiveFinalSize < N && (
                            <p className="text-meta text-warning">
                                提示：当前正式轮样本量（{effectiveFinalSize} 份）未高于首轮试投（{wave1SampleSize} 份）；正式投放建议适当收紧目标误差限以提升决策精度。
                            </p>
                        )}
                    </div>

                    <div className="flex flex-col justify-between rounded-control border border-auxiliary-border bg-auxiliary-muted p-3.5">
                        <div className="flex items-center justify-between gap-2 text-meta font-medium text-auxiliary-strong">
                            <span className="flex items-center gap-1.5">
                                <Coins className="h-4 w-4 text-auxiliary-strong" aria-hidden="true" />
                                正式轮参考经费预估
                            </span>
                            <span className="text-section-title font-semibold tabular-nums text-auxiliary-strong">¥{formatStatistic(estimatedFormalCost, 0)}</span>
                        </div>
                        <p className="mt-1 text-meta text-muted-foreground tabular-nums">
                            首轮实际参考成本 ¥{formatStatistic(wave1Diag?.totalEstimatedCost ?? 0, 0)} · 本轮预期有效完答约 {expectedFormalCompletes} 份
                        </p>
                    </div>
                </div>

                {planValidationError && (
                    <p role="alert" data-testid="student-refinement-plan-error" className="text-meta font-medium text-destructive">
                        {planValidationError}
                    </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2 text-meta text-muted-foreground">
                        <Label htmlFor="formal-deff" className="text-meta">设计效应 deff：</Label>
                        <Input
                            id="formal-deff"
                            type="number"
                            step={0.1}
                            min={0.5}
                            max={5}
                            value={designEffectInput}
                            aria-invalid={!Number.isFinite(designEffect) || designEffect < 0.5 || designEffect > 5 || undefined}
                            onChange={(e) => {
                                setDesignEffectInput(e.target.value);
                                setCustomFinalSizeInput(null);
                            }}
                            className="h-8 w-20 bg-card text-center font-mono text-meta"
                        />
                    </div>
                    <Button
                        type="button"
                        variant={needsFormalPlanSave && !canCompleteStage4 ? "default" : "outline"}
                        onClick={onSaveWavePlan}
                        disabled={savingPlan || planValidationError !== null || statsLoading || refreshRequired}
                        data-testid="student-refinement-save-plan"
                        className="px-5"
                    >
                        {savingPlan ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                        保存正式轮样本量并去抽样
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
