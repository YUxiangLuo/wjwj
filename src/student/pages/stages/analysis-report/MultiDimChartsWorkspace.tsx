import type { MutableRefObject, ReactNode } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EChartBox } from "@/components/charts/EChartBox";
import type { ECharts, EChartsCoreOption } from "@/components/charts/echarts-core";
import type { ChartRow, ChartSeries } from "../analysis-utils";
import type { ZoomChartType } from "./chart-options";
import { ChartRowsSrSummary, ChartTabPanel, FieldSelect } from "./ChartPanels";

export interface ChartConfigEntry {
    title: string;
    rows: ChartRow[];
    series: ChartSeries[];
    option: EChartsCoreOption;
    chartRef: MutableRefObject<ECharts | null>;
    unit?: string;
    notes?: string[];
    emptyMessage: string;
    downloadFileName: string;
}

export function MultiDimChartsWorkspace({
    chartTab,
    setChartTab,
    hasPpsCompleted,
    isPpsCensus,
    ppsStandardErrorDescription,
    numericFields,
    categoricalFields,
    selectedNumericField,
    setSelectedNumericField,
    selectedCategoricalField,
    setSelectedCategoricalField,
    selectedNumericUnit,
    distModeToggle,
    representRadarOption,
    chartConfig,
    onZoom,
    onDownload,
}: {
    chartTab: string;
    setChartTab: (tab: string) => void;
    hasPpsCompleted: boolean;
    isPpsCensus: boolean;
    ppsStandardErrorDescription: string;
    numericFields: string[];
    categoricalFields: string[];
    selectedNumericField: string;
    setSelectedNumericField: (field: string) => void;
    selectedCategoricalField: string;
    setSelectedCategoricalField: (field: string) => void;
    selectedNumericUnit?: string;
    distModeToggle: ReactNode;
    representRadarOption: EChartsCoreOption | null;
    chartConfig: Record<Exclude<ZoomChartType, null>, ChartConfigEntry>;
    onZoom: (type: Exclude<ZoomChartType, null>) => void;
    onDownload: (type: Exclude<ZoomChartType, null>) => void;
}) {
    const meanCfg = chartConfig.mean;
    const distCfg = chartConfig.dist;
    const errorCfg = chartConfig.error;

    return (
        <Card variant="elevated" className="min-w-0">
            <CardHeader>
                <CardTitle>
                    <h2 className="text-section-title font-semibold">从不同角度比较样本</h2>
                </CardTitle>
                <CardDescription>选择变量和图表。图表只包含本次完成的方法。</CardDescription>
            </CardHeader>
            <CardContent className="min-w-0">
                <Tabs value={chartTab} onValueChange={setChartTab}>
                    <TabsList
                        variant="segmented"
                        className="flex h-auto w-full gap-1"
                        data-testid="student-analysis-tabs"
                    >
                        <TabsTrigger value="mean" data-testid="student-analysis-tab-mean" className="flex-1 py-2">
                            均值对比
                        </TabsTrigger>
                        <TabsTrigger value="dist" data-testid="student-analysis-tab-dist" className="flex-1 py-2">
                            分布对比
                        </TabsTrigger>
                        <TabsTrigger value="error" data-testid="student-analysis-tab-error" className="flex-1 py-2">
                            设计标准误
                        </TabsTrigger>
                        <TabsTrigger value="represent" data-testid="student-analysis-tab-represent" className="flex-1 py-2">
                            总体对照偏差
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="mean" data-testid="student-analysis-mean-chart">
                        <ChartTabPanel
                            title="均值对比图"
                            description={`比较各抽样方法对同一数值变量的均值估计，并利用已知虚拟总体显示真值对照。${
                                hasPpsCompleted
                                    ? isPpsCensus
                                        ? "PPS 本次覆盖完整总体，估计等于总体真值。"
                                        : "PPS 使用 Hájek 比估计（按一阶包含概率的倒数加权并归一化），不是 Horvitz–Thompson 均值；Hájek 通常更稳定，但并非严格设计无偏，小样本偏差可能不可忽略。"
                                    : ""
                            }`}
                            rows={meanCfg.rows}
                            series={meanCfg.series}
                            option={meanCfg.option}
                            chartRef={meanCfg.chartRef}
                            unit={selectedNumericUnit}
                            emptyMessage="暂无可用于均值分析的数值字段"
                            onZoom={() => onZoom("mean")}
                            onDownload={() => onDownload("mean")}
                            fieldSelector={
                                <FieldSelect
                                    value={selectedNumericField}
                                    onChange={setSelectedNumericField}
                                    fields={numericFields}
                                    placeholder="选择数值变量"
                                />
                            }
                        />
                    </TabsContent>

                    <TabsContent value="dist" data-testid="student-analysis-distribution-chart">
                        <ChartTabPanel
                            title="分类分布对比图"
                            description="比较各抽样方法在分类变量上的分布占比，并利用已知虚拟总体显示真值对照。主图与单变量/交叉分析工作台采用统一的分类规范化口径（去除首尾空格并经 Unicode NFKC 规范化，数字 1 与文本“1”会合并，同时保留前导零“01”及布尔/数值区分）；主图将空值作为“（缺失值）”并计入全部行的分母，而单变量分析按变量字典从有效值分母排除声明的缺失编码，两处缺失占比口径可能因此不同。超过 20 类时，图中合并尾部类别，保留主分析目标类别；总体对照偏差始终按完整类别计算，合并后的柱形可能隐藏类别间差异。"
                            rows={distCfg.rows}
                            series={distCfg.series}
                            option={distCfg.option}
                            chartRef={distCfg.chartRef}
                            unit="%"
                            emptyMessage="暂无可用于分布分析的分类字段"
                            onZoom={() => onZoom("dist")}
                            onDownload={() => onDownload("dist")}
                            fieldSelector={
                                <FieldSelect
                                    value={selectedCategoricalField}
                                    onChange={setSelectedCategoricalField}
                                    fields={categoricalFields}
                                    placeholder="选择分类变量"
                                />
                            }
                            extraControls={distModeToggle}
                        />
                    </TabsContent>

                    <TabsContent value="error" data-testid="student-analysis-error-chart">
                        <ChartTabPanel
                            title="设计标准误精度对比图"
                            description={`利用完整虚拟总体比较已完成方法的设计标准误：简单随机和分层采用设计公式，系统抽样枚举随机起点。${
                                hasPpsCompleted ? ppsStandardErrorDescription : ""
                            }这些结果不是现实调查中仅凭当前样本直接得到的标准误。口径说明：均值规划的总体方差 σ² 按 N 计算；简单随机均值设计公式使用按 N−1 计算的总体方差 S² = Nσ²/(N−1)（N>1），分层公式使用各层的总体方差。这里使用已知总体信息，不以本次样本方差估计总体方差。设计标准误衡量估计量在重复抽样中的波动，与描述总体单位离散程度的总体方差不是同一指标。`}
                            rows={errorCfg.rows}
                            series={errorCfg.series}
                            option={errorCfg.option}
                            chartRef={errorCfg.chartRef}
                            height={Math.max(230, 80 + errorCfg.rows.length * 46)}
                            unit={selectedNumericUnit}
                            emptyMessage="暂无可用于误差分析的数值字段"
                            onZoom={() => onZoom("error")}
                            onDownload={() => onDownload("error")}
                            fieldSelector={
                                <FieldSelect
                                    value={selectedNumericField}
                                    onChange={setSelectedNumericField}
                                    fields={numericFields}
                                    placeholder="选择数值变量"
                                />
                            }
                        />
                    </TabsContent>

                    <TabsContent value="represent" data-testid="student-analysis-representativeness-chart">
                        {representRadarOption && (
                            <div
                                className="mt-5 rounded-surface border border-border bg-card p-4"
                                data-testid="student-analysis-represent-radar"
                            >
                                <div className="mb-2">
                                    <h3 className="text-subheading font-semibold text-foreground">
                                        多变量总体偏差轮廓雷达图
                                    </h3>
                                    <p className="mt-0.5 text-meta text-muted-foreground">
                                        各辐射轴按所属变量的独立最大尺度归一化显示，越靠近圆心表示该变量样本与总体越贴近；具体数值与单位以悬停提示及下方分表为准。
                                    </p>
                                </div>
                                <EChartBox
                                    option={representRadarOption}
                                    height={320}
                                    fallbackWidth={720}
                                    ariaLabel="多抽样方法多变量总体偏差轮廓雷达图"
                                />
                            </div>
                        )}
                        {(["representNumeric", "representCategorical"] as const).map((type) => {
                            const cfg = chartConfig[type];
                            return (
                                <section key={type} aria-label={cfg.title} className="mt-5">
                                    <h3 className="text-subheading font-semibold">{cfg.title}</h3>
                                    <ChartTabPanel
                                        title={cfg.title}
                                        description={cfg.notes!.join(" ")}
                                        rows={cfg.rows}
                                        series={cfg.series}
                                        option={cfg.option}
                                        chartRef={cfg.chartRef}
                                        unit={cfg.unit}
                                        emptyMessage={cfg.emptyMessage}
                                        onZoom={() => onZoom(type)}
                                        onDownload={() => onDownload(type)}
                                    />
                                </section>
                            );
                        })}
                    </TabsContent>
                </Tabs>
            </CardContent>
        </Card>
    );
}

