import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { StatusBadge } from "@/components/StatusBadge";
import { cn } from "@/lib/utils";
import {
    SAMPLING_METHODS,
    type SamplingMethod,
    type SamplingMethodRequirement,
    type SamplingPolicyV1,
} from "@/lib/sampling-policy";
import type { FieldworkPreset, FieldworkSimulationConfig } from "@/domain/fieldwork";
import type { FieldMappingState } from "../StudyContractEditor";
import {
    buildDefaultStratumRates,
    FIELDWORK_PRESET_META,
    parseBoundedInput,
    resolveStratumCategories,
    sanitizeFieldworkStrata,
    type TopicExcelInfo,
} from "../../topic/question-recommendation";

const METHOD_LABELS: Record<SamplingMethod, string> = {
    simple: "简单随机抽样",
    systematic: "系统抽样",
    pps: "PPS抽样",
    stratified: "分层抽样",
};

interface WizardStep4PolicyAndFieldworkProps {
    isPublishedTopic: boolean;
    excelInfo: TopicExcelInfo | null;
    fieldMapping: FieldMappingState;
    samplingPolicy: SamplingPolicyV1;
    setSamplingPolicy: (value: SamplingPolicyV1 | ((prev: SamplingPolicyV1) => SamplingPolicyV1)) => void;
    ppsEligibleFields: string[];
    samplingPolicyError: string | null;
    fieldworkConfig: FieldworkSimulationConfig;
    setFieldworkConfig?: (value: FieldworkSimulationConfig | ((prev: FieldworkSimulationConfig) => FieldworkSimulationConfig)) => void;
    onApplyFieldworkPreset: (preset: FieldworkPreset) => void;
}

