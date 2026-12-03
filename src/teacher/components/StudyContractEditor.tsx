import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/StatusBadge";
import {
    buildDefaultResearchQuestion,
    parseStudyContract,
    resemblesGeneratedResearchQuestion,
    type AnalysisTarget,
    type StudyContract,
} from "@/lib/analysis-target";

export { buildDefaultResearchQuestion } from "@/lib/analysis-target";

export interface FieldMappingState {
    identifier?: string;
    stratified: string[];
    numeric: string[];
    others: string[];
    analysisTarget?: AnalysisTarget;
    studyContract?: StudyContract;
}

/**
  * 对照变量变化时同步研究问题：仅当教师没有手写（为空或仍是上一份默认值）时才重新生成，
  * 避免覆盖教师的自定义表述。
  */
export function resolveResearchQuestionForTargetChange(params: {
    topicName: string;
    previousTarget?: AnalysisTarget;
    previousQuestion?: string;
    nextTarget: AnalysisTarget;
}) {
    const previousQuestion = params.previousQuestion ?? "";
    const previousDefault = params.previousTarget
        ? buildDefaultResearchQuestion(params.topicName, params.previousTarget)
        : "";
    if (
        !previousQuestion.trim()
        || (previousDefault && previousQuestion.trim() === previousDefault)
        || (params.previousTarget && resemblesGeneratedResearchQuestion(previousQuestion, params.previousTarget))
    ) {
        return buildDefaultResearchQuestion(params.topicName, params.nextTarget);
    }
    return previousQuestion;
}

export function buildDefaultStudyContract(topicName: string, target: AnalysisTarget): StudyContract {
    return {
        version: 1,
        researchQuestion: buildDefaultResearchQuestion(topicName, target),
        targetPopulation: "上传总体数据中的全部单位",
        unitOfAnalysis: "总体数据中的一行记录",
        target,
    };
}

/** 研究合同完整性检查（与 lib/analysis-target.ts 的 validateStudyContract 长度约束一致）。 */
export function isStudyContractComplete(contract: StudyContract | null | undefined): boolean {
    if (!contract) return false;
    const target = contract.target;
    const targetOk = target?.kind === "mean"
        ? Boolean(target.field)
        : Boolean(target?.kind === "proportion" && target.field && target.value);
    const questionLength = contract.researchQuestion?.trim().length ?? 0;
    const populationLength = contract.targetPopulation?.trim().length ?? 0;
    const unitLength = contract.unitOfAnalysis?.trim().length ?? 0;
    const decisionLength = contract.businessDecision?.trim().length ?? 0;
    return Boolean(targetOk)
        && questionLength >= 5 && questionLength <= 300
        && populationLength >= 2 && populationLength <= 200
        && unitLength >= 1 && unitLength <= 100
        && decisionLength <= 400;
}

/** 汇总当前研究目标与字段映射尚未满足的必填项，供向导底栏与研究合同区即时提示。 */
export function getStudyContractMissingItems(mapping: FieldMappingState): string[] {
    const missing: string[] = [];
    if (!mapping.identifier?.trim()) {
        missing.push("选择 1 个标识符字段");
    }
    const contract = mapping.studyContract;
    const target = contract?.target ?? mapping.analysisTarget;
    if (!target?.kind) {
        missing.push("选择研究目标估计类型（均值或比例）");
        return missing;
    }
    if (!target.field) {
        missing.push("选择研究目标对照字段");
        return missing;
    }
    if (target.kind === "proportion" && !target.value) {
        missing.push("选择比例目标的成功类别");
    }
    if (parseStudyContract(mapping) !== null || mapping.studyContract !== undefined) {
        const questionLength = contract?.researchQuestion?.trim().length ?? 0;
        const populationLength = contract?.targetPopulation?.trim().length ?? 0;
        const unitLength = contract?.unitOfAnalysis?.trim().length ?? 0;
        const decisionLength = contract?.businessDecision?.trim().length ?? 0;
        if (questionLength < 5 || questionLength > 300) {
            missing.push(`研究问题需 5–300 字（当前 ${questionLength} 字）`);
        }
        if (populationLength < 2 || populationLength > 200) {
            missing.push(`目标总体需 2–200 字（当前 ${populationLength} 字）`);
        }
        if (unitLength < 1 || unitLength > 100) {
            missing.push("填写分析单位");
        }
        if (decisionLength > 400) {
            missing.push("商业管理决策不能超过 400 字");
        }
    }
    return missing;
}