export function ZoomChartDialog({
    zoomChart,
    onClose,
    activeZoom,
    distModeToggle,
    zoomChartRef,
    onDownload,
}: {
    zoomChart: ZoomChartType;
    onClose: () => void;
    activeZoom: ChartConfigEntry | null;
    distModeToggle: ReactNode;
    zoomChartRef: MutableRefObject<ECharts | null>;
    onDownload: (type: Exclude<ZoomChartType, null>) => void;
}) {
    return (
        <Dialog
            open={zoomChart !== null}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent
                className="w-[calc(100vw-3rem)] max-w-6xl max-h-[90vh] overflow-y-auto bg-card"
                data-testid="student-analysis-zoom-dialog"
            >
                <DialogHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                        <DialogTitle>{activeZoom?.title}（放大）</DialogTitle>
                        {zoomChart && (
                            <div className="flex items-center gap-2">
                                {zoomChart === "dist" && distModeToggle}
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={!activeZoom || activeZoom.rows.length === 0}
                                    onClick={() => onDownload(zoomChart)}
                                >
                                    <Download className="mr-1.5 h-4 w-4" />
                                    下载 SVG
                                </Button>
                            </div>
                        )}
                    </div>
                    <DialogDescription>
                        {activeZoom?.notes?.join(" ") ?? "放大查看当前图表，支持悬停查看完整指标明细，关闭后返回原来的位置。"}
                    </DialogDescription>
                </DialogHeader>
                {activeZoom && (
                    activeZoom.rows.length === 0 ? (
                        <div className="flex h-96 items-center justify-center rounded-surface border border-dashed border-border bg-muted text-label text-muted-foreground">
                            {activeZoom.emptyMessage}
                        </div>
                    ) : (
                        <div className="rounded-surface border border-border bg-card p-4">
                            <EChartBox
                                option={activeZoom.option}
                                height={440}
                                fallbackWidth={920}
                                ariaLabel={`${activeZoom.title}（放大视图）`}
                                chartRef={zoomChartRef}
                                srSummary={
                                    <ChartRowsSrSummary
                                        rows={activeZoom.rows}
                                        series={activeZoom.series}
                                        unit={activeZoom.unit}
                                    />
                                }
                            />
                        </div>
                    )
                )}
            </DialogContent>
        </Dialog>
    );
}
