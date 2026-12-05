import { Download, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RichTextEditor } from "@/components/RichTextEditor";
import type { TargetAnalysisMetrics } from "@/domain/experiment/analysis-types";
import type { SamplePlanData, SamplingResultsData } from "@/domain/experiment/types";
import type { SamplingPolicyV1 } from "@/lib/sampling-policy";
import { formatTargetEstimate, formatTargetMargin } from "../../../components/TargetMetricsPanel";
import { SamplePlanDecisionPanel, SamplingMethodParamsPanel } from "../analysis-params-panels";
import { METHOD_META, type MethodKey } from "../analysis-utils";

export function DecisionReportWorkspace({
    minLength,
    maxLength,
    reportContent,
    setReportContent,
    onInsertOutline,
    target,
    completedAnalysisMethods,
    samplePlan,
    samplingResults,
    populationSize,
    samplingPolicy,
    onJumpOverview,
}: {
    minLength: number;
    maxLength: number;
    reportContent: string;
    setReportContent: (content: string) => void;
    onInsertOutline: () => void;
    target: TargetAnalysisMetrics | null | undefined;
    completedAnalysisMethods: MethodKey[];
    samplePlan: SamplePlanData | null;
    samplingResults: SamplingResultsData | null;
    populationSize: number;
    samplingPolicy: SamplingPolicyV1;
    onJumpOverview: () => void;
}) {
    return (
        <div className="flex flex-wrap items-start gap-5">
            <Card variant="elevated" className="min-w-0 flex-[3_1_36rem] gap-0 py-0" data-testid="student-report-editor-card">
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 p-5">
                    <div>
                        <CardTitle>
                            <h2 className="text-section-title font-semibold">撰写商业统计分析与管理决策报告</h2>
                        </CardTitle>
                        <CardDescription className="mt-1">
                            报告需 {minLength}–{maxLength} 字。请结合试投质检复盘、抽样误差比较与细分客群洞察给出可执行商业建议。
                        </CardDescription>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onInsertOutline}
                        data-testid="student-report-insert-outline"
                        className="shrink-0"
                    >
                        <FileText className="h-3.5 w-3.5" />
                        插入商业决策提纲框架
                    </Button>
                </CardHeader>
                <CardContent className="px-3 pb-3 pt-1">
                    <Label htmlFor="report" className="sr-only">
                        报告正文
                    </Label>
                    <RichTextEditor
                        dataTestId="student-analysis-report"
                        editorTestId="student-analysis-report-editor"
                        id="report"
                        ariaLabel="报告正文"
                        showWordCount={false}
                        placeholder="这次调查要回答什么问题？各方法得到了什么结果？请引用具体数值，并说明结论的适用范围。"
                        value={reportContent}
                        onChange={setReportContent}
                        editorClassName="min-h-[10rem] h-[clamp(10rem,calc(100dvh-30rem),26rem)] overflow-y-auto"
                    />
                </CardContent>
            </Card>
            <aside
                className="min-w-0 flex-[1_1_18rem] space-y-6 rounded-surface bg-surface-container p-5"
                aria-label="报告写作参考"
                data-testid="student-report-reference-rail"
            >
                {target && (
                    <section className="space-y-3">
                        <h3 className="text-subheading font-semibold">结果速查</h3>
                        <p className="text-meta text-muted-foreground">{target.contract.contract.researchQuestion}</p>
                        {completedAnalysisMethods.map((method) => (
                            <div key={method} className="border-t border-outline-variant pt-3 text-label">
                                <p className="font-medium text-foreground">{METHOD_META[method].label}</p>
                                <p className="mt-1 font-semibold tabular-nums text-primary">
                                    估计 {formatTargetEstimate(target.methods[method].estimate, target.contract.contract.target.kind, target.unit)}
                                </p>
                                <p className="mt-1 text-meta text-muted-foreground">
                                    教学半宽 {formatTargetMargin(target.methods[method].marginOfError, target.contract.contract.target.kind, target.unit)}
                                </p>
                            </div>
                        ))}
                        <Button type="button" variant="outline" size="sm" className="bg-surface-container-lowest" onClick={onJumpOverview}>
                            查看完整结果与条件
                        </Button>
                    </section>
                )}
                <section className="space-y-3 border-t border-outline-variant pt-5">
                    <h3 className="text-subheading font-semibold">规划与抽样档案速查</h3>
                    <details className="rounded-control border border-outline-variant bg-surface-container-lowest p-3">
                        <summary className="cursor-pointer text-label font-medium text-foreground" data-testid="student-analysis-section-tab-plan">
                            样本量规划参数
                        </summary>
                        <div className="mt-3 min-w-0">
                            <SamplePlanDecisionPanel samplePlan={samplePlan} populationSize={populationSize} />
                        </div>
                    </details>
                    <details className="rounded-control border border-outline-variant bg-surface-container-lowest p-3">
                        <summary className="cursor-pointer text-label font-medium text-foreground" data-testid="student-analysis-section-tab-sampling">
                            抽样执行记录
                        </summary>
                        <div className="mt-3 min-w-0">
                            <SamplingMethodParamsPanel
                                samplingResults={samplingResults}
                                targetSampleSize={samplePlan?.finalSampleSize ?? null}
                                populationSize={populationSize}
                                samplingPolicy={samplingPolicy}
                            />
                        </div>
                    </details>
                </section>
                <section className="space-y-3 border-t border-outline-variant pt-5">
                    <h3 className="text-subheading font-semibold">写作提纲</h3>
                    <ol className="list-decimal space-y-3 pl-5 text-label leading-relaxed text-muted-foreground">
                        <li>
                            <strong className="font-medium text-foreground">研究问题与方法。</strong>估计哪个指标？为什么选择这些方法？
                        </li>
                        <li>
                            <strong className="font-medium text-foreground">结果与比较。</strong>引用估计值和误差，说明方法之间的差异。
                        </li>
                        <li>
                            <strong className="font-medium text-foreground">结论与限制。</strong>精度是否满足要求？哪些假设会影响解释？
                        </li>
                        <li>
                            <strong className="font-medium text-foreground">改进方向。</strong>如果再做一次，会调整样本量、抽样设计还是问卷？
                        </li>
                    </ol>
                </section>
                <p className="text-meta leading-relaxed text-muted-foreground">
                    保存后先预览；在预览页确认提交，教师才会收到报告。
                </p>
            </aside>
        </div>
    );
}