export function normalizeProportionCategoryCandidates(values: readonly string[]): string[] {
    const seen = new Set<string>();
    for (const raw of values) {
        const normalized = String(raw ?? "").trim().normalize("NFKC");
        if (!normalized || seen.has(normalized)) continue;
        seen.add(normalized);
    }
    return [...seen];
}

/**
  * 研究合同编辑器：在对照变量之外补齐研究问题、目标总体和分析单位。
  * 同时维护 fieldMapping.studyContract 与旧版 analysisTarget（两者 target 保持一致），
  * 保证学生端与历史数据读取始终兼容。
  */
export function StudyContractEditor({
    value,
    onChange,
    topicName,
    categoricalFields,
    analysisCategoryValues,
    disabled,
}: {
    value: FieldMappingState;
    onChange: (value: FieldMappingState | ((previous: FieldMappingState) => FieldMappingState)) => void;
    topicName: string;
    categoricalFields: string[];
    analysisCategoryValues: string[];
    disabled: boolean;
}) {
    const contract = value.studyContract;
    const target = contract?.target ?? value.analysisTarget;
    const normalizedCategoryValues = normalizeProportionCategoryCandidates(analysisCategoryValues);
    const normalizedTargetValue = target?.kind === "proportion"
        ? target.value.trim().normalize("NFKC")
        : "";

    const writeContract = (next: StudyContract) => {
        onChange((previous) => ({
            ...previous,
            analysisTarget: next.target,
            studyContract: next,
        }));
    };

    const currentContract = (): StudyContract | null => {
        if (value.studyContract) return value.studyContract;
        return target ? buildDefaultStudyContract(topicName, target) : null;
    };

    const updateTarget = (next: AnalysisTarget | undefined) => {
        if (!next) {
            onChange((previous) => {
                const { analysisTarget: _legacy, studyContract: _contract, ...rest } = previous;
                return rest;
            });
            return;
        }
        const previous = currentContract();
        const researchQuestion = resolveResearchQuestionForTargetChange({
            topicName,
            previousTarget: previous?.target,
            previousQuestion: previous?.researchQuestion,
            nextTarget: next,
        });
        writeContract({
            version: 1,
            researchQuestion,
            ...(previous?.businessDecision ? { businessDecision: previous.businessDecision } : {}),
            targetPopulation: previous?.targetPopulation ?? "上传总体数据中的全部单位",
            unitOfAnalysis: previous?.unitOfAnalysis ?? "总体数据中的一行记录",
            target: next,
        });
    };

    const updateText = (key: "researchQuestion" | "businessDecision" | "targetPopulation" | "unitOfAnalysis", text: string) => {
        const previous = currentContract();
        if (!previous) return;
        if (key === "businessDecision" && text === "") {
            const { businessDecision: _omitted, ...rest } = previous;
            writeContract(rest);
            return;
        }
        writeContract({ ...previous, [key]: text });
    };

    return (
        <div
            className="space-y-3.5 rounded-surface border border-primary-border bg-surface-container-lowest p-4 shadow-surface"
            data-testid="teacher-study-contract-editor"
        >
            <div className="border-b border-outline-variant pb-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="text-subheading font-semibold text-foreground">研究目标（必填）</Label>
                    <StatusBadge intent="primary" dot>必填</StatusBadge>
                </div>
                <p className="mt-1 text-meta text-muted-foreground">
                    先选估计类型和字段，再核对研究问题、目标总体、分析单位与商业管理决策。课堂受访者试填仅用于自检，虚拟发放则依据题目变量绑定采集观测值。
                </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1.5">
                    <Label className="text-meta text-muted-foreground">估计类型</Label>
                    <Select
                        value={target?.kind ?? ""}
                        disabled={disabled}
                        onValueChange={(kind) => {
                            if (kind === "mean") {
                                const field = value.numeric.includes(target?.field ?? "")
                                    ? target!.field
                                    : (value.numeric[0] ?? "");
                                updateTarget(field ? { kind: "mean", field } : undefined);
                                return;
                            }
                            const field = categoricalFields.includes(target?.field ?? "")
                                ? target!.field
                                : (categoricalFields[0] ?? "");
                            updateTarget(field ? { kind: "proportion", field, value: "" } : undefined);
                        }}
                    >
                        <SelectTrigger aria-label="选择对照估计类型" data-testid="teacher-topic-analysis-kind" className="w-full bg-card border-input">
                            <SelectValue placeholder="选择均值或比例" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="mean" disabled={value.numeric.length === 0}>均值</SelectItem>
                            <SelectItem value="proportion" disabled={categoricalFields.length === 0}>比例</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div className="min-w-0 space-y-1.5">
                    <Label className="text-meta text-muted-foreground">字段</Label>
                    <Select
                        value={target?.field ?? ""}
                        disabled={disabled || !target?.kind}
                        onValueChange={(field) => {
                            if (target?.kind === "proportion") {
                                updateTarget({ kind: "proportion", field, value: "" });
                            } else {
                                updateTarget({ kind: "mean", field });
                            }
                        }}
                    >
                        <SelectTrigger aria-label="选择对照字段" data-testid="teacher-topic-analysis-field" className="w-full bg-card border-input">
                            <SelectValue placeholder="选择对照字段" />
                        </SelectTrigger>
                        <SelectContent>
                            {(target?.kind === "proportion" ? categoricalFields : value.numeric).map((field) => (
                                <SelectItem key={field} value={field}>{field}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            </div>
            {target?.kind === "proportion" && (
                <div className="space-y-1.5">
                    <Label className="text-meta text-muted-foreground">成功类别</Label>
                    <Select
                        value={normalizedTargetValue}
                        disabled={disabled || normalizedCategoryValues.length === 0}
                        onValueChange={(category) => {
                            if (target.kind === "proportion") {
                                updateTarget({ ...target, value: category });
                            }
                        }}
                    >
                        <SelectTrigger aria-label="选择比例对照类别" data-testid="teacher-topic-analysis-value" className="w-full bg-card border-input">
                            <SelectValue placeholder="选择要估计的类别" />
                        </SelectTrigger>
                        <SelectContent>
                            {normalizedCategoryValues.map((category) => (
                                <SelectItem key={category} value={category}>{category}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            )}
            {!target && <p className="text-meta text-muted-foreground">均值需先在上方选择数值变量；比例需先选择分层变量或其他分类变量。</p>}
            {target && <p className="text-meta text-muted-foreground">如启用 PPS，规模变量不能与此目标字段相同。</p>}
            <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <Label className="text-meta text-muted-foreground">研究问题（5–300 字）</Label>
                    <span className="text-meta tabular-nums text-muted-foreground">
                        {(contract?.researchQuestion ?? (target ? buildDefaultResearchQuestion(topicName, target) : "")).trim().length}/300
                    </span>
                </div>
                <Textarea
                    value={contract?.researchQuestion ?? (target ? buildDefaultResearchQuestion(topicName, target) : "")}
                    disabled={disabled || !target}
                    rows={2}
                    maxLength={300}
                    placeholder="本实验模板要回答的研究问题（5-300 字）"
                    aria-label="研究问题"
                    data-testid="teacher-contract-question"
                    onChange={(e) => updateText("researchQuestion", e.target.value)}
                    className="bg-card border-input text-foreground"
                />
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <Label className="text-meta text-muted-foreground">目标总体（2–200 字）</Label>
                    <Input
                        value={contract?.targetPopulation ?? "上传总体数据中的全部单位"}
                        disabled={disabled || !target}
                        maxLength={200}
                        placeholder="例如：某高校全体本科生"
                        aria-label="目标总体"
                        data-testid="teacher-contract-population"
                        onChange={(e) => updateText("targetPopulation", e.target.value)}
                        className="bg-card border-input text-foreground"
                    />
                </div>
                <div className="space-y-1.5">
                    <Label className="text-meta text-muted-foreground">分析单位（1–100 字）</Label>
                    <Input
                        value={contract?.unitOfAnalysis ?? "总体数据中的一行记录"}
                        disabled={disabled || !target}
                        maxLength={100}
                        placeholder="例如：一名消费者 / 一家门店"
                        aria-label="分析单位"
                        data-testid="teacher-contract-unit"
                        onChange={(e) => updateText("unitOfAnalysis", e.target.value)}
                        className="bg-card border-input text-foreground"
                    />
                </div>
            </div>

            <div className="space-y-1.5">
                <Label className="text-meta text-muted-foreground">支撑的商业管理决策（选填，展示在学生立项任务书）</Label>
                <Input
                    value={contract?.businessDecision ?? ""}
                    disabled={disabled || !target}
                    maxLength={400}
                    placeholder="例如：确定夏季新品全国终端指导定价与黑金会员优惠券补贴策略"
                    aria-label="支撑的商业管理决策"
                    data-testid="teacher-contract-business-decision"
                    onChange={(e) => updateText("businessDecision", e.target.value)}
                    className="bg-card border-input text-foreground"
                />
            </div>
        </div>
    );
}