export function WizardStep4PolicyAndFieldwork({
    isPublishedTopic,
    excelInfo,
    fieldMapping,
    samplingPolicy,
    setSamplingPolicy,
    ppsEligibleFields,
    samplingPolicyError,
    fieldworkConfig,
    setFieldworkConfig,
    onApplyFieldworkPreset,
}: WizardStep4PolicyAndFieldworkProps) {
    return (
        <div className="space-y-5">
            <div className="rounded-surface border border-outline-variant bg-surface-container-low px-4 py-3 text-label text-foreground">
                简单随机抽样固定为必做。学生还需完成至少一种已启用的方法，并完成所有标记为“必做”的方法。
                {isPublishedTopic ? "该实验模板已发布，抽样策略不可修改，仅可查看当前配置。" : null}
            </div>
            <div className="grid grid-cols-2 gap-4">
                {SAMPLING_METHODS.map((method) => {
                    const isSimple = method === "simple";
                    const ppsUnavailable = method === "pps" && ppsEligibleFields.length === 0;
                    const stratifiedUnavailable = method === "stratified" && fieldMapping.stratified.length === 0;
                    const methodUnavailable = ppsUnavailable || stratifiedUnavailable;
                    const requirement = samplingPolicy.methods[method];
                    return (
                        <div
                            key={method}
                            data-testid={`teacher-topic-sampling-card-${method}`}
                            data-policy-state={requirement}
                            className={cn(
                                "rounded-surface border p-4 transition-colors duration-100",
                                requirement === "required"
                                    ? "border-primary-border bg-primary-muted"
                                    : requirement === "optional"
                                        ? "border-outline-variant bg-surface-container-lowest"
                                        : "border-outline-variant bg-surface-container",
                            )}
                        >
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <h3 className={cn("text-label font-semibold", requirement === "disabled" ? "text-muted-foreground" : "text-foreground")}>{METHOD_LABELS[method]}</h3>
                                    <p className="mt-1 text-meta text-muted-foreground">
                                        {isSimple
                                            ? "所有实验的等概率比较基准。"
                                            : method === "systematic"
                                                ? "适合有稳定抽样框顺序且无明显周期结构的场景。"
                                                : method === "pps"
                                                    ? ppsUnavailable
                                                        ? "当前总体没有与研究目标不同、且对每个单位均为正数的规模变量。"
                                                        : `可用规模变量：${ppsEligibleFields.join("、")}`
                                                    : stratifiedUnavailable
                                                        ? "当前研究没有配置分层变量。"
                                                        : "适合存在明确分层变量并需要控制各层样本构成的场景。"}
                                    </p>
                                </div>
                                {isSimple ? (
                                    <StatusBadge intent="primary" dot className="shrink-0 bg-surface-container-lowest">固定必做</StatusBadge>
                                ) : (
                                    <Select
                                        value={requirement}
                                        disabled={isPublishedTopic}
                                        onValueChange={(value) => setSamplingPolicy((current) => ({
                                            ...current,
                                            methods: { ...current.methods, [method]: value as SamplingMethodRequirement },
                                        }))}
                                    >
                                        <SelectTrigger aria-label={`${METHOD_LABELS[method]}要求`} className="w-28 bg-surface-container-lowest"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="required" disabled={methodUnavailable}>必做</SelectItem>
                                            <SelectItem value="optional" disabled={methodUnavailable}>选做</SelectItem>
                                            <SelectItem value="disabled">不适用</SelectItem>
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
            {samplingPolicyError && <p className="rounded-surface border border-destructive-border bg-destructive-muted px-4 py-3 text-label text-destructive">{samplingPolicyError}</p>}

            {setFieldworkConfig && (() => {
                const activeStratumField = fieldworkConfig.stratumField && fieldMapping.stratified.includes(fieldworkConfig.stratumField)
                    ? fieldworkConfig.stratumField
                    : fieldMapping.stratified[0];
                const stratumCategories = fieldworkConfig.preset === "stratum_differential"
                    ? resolveStratumCategories(activeStratumField, excelInfo, fieldworkConfig.stratumNonResponseRates)
                    : [];
                const presetMeta = FIELDWORK_PRESET_META[fieldworkConfig.preset] ?? FIELDWORK_PRESET_META.balanced;
                return (
                    <div className="space-y-4 rounded-surface border border-outline-variant bg-surface-container-lowest p-5 shadow-surface" data-testid="teacher-topic-fieldwork-config">
                        <div>
                            <h3 className="text-subheading font-semibold text-foreground">虚拟问卷投放环境与参考经费参数</h3>
                            <p className="mt-1 text-meta text-muted-foreground">
                                控制学生执行首轮试投及正式轮发放时的无回答率、敷衍废卷比例及单份参考成本（仅作教学成本效益参考，不阻断操作）。
                            </p>
                        </div>
                        <div
                            data-testid="teacher-topic-fw-preset-summary"
                            className="rounded-control border border-info-border bg-info-muted px-3.5 py-2.5 text-meta text-info"
                        >
                            <span className="font-semibold text-info">多波次教学效果（{presetMeta.label}）：</span>
                            {presetMeta.waveSummary}
                        </div>
                        {fieldMapping.stratified.length === 0 && (
                            <p
                                data-testid="teacher-topic-fw-no-strata-hint"
                                className="rounded-control bg-muted px-3.5 py-2 text-meta text-muted-foreground"
                            >
                                当前研究未映射分层变量，「细分客群差异化拒访」预设不可选；如需模拟不同客群的拒访率差异，请返回第 3 步勾选分层变量。
                            </p>
                        )}
                        <div className="flex flex-wrap items-end justify-between gap-4">
                            <div className="min-w-0 flex-1 basis-56 space-y-1.5">
                                <Label className="text-meta text-foreground">市场响应预设场景</Label>
                                <Select
                                    value={fieldworkConfig.preset}
                                    disabled={isPublishedTopic}
                                    onValueChange={(val) => onApplyFieldworkPreset(val as FieldworkPreset)}
                                >
                                    <SelectTrigger aria-label="选择市场响应预设场景" data-testid="teacher-topic-fw-preset" className="w-full bg-card">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="balanced">常规均衡实地回收</SelectItem>
                                        <SelectItem value="stratum_differential" disabled={fieldMapping.stratified.length === 0}>
                                            细分客群差异化拒访
                                        </SelectItem>
                                        <SelectItem value="high_burden_sensitive">问卷题量负担高敏感</SelectItem>
                                        <SelectItem value="peak_congestion">高峰拥堵漏接场景</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge intent="neutral">
                                    基准无回答 {Math.round(fieldworkConfig.baseUnitNonResponseRate * 100)}%
                                </StatusBadge>
                                <StatusBadge intent="neutral">
                                    闪电卷 {Math.round(fieldworkConfig.baseSpeederRate * 100)}% · 直线卷 {Math.round(fieldworkConfig.baseStraightlinerRate * 100)}%
                                </StatusBadge>
                                <StatusBadge intent="neutral">
                                    触达 ¥{fieldworkConfig.contactCostPerUnit} / 完答 ¥{fieldworkConfig.incentiveCostPerComplete}
                                </StatusBadge>
                            </div>
                        </div>
                        <details
                            data-testid="teacher-topic-fw-advanced"
                            className="rounded-surface border border-outline-variant bg-surface-container-low p-3.5"
                        >
                            <summary
                                data-testid="teacher-topic-fw-advanced-toggle"
                                className="cursor-pointer text-label font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                            >
                                自定义底层无回答率、废卷率与参考成本明细（按需展开）
                            </summary>
                            <div className="mt-3 space-y-4">
                                <div className="grid grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fw-base-nrr" className="text-meta text-foreground">基准单元无回答率 (%)</Label>
                                        <Input
                                            id="fw-base-nrr"
                                            data-testid="teacher-topic-fw-nrr"
                                            type="number"
                                            min={0}
                                            max={75}
                                            step={1}
                                            disabled={isPublishedTopic}
                                            value={Math.round(fieldworkConfig.baseUnitNonResponseRate * 100)}
                                            onChange={(e) => setFieldworkConfig((prev) => sanitizeFieldworkStrata({
                                                ...prev,
                                                baseUnitNonResponseRate: parseBoundedInput(e.target, 0, 75, Math.round(prev.baseUnitNonResponseRate * 100), 0) / 100,
                                            }, fieldMapping.stratified))}
                                            className="bg-card tabular-nums"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fw-careless-rate" className="text-meta text-foreground">闪电卷基准比例 (%)</Label>
                                        <Input
                                            id="fw-careless-rate"
                                            data-testid="teacher-topic-fw-speeder"
                                            type="number"
                                            min={0}
                                            max={35}
                                            step={1}
                                            disabled={isPublishedTopic}
                                            value={Math.round(fieldworkConfig.baseSpeederRate * 100)}
                                            onChange={(e) => setFieldworkConfig((prev) => sanitizeFieldworkStrata({
                                                ...prev,
                                                baseSpeederRate: parseBoundedInput(e.target, 0, 35, Math.round(prev.baseSpeederRate * 100), 0) / 100,
                                            }, fieldMapping.stratified))}
                                            className="bg-card tabular-nums"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fw-straight-rate" className="text-meta text-foreground">直线作答卷基准比例 (%)</Label>
                                        <Input
                                            id="fw-straight-rate"
                                            data-testid="teacher-topic-fw-straightliner"
                                            type="number"
                                            min={0}
                                            max={35}
                                            step={1}
                                            disabled={isPublishedTopic}
                                            value={Math.round(fieldworkConfig.baseStraightlinerRate * 100)}
                                            onChange={(e) => setFieldworkConfig((prev) => sanitizeFieldworkStrata({
                                                ...prev,
                                                baseStraightlinerRate: parseBoundedInput(e.target, 0, 35, Math.round(prev.baseStraightlinerRate * 100), 0) / 100,
                                            }, fieldMapping.stratified))}
                                            className="bg-card tabular-nums"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fw-item-skip-rate" className="text-meta text-foreground">普通题项随机漏答率 (%)</Label>
                                        <Input
                                            id="fw-item-skip-rate"
                                            data-testid="teacher-topic-fw-skip-rate"
                                            type="number"
                                            min={0}
                                            max={25}
                                            step={1}
                                            disabled={isPublishedTopic}
                                            value={Math.round(fieldworkConfig.baseItemSkipRate * 100)}
                                            onChange={(e) => setFieldworkConfig((prev) => sanitizeFieldworkStrata({
                                                ...prev,
                                                baseItemSkipRate: parseBoundedInput(e.target, 0, 25, Math.round(prev.baseItemSkipRate * 100), 0) / 100,
                                            }, fieldMapping.stratified))}
                                            className="bg-card tabular-nums"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fw-contact-cost" className="text-meta text-foreground">单份触达发放成本 (元)</Label>
                                        <Input
                                            id="fw-contact-cost"
                                            data-testid="teacher-topic-fw-contact-cost"
                                            type="number"
                                            min={0}
                                            max={10000}
                                            step="any"
                                            disabled={isPublishedTopic}
                                            value={fieldworkConfig.contactCostPerUnit}
                                            onChange={(e) => setFieldworkConfig((prev) => sanitizeFieldworkStrata({
                                                ...prev,
                                                contactCostPerUnit: parseBoundedInput(e.target, 0, 10_000, prev.contactCostPerUnit, 2),
                                            }, fieldMapping.stratified))}
                                            className="bg-card tabular-nums"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="fw-incentive-cost" className="text-meta text-foreground">单份完答礼金成本 (元)</Label>
                                        <Input
                                            id="fw-incentive-cost"
                                            data-testid="teacher-topic-fw-incentive-cost"
                                            type="number"
                                            min={0}
                                            max={50000}
                                            step="any"
                                            disabled={isPublishedTopic}
                                            value={fieldworkConfig.incentiveCostPerComplete}
                                            onChange={(e) => setFieldworkConfig((prev) => sanitizeFieldworkStrata({
                                                ...prev,
                                                incentiveCostPerComplete: parseBoundedInput(e.target, 0, 50_000, prev.incentiveCostPerComplete, 2),
                                            }, fieldMapping.stratified))}
                                            className="bg-card tabular-nums"
                                        />
                                    </div>
                                </div>
                            </div>
                        </details>
                        {fieldworkConfig.preset === "stratum_differential" && fieldMapping.stratified.length > 0 && activeStratumField && (
                            <div
                                data-testid="teacher-topic-fw-strata-panel"
                                className="space-y-3 rounded-surface border border-border bg-muted p-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <div className="text-label font-medium text-foreground">细分客群差异化无回答率配置</div>
                                        <p className="mt-0.5 text-meta text-muted-foreground">
                                            分别设定各客群层的单元拒访/失联率（0%–85%），未单独指定的类别回退至基准单元无回答率。
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Select
                                            value={activeStratumField}
                                            disabled={isPublishedTopic}
                                            onValueChange={(nextField) => setFieldworkConfig((prev) => {
                                                const nextCats = resolveStratumCategories(nextField, excelInfo);
                                                return sanitizeFieldworkStrata({
                                                    ...prev,
                                                    stratumField: nextField,
                                                    stratumNonResponseRates: buildDefaultStratumRates(nextCats),
                                                }, fieldMapping.stratified);
                                            })}
                                        >
                                            <SelectTrigger aria-label="选择差异化应答分层字段" data-testid="teacher-topic-fw-stratum-field" className="w-44 bg-card">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {fieldMapping.stratified.map((field) => (
                                                    <SelectItem key={field} value={field}>{field}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        {!isPublishedTopic && stratumCategories.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                onClick={() => setFieldworkConfig((prev) => ({
                                                    ...prev,
                                                    stratumField: activeStratumField,
                                                    stratumNonResponseRates: buildDefaultStratumRates(stratumCategories),
                                                }))}
                                            >
                                                按梯度生成
                                            </Button>
                                        )}
                                    </div>
                                </div>
                                {stratumCategories.length > 0 ? (
                                    <div className="space-y-2.5 pt-1">
                                        {stratumCategories.map((cat) => {
                                            const rate = fieldworkConfig.stratumNonResponseRates?.[cat] ?? fieldworkConfig.baseUnitNonResponseRate;
                                            const pct = Math.round(rate * 100);
                                            const updateStratumPct = (nextPct: number) => {
                                                const clampedPct = Math.min(85, Math.max(0, Math.round(nextPct)));
                                                setFieldworkConfig((prev) => {
                                                    const baseRates = Object.fromEntries(
                                                        stratumCategories.map((c) => [c, prev.stratumNonResponseRates?.[c] ?? prev.baseUnitNonResponseRate]),
                                                    );
                                                    return {
                                                        ...prev,
                                                        stratumField: activeStratumField,
                                                        stratumNonResponseRates: {
                                                            ...baseRates,
                                                            [cat]: Number((clampedPct / 100).toFixed(2)),
                                                        },
                                                    };
                                                });
                                            };
                                            return (
                                                <div key={cat} className="grid grid-cols-[9rem_1fr_5.5rem] items-center gap-3 rounded-control border border-border bg-card px-3 py-2">
                                                    <span className="truncate text-label font-medium text-foreground" title={cat}>{cat}</span>
                                                    <Slider
                                                        aria-label={`${cat} 单元无回答率滑块`}
                                                        min={0}
                                                        max={85}
                                                        step={1}
                                                        disabled={isPublishedTopic}
                                                        value={[pct]}
                                                        onValueChange={(vals) => { if (vals[0] !== undefined) updateStratumPct(vals[0]); }}
                                                    />
                                                    <div className="flex items-center gap-1">
                                                        <Input
                                                            aria-label={`${cat} 单元无回答率百分比`}
                                                            data-testid={`teacher-topic-fw-stratum-rate-${cat}`}
                                                            type="number"
                                                            min={0}
                                                            max={85}
                                                            step={1}
                                                            disabled={isPublishedTopic}
                                                            value={pct}
                                                            onChange={(e) => updateStratumPct(parseBoundedInput(e.target, 0, 85, pct, 0))}
                                                            className="h-8 bg-card px-2 text-right tabular-nums"
                                                        />
                                                        <span className="text-meta text-muted-foreground">%</span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="text-meta text-muted-foreground">
                                        当前分层字段「{activeStratumField}」暂无预览类别值，将使用基准单元无回答率。
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                );
            })()}
        </div>
    );
}
