import { CsvFileReviewDialog } from "@/components/CsvFileReviewDialog";
import { RequestError } from "@/components/RequestError";
import { parseNumericText } from "@/lib/numeric-text";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckCircle2, Download, FileText, HelpCircle, Loader2, Play, School, Upload, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { RichTextEditor } from "@/components/RichTextEditor";
import type { TopicDetail, Question } from "../api-client";
import { teacherApi } from "../api-client";
import type { VariableDictionary } from "@/domain/variables/types";
import { categoricalFieldsFromMapping, parseStudyContract } from "@/lib/analysis-target";
import { getStudyContractMissingItems, isStudyContractComplete, type FieldMappingState } from "./StudyContractEditor";
import {
    filterPpsEligibleFields,
    validateSamplingPolicy,
    type SamplingPolicyV1,
} from "@/lib/sampling-policy";
import {
    DEFAULT_FIELDWORK_CONFIG,
    type FieldworkPreset,
    type FieldworkSimulationConfig,
} from "@/domain/fieldwork";
import {
    buildRecommendedFieldMapping,
    isLikelyHighCardinalityColumn,
    isLikelyIdentifierColumn,
} from "../topic/mapping-recommendation";
import {
    buildDefaultStratumRates,
    buildRecommendedQuestionsFromMapping,
    FIELDWORK_PRESET_META,
    resolveStratumCategories,
    sanitizeFieldworkStrata,
    type GenerateRecommendQuestionsResult,
    type TopicExcelInfo,
} from "../topic/question-recommendation";
import { WizardStep3MappingAndDict } from "./topic-wizard/WizardStep3MappingAndDict";
import { WizardStep4PolicyAndFieldwork } from "./topic-wizard/WizardStep4PolicyAndFieldwork";
import {
    WizardStep5AttachmentsPanel,
    WizardStep6QuestionsPanel,
    WizardStep7WeightsPanel,
} from "./topic-wizard/WizardStep5To7Panels";

export { buildRecommendedQuestionsFromMapping, type GenerateRecommendQuestionsResult };

interface TopicWizardDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    editingTopicId: number | null;
    /** create 期间标题保持“创建”，不会因第 1 步已建草稿而变成“编辑”。 */
    mode?: "create" | "edit";
    /** 已发布课题：总体数据、字段映射和评分权重只读 */
    saveError?: string | null;
    isPublishedTopic?: boolean;
    currentStep: number;
    setCurrentStep: (value: number | ((prev: number) => number)) => void;
    newTopicName: string;
    setNewTopicName: (value: string) => void;
    newTopicDesc: string;
    setNewTopicDesc: (value: string) => void;
    loadingDetail: boolean;
    detailError?: string | null;
    onRetryDetail?: () => void;
    excelInfo: TopicExcelInfo | null;
    uploadingExcel: boolean;
    onExcelUpload: (file: File) => void;
    columns: string[];
    fieldMapping: FieldMappingState;
    /** Compared with the last successfully loaded server mapping, not the step's draft baseline. */
    fieldMappingNeedsSave: boolean;
    setFieldMapping: (value: FieldMappingState | ((prev: FieldMappingState) => FieldMappingState)) => void;
    attachments: TopicDetail["attachments"];
    uploadingAttachment: boolean;
    onAttachmentUpload: (file: File) => void;
    onRefreshTopicDetail: (id: number) => Promise<void>;
    recommendQuestions: Question[];
    setRecommendQuestions: (value: Question[] | ((prev: Question[]) => Question[])) => void;
    weightConfig: { questionnaire: number; process: number; report: number };
    setWeightConfig: (value: { questionnaire: number; process: number; report: number } | ((prev: { questionnaire: number; process: number; report: number }) => { questionnaire: number; process: number; report: number })) => void;
    samplingPolicy: SamplingPolicyV1;
    setSamplingPolicy: (value: SamplingPolicyV1 | ((prev: SamplingPolicyV1) => SamplingPolicyV1)) => void;
    fieldworkConfig?: FieldworkSimulationConfig;
    setFieldworkConfig?: (value: FieldworkSimulationConfig | ((prev: FieldworkSimulationConfig) => FieldworkSimulationConfig)) => void;
    variableDictionary?: VariableDictionary | null;
    populationVersion?: number;
    onSubmitTopic: () => void;
    onSaveFieldMapping: (advance?: boolean) => Promise<boolean>;
    onSaveSamplingPolicy: () => void;
    onSaveRecommendQuestions: () => void;
    onSaveWeights: () => void;
}