export function ExportSamplingDataDialog({
    open,
    onOpenChange,
    exportType,
    setExportType,
    isExporting,
    exportError,
    completedAnalysisMethods,
    onExport,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    exportType: MethodKey | "all";
    setExportType: (type: MethodKey | "all") => void;
    isExporting: boolean;
    exportError: string | null;
    completedAnalysisMethods: MethodKey[];
    onExport: (type: MethodKey | "all") => void;
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>导出抽样数据</DialogTitle>
                    <DialogDescription>
                        下载本次已完成方法的入样记录，供你复核和分析。导出数据不会提交实验报告。
                    </DialogDescription>
                </DialogHeader>
                <Label>导出范围</Label>
                <Select
                    value={exportType}
                    onValueChange={(value) => setExportType(value as MethodKey | "all")}
                    disabled={isExporting}
                >
                    <SelectTrigger aria-label="选择导出范围">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">全部抽样数据</SelectItem>
                        {completedAnalysisMethods.map((method) => (
                            <SelectItem key={method} value={method}>
                                {METHOD_META[method].label}结果
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                {exportError && (
                    <p role="alert" className="text-label text-destructive">
                        {exportError}
                    </p>
                )}
                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={isExporting}>
                        取消
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => onExport(exportType)}
                        disabled={isExporting || completedAnalysisMethods.length === 0}
                        className="px-4"
                    >
                        {isExporting ? (
                            <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                正在导出…
                            </>
                        ) : (
                            <>
                                <Download className="h-4 w-4" />
                                导出 CSV
                            </>
                        )}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