export function TopicWizardDialog(props: TopicWizardDialogProps) {
    const {
        open,
        onOpenChange,
        editingTopicId,
        mode,
        isPublishedTopic = false,
        currentStep,
        setCurrentStep,
        newTopicName,
        setNewTopicName,
        newTopicDesc,
        setNewTopicDesc,
        loadingDetail,
        detailError,
        onRetryDetail,
        excelInfo,
        uploadingExcel,
        onExcelUpload,
        columns,
        fieldMapping,
        fieldMappingNeedsSave,
        setFieldMapping,
        attachments,
        saveError,
        uploadingAttachment,
        onAttachmentUpload,
        onRefreshTopicDetail,
        recommendQuestions,
        setRecommendQuestions,
        weightConfig,
        setWeightConfig,
        samplingPolicy,
        setSamplingPolicy,
        fieldworkConfig = DEFAULT_FIELDWORK_CONFIG,
        setFieldworkConfig,
        variableDictionary: propVariableDictionary,
        populationVersion = 0,
        onSubmitTopic,
        onSaveFieldMapping,
        onSaveSamplingPolicy,
        onSaveRecommendQuestions,
        onSaveWeights,
    } = props;

    const [csvReviewFile, setCsvReviewFile] = useState<File | null>(null);
    const [discardPrompt, setDiscardPrompt] = useState<{ description: string; onConfirm: () => void } | null>(null);
    const [pending, setPending] = useState(false);
    const pendingRef = useRef(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const stepRef = useRef<HTMLSpanElement>(null);
    const errorRef = useRef<HTMLDivElement>(null);
    const dictionaryDetailsRef = useRef<HTMLDetailsElement>(null);
    const [dictionaryState, setDictionaryState] = useState({ dirty: false, busy: false });
    const [dictionaryConfirmedOverride, setDictionaryConfirmedOverride] = useState<boolean | null>(null);
    const [dictionaryLoadVersion, setDictionaryLoadVersion] = useState(0);
    const dictionaryConfirmed = dictionaryConfirmedOverride ?? Boolean(propVariableDictionary);
    useEffect(() => { setDictionaryConfirmedOverride(null); }, [open, editingTopicId, dictionaryLoadVersion]);
    const [step6FetchedDictionary, setStep6FetchedDictionary] = useState<VariableDictionary | null | undefined>(undefined);
    const [generateNotice, setGenerateNotice] = useState<string | null>(null);
    const prevDictionaryBusyRef = useRef(false);
    const dictionaryNeedsRefreshRef = useRef(false);
    const [mappingSavedNotice, setMappingSavedNotice] = useState(false);
    const mappingNeedsSave = !isPublishedTopic && fieldMappingNeedsSave;
    const [fieldSearch, setFieldSearch] = useState("");
    const [selectedFieldsOnly, setSelectedFieldsOnly] = useState(false);
    const matchingFields = columns.filter(field => field.toLocaleLowerCase().includes(fieldSearch.trim().toLocaleLowerCase()));
    const fieldsFor = (role: "stratified" | "numeric" | "others") => matchingFields.filter(field => !selectedFieldsOnly || fieldMapping[role].includes(field));
    useEffect(() => { setFieldSearch(""); setSelectedFieldsOnly(false); }, [open, editingTopicId]);
    const editMode = (mode ?? (editingTopicId ? "edit" : "create")) === "edit";
    const busy = pending || uploadingExcel || uploadingAttachment || Boolean(csvReviewFile) || dictionaryState.busy;
    const stepValue = JSON.stringify(currentStep === 1 ? [newTopicName, newTopicDesc]
        : currentStep === 3 ? fieldMapping : currentStep === 4 ? [samplingPolicy, fieldworkConfig]
        : currentStep === 6 ? recommendQuestions : currentStep === 7 ? weightConfig : null);
    const baseline = useRef<{ step: number; value: string } | null>(null);
    const formDirty = Boolean(open && !loadingDetail && baseline.current?.step === currentStep && baseline.current.value !== stepValue);
    useLayoutEffect(() => {
        if (!open || loadingDetail) baseline.current = null;
        else if (baseline.current?.step !== currentStep) baseline.current = { step: currentStep, value: stepValue };
    });
    useEffect(() => {
        if (!open || (!formDirty && !dictionaryState.dirty && !busy)) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [open, formDirty, dictionaryState.dirty, busy]);
    function canLeaveDictionary() {
        if (!dictionaryState.dirty) return true;
        if (dictionaryDetailsRef.current) dictionaryDetailsRef.current.open = true;
        setActionError("变量字典有未保存的修改，请先点击“明确确认并保存”。");
        return false;
    }
    async function performSaveMappingForDictionary() {
        if (await onSaveFieldMapping(false)) {
            baseline.current = null;
            setDictionaryLoadVersion(version => version + 1);
            setMappingSavedNotice(true);
        }
    }
    function requestSaveMappingForDictionary() {
        if (busy || pendingRef.current || loadingDetail) return;
        if (dictionaryState.dirty) {
            setDiscardPrompt({
                description: "保存字段配置会重新载入变量字典，未保存的字典修改将被丢弃。继续吗？",
                onConfirm: () => void runAction(performSaveMappingForDictionary),
            });
            return;
        }
        void runAction(performSaveMappingForDictionary);
    }
    useEffect(() => {
        if (mappingSavedNotice && !loadingDetail && dictionaryDetailsRef.current) {
            dictionaryDetailsRef.current.open = true;
            dictionaryDetailsRef.current.scrollIntoView?.({ block: "nearest", behavior: "instant" });
        }
    }, [mappingSavedNotice, loadingDetail]);
    useEffect(() => { setMappingSavedNotice(false); }, [open, editingTopicId, currentStep]);
    useEffect(() => { if (mappingNeedsSave) setMappingSavedNotice(false); }, [mappingNeedsSave]);
    useEffect(() => {
        if (currentStep === 3 && prevDictionaryBusyRef.current && !dictionaryState.busy && !dictionaryState.dirty) {
            dictionaryNeedsRefreshRef.current = true;
        }
        prevDictionaryBusyRef.current = dictionaryState.busy;
    }, [currentStep, dictionaryState.busy, dictionaryState.dirty]);
    useEffect(() => {
        setStep6FetchedDictionary(undefined);
        setGenerateNotice(null);
        dictionaryNeedsRefreshRef.current = false;
        if (populationVersion > 0) {
            setDictionaryLoadVersion((version) => version + 1);
        }
    }, [open, editingTopicId, populationVersion]);
    useEffect(() => {
        setGenerateNotice(null);
    }, [currentStep]);
    useEffect(() => {
        if (!open || currentStep !== 6 || !editingTopicId) return;
        const shouldFetch = propVariableDictionary === undefined || dictionaryNeedsRefreshRef.current;
        if (!shouldFetch) return;
        let cancelled = false;
        teacherApi.getVariableDictionary(editingTopicId)
            .then((res) => {
                if (cancelled) return;
                dictionaryNeedsRefreshRef.current = false;
                if (res.success && res.data) {
                    setStep6FetchedDictionary(res.data.dictionary ?? null);
                }
            })
            .catch(() => undefined);
        return () => { cancelled = true; };
    }, [open, currentStep, editingTopicId, propVariableDictionary, populationVersion]);
    const confirmedDictionary = step6FetchedDictionary !== undefined
        ? step6FetchedDictionary
        : (propVariableDictionary ?? null);
    function applyStepChange(step: number) {
        if (formDirty && baseline.current) {
            const saved = JSON.parse(baseline.current.value);
            if (currentStep === 1) { setNewTopicName(saved[0]); setNewTopicDesc(saved[1]); }
            if (currentStep === 3) setFieldMapping(saved);
            if (currentStep === 4) {
                setSamplingPolicy(saved[0]);
                setFieldworkConfig?.(saved[1]);
            }
            if (currentStep === 6) setRecommendQuestions(saved);
            if (currentStep === 7) setWeightConfig(saved);
        }
        setCurrentStep(step);
    }
    function goToStep(step: number) {
        if (busy || pendingRef.current || loadingDetail || detailError || step === currentStep) return;
        if (formDirty || dictionaryState.dirty) {
            setDiscardPrompt({
                description: "切换步骤会丢弃本步未保存的修改。继续吗？",
                onConfirm: () => applyStepChange(step),
            });
            return;
        }
        applyStepChange(step);
    }
    const displayedError = actionError ?? saveError;
    useLayoutEffect(() => {
        if (open && displayedError && !busy) errorRef.current?.focus({ preventScroll: true });
    }, [open, displayedError, busy]);
    useLayoutEffect(() => {
        if (!open) { setCsvReviewFile(null); return; }
        if (contentRef.current) contentRef.current.scrollTop = 0;
        stepRef.current?.focus({ preventScroll: true });
        setActionError(null);
    }, [currentStep, open]);
    async function runAction(action: () => void | Promise<unknown>) {
        if (pendingRef.current || busy || loadingDetail) return;
        pendingRef.current = true;
        setPending(true);
        setActionError(null);
        try { await action(); }
        catch { setActionError("操作未完成，请重试；本页输入已保留。"); }
        finally { pendingRef.current = false; setPending(false); }
    }

    function applyRecommendedMapping() {
        setFieldMapping(buildRecommendedFieldMapping({
            columns,
            preview: excelInfo?.preview ?? [],
            topicName: newTopicName,
        }));
    }

    function applyFieldworkPreset(nextPreset: FieldworkPreset) {
        if (!setFieldworkConfig) return;
        if (nextPreset === "stratum_differential" && fieldMapping.stratified.length === 0) return;
        const meta = FIELDWORK_PRESET_META[nextPreset];
        setFieldworkConfig((prev) => {
            if (nextPreset === "stratum_differential") {
                const chosenField = prev.stratumField && fieldMapping.stratified.includes(prev.stratumField)
                    ? prev.stratumField
                    : fieldMapping.stratified[0]!;
                const categories = resolveStratumCategories(chosenField, excelInfo, prev.stratumNonResponseRates);
                const rates = buildDefaultStratumRates(categories);
                return sanitizeFieldworkStrata({
                    ...prev,
                    preset: nextPreset,
                    baseUnitNonResponseRate: meta.baseUnitNonResponseRate,
                    baseSpeederRate: meta.baseSpeederRate,
                    baseStraightlinerRate: meta.baseStraightlinerRate,
                    baseItemSkipRate: meta.baseItemSkipRate,
                    stratumField: chosenField,
                    ...(Object.keys(rates).length > 0 ? { stratumNonResponseRates: rates } : {}),
                }, fieldMapping.stratified);
            }
            const { stratumField: _sf, stratumNonResponseRates: _sr, ...rest } = prev;
            return sanitizeFieldworkStrata({
                ...rest,
                preset: nextPreset,
                baseUnitNonResponseRate: meta.baseUnitNonResponseRate,
                baseSpeederRate: meta.baseSpeederRate,
                baseStraightlinerRate: meta.baseStraightlinerRate,
                baseItemSkipRate: meta.baseItemSkipRate,
            }, fieldMapping.stratified);
        });
    }

    function handleGenerateRecommendQuestions() {
        const result = buildRecommendedQuestionsFromMapping({
            fieldMapping,
            excelInfo,
            variableDictionary: confirmedDictionary,
            existingQuestions: recommendQuestions,
        });
        if (result.generated.length > 0) {
            setRecommendQuestions((prev) => [...prev, ...result.generated]);
        }
        if (result.notices.length > 0) {
            setGenerateNotice(result.notices.join(" "));
        } else if (result.generated.length === 0) {
            setGenerateNotice("所有已映射字段均已有对应推荐题，无需重复生成。");
        } else {
            setGenerateNotice(null);
        }
    }

    const analysisTarget = fieldMapping.analysisTarget;
    const mappingRules = [
        { ok: Boolean(fieldMapping.identifier), text: "已选择 1 个标识符" },
        { ok: parseStudyContract(fieldMapping) !== null
            ? isStudyContractComplete(fieldMapping.studyContract)
            : Boolean(analysisTarget?.kind && analysisTarget.field && (analysisTarget.kind === "mean" || analysisTarget.value)), text: "已完成研究合同" },
    ];
    const categoricalFields = categoricalFieldsFromMapping(fieldMapping);
    const analysisCategoryValues = (() => {
        if (analysisTarget?.kind !== "proportion" || !analysisTarget.field) return [];
        const fromFull = excelInfo?.columnValues?.[analysisTarget.field];
        if (fromFull && fromFull.length > 0) return fromFull;
        const values = new Set<string>();
        for (const row of excelInfo?.preview ?? []) {
            const value = String(row?.[analysisTarget.field] ?? "").trim();
            if (value) values.add(value);
        }
        return [...values];
    })();
    const isLikelyHighCardinality = (column: string) => (
        isLikelyHighCardinalityColumn(excelInfo?.preview ?? [], column)
    );
    const riskyStratifiedFields = fieldMapping.stratified.filter(
        (column) => isLikelyIdentifierColumn(column) || isLikelyHighCardinality(column)
    );
    const canProceedMapping = mappingRules.every((item) => item.ok);
    const targetField = fieldMapping.studyContract?.target.field ?? fieldMapping.analysisTarget?.field;
    const ppsEligibleFields = filterPpsEligibleFields(samplingPolicy, fieldMapping.numeric.filter((field) => {
        if (field === targetField) return false;
        if (excelInfo?.ppsEligibleFields) return excelInfo.ppsEligibleFields.includes(field);
        const values = excelInfo?.columnValues?.[field]
            ?? (excelInfo?.preview ?? []).map((row) => String(row?.[field] ?? "")).filter(Boolean);
        return values.length > 0 && values.every((value) => (parseNumericText(value) ?? 0) > 0);
    }));
    const samplingPolicyError = validateSamplingPolicy(samplingPolicy)
        ?? (ppsEligibleFields.length === 0 && samplingPolicy.methods.pps !== "disabled"
            ? "当前总体没有合格的 PPS 规模变量，请将 PPS 设为不适用"
            : fieldMapping.stratified.length === 0 && samplingPolicy.methods.stratified !== "disabled"
                ? "当前研究没有分层变量，请将分层抽样设为不适用"
                : null);

    return (
        <Dialog open={open} onOpenChange={(value) => {
            if (busy) return;
            if (!value && (formDirty || dictionaryState.dirty)) {
                setDiscardPrompt({
                    description: editingTopicId
                        ? "关闭会丢弃未保存的修改。已保存的内容不受影响。确定关闭吗？"
                        : "尚未创建模板。名称和说明会暂存于本机，确定关闭吗？",
                    onConfirm: () => onOpenChange(false),
                });
                return;
            }
            onOpenChange(value);
        }}>
            <DialogContent
                className="w-[calc(100vw-2rem)] max-w-5xl h-[86vh] flex flex-col overflow-hidden bg-card border-border text-foreground"
                showCloseButton={!busy}
                onOpenAutoFocus={(event) => { event.preventDefault(); stepRef.current?.focus({ preventScroll: true }); }}
                onInteractOutside={(e) => e.preventDefault()}
            >
                <DialogHeader>
                    <DialogTitle className="text-section-title font-semibold text-foreground">{editMode ? "编辑实验模板" : "创建实验模板"}</DialogTitle>
                    <DialogDescription className="sr-only">
                        通过七个步骤配置实验模板的基础信息、总体数据、研究目标、抽样策略与虚拟投放参数、教学资料、推荐题目和评分规则。
                    </DialogDescription>
                </DialogHeader>
                <div
                    role="region"
                    tabIndex={0}
                    aria-label="实验模板配置步骤导航"
                    data-testid="teacher-topic-step-navigation"
                    className="custom-scrollbar flex shrink-0 items-center justify-between gap-0.5 overflow-x-auto rounded-surface border border-outline-variant bg-surface-container px-2.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    {["基本信息", "总体数据", "研究目标与字段", "抽样策略", "教学资料", "推荐题目", "评分规则"].map((step, idx) => {
                        const isCompleted = !editMode && idx + 1 < currentStep;
                        const isCurrent = idx + 1 === currentStep;
                        const needsPopulation = (idx === 2 || idx === 3) && !excelInfo;
                        const indicator = <>
                            <span
                                ref={isCurrent ? stepRef : undefined}
                                tabIndex={isCurrent ? -1 : undefined}
                                aria-current={isCurrent ? "step" : undefined}
                                data-testid={`teacher-topic-step-${idx + 1}`}
                                className={cn(
                                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-circle text-meta font-semibold tabular-nums outline-none",
                                    isCurrent
                                        ? "bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring"
                                        : isCompleted
                                            ? "border border-success-border bg-success-muted text-success"
                                            : "border border-outline-variant bg-surface-container-lowest text-muted-foreground",
                                )}
                            >
                                {isCompleted ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                            </span>
                            <span
                                className={cn(
                                    "ml-1.5 whitespace-nowrap text-meta",
                                    isCurrent
                                        ? "font-semibold text-primary-container-foreground"
                                        : isCompleted
                                            ? "font-medium text-success"
                                            : "text-muted-foreground",
                                )}
                            >
                                {step}
                            </span>
                        </>;
                        return (
                            <div key={step} className="flex shrink-0 items-center">
                                {editMode ? <button
                                    type="button"
                                    data-testid={`teacher-topic-jump-${idx + 1}`}
                                    aria-label={`编辑${step}`}
                                    title={needsPopulation ? "请先上传总体数据" : undefined}
                                    disabled={busy || loadingDetail || Boolean(detailError) || needsPopulation}
                                    onClick={() => goToStep(idx + 1)}
                                    className={cn(
                                        "flex min-h-9 items-center rounded-pill px-2 py-1 transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed",
                                        isCurrent
                                            ? "bg-primary-container text-primary-container-foreground"
                                            : "hover:bg-surface-container-high",
                                    )}
                                >{indicator}</button> : <div className={cn("flex min-h-9 items-center rounded-pill px-2 py-1", isCurrent && "bg-primary-container text-primary-container-foreground")}>{indicator}</div>}
                                {idx < 6 && (
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            "mx-1 shrink-0 rounded-pill",
                                            isCompleted ? "h-0.5 w-2.5 bg-success" : "h-px w-2 bg-outline-variant",
                                        )}
                                    />
                                )}
                            </div>
                        );
                    })}
                </div>

                <div ref={contentRef} data-testid="teacher-topic-scroll-content" className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto">
                    <div className="min-w-0 flex-1" inert={busy} aria-busy={busy}>
                        {detailError && onRetryDetail && <RequestError message={detailError} onRetry={onRetryDetail} />}
                        {loadingDetail && !detailError && currentStep > 1 && (
                            <div role="status" aria-live="polite" className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                                <Loader2 aria-hidden="true" className="mb-3 h-6 w-6 animate-spin" />
                                <span className="text-label">加载中...</span>
                            </div>
                        )}
                        {currentStep === 1 && (
                            <div className="space-y-4">
                                <details className="rounded-surface border border-border bg-muted px-4 py-3 text-foreground">
                                    <summary className="cursor-pointer text-label font-medium text-foreground">实验模板如何生成学生实验</summary>
                                    <div className="mt-3 grid grid-cols-4 gap-3 text-meta">
                                        <div className="rounded-control border border-border bg-card p-3 text-foreground"><FileText className="mb-2 h-4 w-4 text-muted-foreground" /><strong className="block font-medium">1. 配置模板</strong><span className="mt-1 block text-muted-foreground">总体数据、研究合同、抽样与虚拟投放、资料及评分规则</span></div>
                                        <div className="rounded-control border border-border bg-card p-3 text-foreground"><Play className="mb-2 h-4 w-4 text-muted-foreground" /><strong className="block font-medium">2. 发布模板</strong><span className="mt-1 block text-muted-foreground">发布状态下锁定总体、研究目标与字段、变量字典、抽样策略、虚拟投放配置及评分规则</span></div>
                                        <div className="rounded-control border border-border bg-card p-3 text-foreground"><School className="mb-2 h-4 w-4 text-muted-foreground" /><strong className="block font-medium">3. 分配任务</strong><span className="mt-1 block text-muted-foreground">选择班级与截止时间；存在已分配任务时，另锁定名称、描述、推荐题和教学资料</span></div>
                                        <div className="rounded-control border border-border bg-card p-3 text-foreground"><Users className="mb-2 h-4 w-4 text-muted-foreground" /><strong className="block font-medium">4. 学生完成</strong><span className="mt-1 block text-muted-foreground">商业问卷设计、首轮试投、质检诊断、二轮调优与决策报告</span></div>
                                    </div>
                                    <p className="mt-3 text-meta leading-relaxed text-muted-foreground">完成七步配置并发布模板后，再分配到班级。</p>
                                </details>
                                <div className="space-y-2">
                                    <Label htmlFor="topicName" className="text-foreground">实验模板名称</Label>
                                    <Input
                                        id="topicName"
                                        data-testid="teacher-topic-name"
                                        placeholder="请输入实验模板名称"
                                        maxLength={200}
                                        value={newTopicName}
                                        onChange={e => setNewTopicName(e.target.value)}
                                        className="bg-card"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-foreground">背景描述</Label>
                                    <RichTextEditor
                                        dataTestId="teacher-topic-desc"
                                        value={newTopicDesc}
                                        onChange={setNewTopicDesc}
                                        placeholder="请输入实验背景、目标总体和教学目的"
                                        className="border-border bg-card"
                                    />
                                </div>
                            </div>
                        )}

                        {!loadingDetail && currentStep === 2 && (
                            <div className="space-y-4">
                                {isPublishedTopic && (
                                    <div className="rounded-surface border border-border bg-muted px-4 py-3 text-label text-muted-foreground">
                                        该实验模板已发布，总体数据文件不可更换，仅可查看当前数据。
                                    </div>
                                )}
                                <div className="flex items-center justify-between">
                                    <Label className="text-foreground">上传总体数据（Excel）</Label>
                                    <div className="flex items-center gap-4">
                                        <a
                                            href="/templates/数据上传规范.pdf"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center gap-1 text-meta font-medium text-primary hover:underline"
                                        >
                                            <HelpCircle className="h-3.5 w-3.5" />
                                            数据规范
                                        </a>
                                        <a
                                            href="/templates/数据模板.csv"
                                            download
                                            className="flex items-center gap-1 text-meta font-medium text-primary hover:underline"
                                        >
                                            <Download className="h-3.5 w-3.5" />
                                            下载模板
                                        </a>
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
                                    className={`rounded-surface border border-dashed border-input bg-surface-container-low p-8 text-center transition-colors duration-100 ${isPublishedTopic ? "pointer-events-none opacity-80" : "hover:border-primary-border"}`}
                                >
                                    <Upload className="mx-auto mb-3 h-9 w-9 text-muted-foreground" />
                                    <p className="mb-1.5 text-label font-medium text-foreground">
                                        {isPublishedTopic ? "已上传的数据文件（不可更换）" : "点击或拖拽上传 Excel 文件"}
                                    </p>
                                    <p className="mb-4 text-meta text-muted-foreground">支持 .xlsx、.csv，数据行数 1-100,000；CSV 须先选择编码并核对预览，再确认上传</p>
                                    {!isPublishedTopic && (
                                        <>
                                            <Input
                                                type="file"
                                                aria-label="上传总体数据文件"
                                                data-testid="teacher-topic-excel-file"
                                                accept=".xlsx,.csv"
                                                className="hidden"
                                                id="excel-upload"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    e.target.value = "";
                                                    if (file?.name.toLowerCase().endsWith(".csv")) setCsvReviewFile(file);
                                                    else if (file) onExcelUpload(file);
                                                }}
                                            />
                                            <div className="flex items-center justify-center gap-3">
                                                <Button
                                                    variant={excelInfo ? "outline" : "secondary"}
                                                    onClick={() => document.getElementById("excel-upload")?.click()}
                                                    className={excelInfo ? "bg-card" : undefined}
                                                >
                                                    {excelInfo ? "更换文件" : "选择文件"}
                                                </Button>
                                            </div>
                                        </>
                                    )}
                                </div>
                                {uploadingExcel && <div role="status" aria-live="polite" className="flex items-center gap-2 text-label text-primary"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> 上传中...</div>}
                                {excelInfo && (
                                    <div className="space-y-3">
                                        <div className="rounded-surface border border-border bg-muted px-4 py-3 text-label text-foreground">
                                            <div className={`mb-1.5 flex items-center gap-2 font-medium ${isPublishedTopic ? "text-muted-foreground" : "text-success"}`}>
                                                <CheckCircle2 className="h-4 w-4" />
                                                {isPublishedTopic ? "当前总体数据" : "上传成功"}
                                            </div>
                                            <div>已解析：{excelInfo.rowCount} 行 / {excelInfo.colCount} 列</div>
                                            {(excelInfo.columnValuesTruncated?.length ?? 0) > 0 && (
                                                <div className="mt-2 text-meta text-warning">
                                                    高基数字段的类别选择仅展示前 200 项：{excelInfo.columnValuesTruncated!.join("、")}
                                                </div>
                                            )}
                                        </div>
                                        {excelInfo.preview && excelInfo.preview.length > 0 && (
                                            <div className="space-y-2">
                                                <div className="text-meta font-medium text-muted-foreground">数据预览（前 {Math.min(excelInfo.preview.length, 5)} 行）</div>
                                                <div
                                                    role="region"
                                                    tabIndex={0}
                                                    aria-label="总体数据预览表格，可横向滚动"
                                                    data-testid="teacher-topic-wizard-data-preview"
                                                    className="custom-scrollbar overflow-x-auto rounded-surface border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                >
                                                    <table className="w-full text-meta">
                                                        <thead>
                                                            <tr className="border-b border-border bg-muted">
                                                                {excelInfo.columns.map((col) => (
                                                                    <th key={col} scope="col" className="whitespace-nowrap px-3 py-2 text-left font-medium text-muted-foreground">{col}</th>
                                                                ))}
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {excelInfo.preview.slice(0, 5).map((row, idx) => (
                                                                <tr key={idx} className="border-b border-border last:border-b-0 hover:bg-muted">
                                                                    {excelInfo.columns.map((col) => (
                                                                        <td key={col} className="max-w-[200px] truncate whitespace-nowrap px-3 py-2 text-foreground">
                                                                            {row?.[col] != null ? String(row[col]) : <span className="text-muted-foreground">-</span>}
                                                                        </td>
                                                                    ))}
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {!loadingDetail && currentStep === 3 && (
                            <WizardStep3MappingAndDict
                                editingTopicId={editingTopicId}
                                isPublishedTopic={isPublishedTopic}
                                busy={busy}
                                newTopicName={newTopicName}
                                excelInfo={excelInfo}
                                columns={columns}
                                fieldMapping={fieldMapping}
                                setFieldMapping={setFieldMapping}
                                fieldSearch={fieldSearch}
                                setFieldSearch={setFieldSearch}
                                selectedFieldsOnly={selectedFieldsOnly}
                                setSelectedFieldsOnly={setSelectedFieldsOnly}
                                fieldsFor={fieldsFor}
                                mappingRules={mappingRules}
                                categoricalFields={categoricalFields}
                                analysisCategoryValues={analysisCategoryValues}
                                riskyStratifiedFields={riskyStratifiedFields}
                                canProceedMapping={canProceedMapping}
                                mappingNeedsSave={mappingNeedsSave}
                                mappingSavedNotice={mappingSavedNotice}
                                dictionaryDetailsRef={dictionaryDetailsRef}
                                dictionaryState={dictionaryState}
                                setDictionaryState={setDictionaryState}
                                dictionaryConfirmed={dictionaryConfirmed}
                                setDictionaryConfirmedOverride={setDictionaryConfirmedOverride}
                                dictionaryLoadVersion={dictionaryLoadVersion}
                                onApplyRecommendedMapping={applyRecommendedMapping}
                                onRequestSaveMappingForDictionary={requestSaveMappingForDictionary}
                            />
                        )}

                        {!loadingDetail && currentStep === 4 && (
                            <WizardStep4PolicyAndFieldwork
                                isPublishedTopic={isPublishedTopic}
                                excelInfo={excelInfo}
                                fieldMapping={fieldMapping}
                                samplingPolicy={samplingPolicy}
                                setSamplingPolicy={setSamplingPolicy}
                                ppsEligibleFields={ppsEligibleFields}
                                samplingPolicyError={samplingPolicyError}
                                fieldworkConfig={fieldworkConfig}
                                setFieldworkConfig={setFieldworkConfig}
                                onApplyFieldworkPreset={applyFieldworkPreset}
                            />
                        )}

                        {!loadingDetail && currentStep === 5 && (
                            <WizardStep5AttachmentsPanel
                                editingTopicId={editingTopicId}
                                attachments={attachments}
                                uploadingAttachment={uploadingAttachment}
                                onAttachmentUpload={onAttachmentUpload}
                                onRefreshTopicDetail={onRefreshTopicDetail}
                                runAction={runAction}
                            />
                        )}

                        {!loadingDetail && currentStep === 6 && (
                            <WizardStep6QuestionsPanel
                                fieldMapping={fieldMapping}
                                recommendQuestions={recommendQuestions}
                                setRecommendQuestions={setRecommendQuestions}
                                confirmedDictionary={confirmedDictionary}
                                generateNotice={generateNotice}
                                onGenerateRecommendQuestions={handleGenerateRecommendQuestions}
                            />
                        )}

                        {!loadingDetail && currentStep === 7 && (
                            <WizardStep7WeightsPanel
                                isPublishedTopic={isPublishedTopic}
                                weightConfig={weightConfig}
                                setWeightConfig={setWeightConfig}
                            />
                        )}
                    </div>
                </div>
                <DialogFooter className="shrink-0 flex-col border-t border-border pt-4">
                    {displayedError ? (
                        <div
                            ref={errorRef}
                            tabIndex={-1}
                            role="alert"
                            data-testid="teacher-topic-save-error"
                            className="mb-3 w-full rounded-surface border border-destructive-border bg-destructive-muted px-4 py-3 text-label text-destructive focus-visible:outline-2 focus-visible:outline-ring"
                        >
                            {displayedError}
                        </div>
                    ) : null}
                    <div className="flex w-full items-center justify-between gap-4">
                        <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-meta text-muted-foreground" role="status">步骤 {currentStep} / 7{pending ? " · 正在保存…" : dictionaryState.busy ? " · 正在处理变量字典…" : busy ? " · 正在上传…" : ""}</div>
                            {!busy && !loadingDetail && !isPublishedTopic && (() => {
                                const footerHint = currentStep === 2 && !excelInfo
                                    ? "待完成：请先上传并确认总体数据文件（.xlsx 或 .csv）"
                                    : currentStep === 3 && !canProceedMapping
                                        ? `待完成：${getStudyContractMissingItems(fieldMapping).join("；")}`
                                        : currentStep === 3 && dictionaryState.dirty
                                            ? "提示：变量字典有未保存修改，请先点击「明确确认并保存」后再继续"
                                            : currentStep === 4 && samplingPolicyError
                                                ? `待修正：${samplingPolicyError}`
                                                : null;
                                return footerHint ? (
                                    <p data-testid="teacher-topic-footer-hint" className="truncate text-meta text-warning" title={footerHint}>
                                        {footerHint}
                                    </p>
                                ) : null;
                            })()}
                        </div>
                        <div className="flex shrink-0 gap-2">
                            {currentStep > 1 && (
                                <Button data-testid="teacher-topic-prev" variant="outline" disabled={busy || loadingDetail || Boolean(detailError)} onClick={() => goToStep(currentStep - 1)}>上一步</Button>
                            )}
                            {currentStep === 1 && (
                                <Button data-testid="teacher-topic-next" disabled={busy || loadingDetail} onClick={() => void runAction(onSubmitTopic)}>{editingTopicId ? "保存并继续" : "下一步"}</Button>
                            )}
                            {!loadingDetail && currentStep === 2 && (
                                <Button
                                    data-testid="teacher-topic-next"
                                    onClick={() => setCurrentStep(3)}
                                    disabled={busy || (!isPublishedTopic && !excelInfo)}
                                >
                                    下一步
                                </Button>
                            )}
                            {!loadingDetail && currentStep === 3 && (
                                <Button
                                    data-testid="teacher-topic-next"
                                    variant={!isPublishedTopic && !mappingNeedsSave && dictionaryState.dirty ? "outline" : "default"}
                                    onClick={() => {
                                        if (mappingNeedsSave) requestSaveMappingForDictionary();
                                        else if (canLeaveDictionary()) void runAction(() => onSaveFieldMapping());
                                    }}
                                    disabled={busy || (!isPublishedTopic && !canProceedMapping)}
                                >
                                    {isPublishedTopic ? "下一步" : mappingNeedsSave ? "保存字段配置" : "保存并继续"}
                                </Button>
                            )}
                            {!loadingDetail && currentStep === 4 && (
                                <Button data-testid="teacher-topic-next" onClick={() => void runAction(onSaveSamplingPolicy)} disabled={busy || (!isPublishedTopic && Boolean(samplingPolicyError))}>{isPublishedTopic ? "下一步" : "保存并继续"}</Button>
                            )}
                            {!loadingDetail && currentStep === 5 && (
                                <Button data-testid="teacher-topic-next" onClick={() => setCurrentStep(6)} disabled={busy}>下一步</Button>
                            )}
                            {!loadingDetail && currentStep === 6 && (
                                <Button data-testid="teacher-topic-next" onClick={() => void runAction(onSaveRecommendQuestions)} disabled={busy}>保存并继续</Button>
                            )}
                            {!loadingDetail && currentStep === 7 && (
                                <Button data-testid="teacher-topic-finish" onClick={() => void runAction(onSaveWeights)} disabled={busy}>{isPublishedTopic ? "关闭" : "完成"}</Button>
                            )}
                        </div>
                    </div>
                </DialogFooter>
            </DialogContent>
            {open && csvReviewFile && <CsvFileReviewDialog file={csvReviewFile} onCancel={() => setCsvReviewFile(null)} onConfirm={file => {
                setCsvReviewFile(null);
                onExcelUpload(file);
            }} />}
            <AlertDialog open={discardPrompt !== null} onOpenChange={(nextOpen) => { if (!nextOpen) setDiscardPrompt(null); }}>
                <AlertDialogContent data-testid="teacher-topic-discard-dialog">
                    <AlertDialogHeader>
                        <AlertDialogTitle>放弃未保存的修改？</AlertDialogTitle>
                        <AlertDialogDescription>
                            {discardPrompt?.description ?? ""}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel data-testid="teacher-topic-discard-cancel">
                            继续编辑
                        </AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            data-testid="teacher-topic-discard-confirm"
                            onClick={() => {
                                const action = discardPrompt?.onConfirm;
                                setDiscardPrompt(null);
                                action?.();
                            }}
                        >
                            放弃修改
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Dialog>
    );
}
