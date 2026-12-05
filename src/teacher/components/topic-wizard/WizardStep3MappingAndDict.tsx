import type { RefObject } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { assignFieldRole } from "../../topic/field-roles";
import { isLikelyIdentifierColumn } from "../../topic/mapping-recommendation";
import type { TopicExcelInfo } from "../../topic/question-recommendation";
import { StudyContractEditor, type FieldMappingState } from "../StudyContractEditor";
import { VariableDictionaryEditor } from "../VariableDictionaryEditor";

interface WizardStep3MappingAndDictProps {
    editingTopicId: number | null;
    isPublishedTopic: boolean;
    busy: boolean;
    newTopicName: string;
    excelInfo: TopicExcelInfo | null;
    columns: string[];
    fieldMapping: FieldMappingState;
    setFieldMapping: (value: FieldMappingState | ((prev: FieldMappingState) => FieldMappingState)) => void;
    fieldSearch: string;
    setFieldSearch: (value: string) => void;
    selectedFieldsOnly: boolean;
    setSelectedFieldsOnly: (value: boolean) => void;
    fieldsFor: (role: "stratified" | "numeric" | "others") => string[];
    mappingRules: Array<{ ok: boolean; text: string }>;
    categoricalFields: string[];
    analysisCategoryValues: string[];
    riskyStratifiedFields: string[];
    canProceedMapping: boolean;
    mappingNeedsSave: boolean;
    mappingSavedNotice: boolean;
    dictionaryDetailsRef: RefObject<HTMLDetailsElement | null>;
    dictionaryState: { dirty: boolean; busy: boolean };
    setDictionaryState: (state: { dirty: boolean; busy: boolean }) => void;
    dictionaryConfirmed: boolean;
    setDictionaryConfirmedOverride: (confirmed: boolean) => void;
    dictionaryLoadVersion: number;
    onApplyRecommendedMapping: () => void;
    onRequestSaveMappingForDictionary: () => void;
}

export function WizardStep3MappingAndDict({
    editingTopicId,
    isPublishedTopic,
    busy,
    newTopicName,
    excelInfo,
    columns,
    fieldMapping,
    setFieldMapping,
    fieldSearch,
    setFieldSearch,
    selectedFieldsOnly,
    setSelectedFieldsOnly,
    fieldsFor,
    mappingRules,
    categoricalFields,
    analysisCategoryValues,
    riskyStratifiedFields,
    canProceedMapping,
    mappingNeedsSave,
    mappingSavedNotice,
    dictionaryDetailsRef,
    dictionaryState,
    setDictionaryState,
    dictionaryConfirmed,
    setDictionaryConfirmedOverride,
    dictionaryLoadVersion,
    onApplyRecommendedMapping,
    onRequestSaveMappingForDictionary,
}: WizardStep3MappingAndDictProps) {
    return (
        <div className="space-y-3.5">
            {isPublishedTopic && (
                <div className="rounded-surface border border-border bg-muted px-4 py-2.5 text-label text-muted-foreground">
                    该实验模板已发布，研究目标与字段不可修改，仅可查看当前配置。
                </div>
            )}
            {!isPublishedTopic && (
                <p className="text-meta text-muted-foreground">
                    更改字段角色或估计目标会重置抽样策略，请在下一步重新确认。仅修改文字说明不会重置。
                </p>
            )}
            <div
                data-testid="teacher-topic-recommend-callout"
                className={cn("rounded-surface border border-primary-border bg-primary-muted px-4 py-3", isPublishedTopic && "opacity-70")}
            >
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <div className="text-label font-semibold text-primary">推荐字段映射</div>
                        <p className="mt-0.5 text-meta text-foreground">
                            根据字段名称和样例数据推荐标识符、分层变量和数值变量，请核对后使用。
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        disabled={isPublishedTopic}
                        onClick={onApplyRecommendedMapping}
                        className="shrink-0 bg-surface-container-lowest"
                    >
                        <Sparkles className="mr-1.5 h-4 w-4 text-primary" />
                        智能推荐映射
                    </Button>
                </div>
            </div>

            {excelInfo && excelInfo.rowCount > 0 && excelInfo.rowCount < 100 && (
                <div data-testid="teacher-topic-small-population-notice" className="rounded-surface border border-warning-border bg-warning-muted px-4 py-2.5 text-label text-warning">
                    总体只有 {excelInfo.rowCount} 个单位，按常用精度规划可能抽满总体（普查），无法比较抽样误差。若需比较抽样方法，请将总体增加到至少数百个单位。
                </div>
            )}

            <div className="space-y-1.5">
                <Label className="text-foreground">标识符（必选 1 个）</Label>
                <Select
                    value={fieldMapping.identifier ?? ""}
                    onValueChange={(v) =>
                        setFieldMapping((prev) => assignFieldRole(prev, v, "identifier"))}
                    disabled={isPublishedTopic}
                >
                    <SelectTrigger aria-label="选择唯一标识字段" data-testid="teacher-topic-mapping-identifier" className="w-full bg-card text-foreground disabled:border-border disabled:bg-muted disabled:text-muted-foreground">
                        <SelectValue placeholder="选择标识符字段" />
                    </SelectTrigger>
                    <SelectContent>
                        {columns.map((c) => (
                            <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <p className="text-meta text-muted-foreground">用于唯一标识每条数据的字段，如“编号”、“ID”等</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
                {mappingRules.map((rule) => (
                    <div
                        key={rule.text}
                        className={cn(
                            "flex items-center gap-2 rounded-control border px-3 py-1.5 text-meta",
                            rule.ok
                                ? "border-success-border bg-success-muted font-medium text-success"
                                : "border-outline-variant bg-surface-container-low text-muted-foreground",
                        )}
                    >
                        <span className={rule.ok ? "font-semibold text-success" : "text-muted-foreground"}>
                            {rule.ok ? "✓" : "○"}
                        </span>
                        <span>{rule.text}</span>
                    </div>
                ))}
            </div>

            <div className="space-y-1.5 rounded-surface border border-outline-variant bg-surface-container-low p-3">
                <Label htmlFor="teacher-field-search">查找字段</Label>
                <div className="flex items-center gap-3">
                    <Input id="teacher-field-search" data-testid="teacher-field-search" value={fieldSearch} onChange={event => setFieldSearch(event.target.value)} placeholder="按字段名称搜索" className="min-w-0 flex-1 bg-card" />
                    <label className="flex shrink-0 items-center gap-2 text-label text-foreground"><input type="checkbox" className="h-4 w-4 accent-primary" checked={selectedFieldsOnly} onChange={event => setSelectedFieldsOnly(event.target.checked)} />仅看已选</label>
                    <Button variant="outline" className="bg-card" disabled={!fieldSearch && !selectedFieldsOnly} onClick={() => { setFieldSearch(""); setSelectedFieldsOnly(false); }}>显示全部字段</Button>
                </div>
                <p className="text-meta text-muted-foreground">筛选下方三组变量，不改变已选字段或研究目标。</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                    <Label className="text-foreground">分层变量（按需，已选 {fieldMapping.stratified.length}）</Label>
                    <p className="text-meta text-muted-foreground">分层抽样时选择，建议 1-3 个；每个字段需有 2-20 个类别。仅用于比例或分类分布比较时，可选下方其他分类变量。</p>
                    {riskyStratifiedFields.length > 0 && (
                        <p className="text-meta text-warning">
                            请核对编码或高基数字段（{riskyStratifiedFields.join("、")}）是否代表实际分组：分层需有 2-20 个类别；其他分类分析不受此限制。
                        </p>
                    )}
                    <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-surface border border-border bg-card p-2">
                        {fieldsFor("stratified").length === 0 && <p className="px-1 py-2 text-meta text-muted-foreground">没有符合条件的字段</p>}
                        {fieldsFor("stratified").map((c) => {
                            const checked = fieldMapping.stratified.includes(c);
                            const disabled = isPublishedTopic || fieldMapping.identifier === c;
                            const reason = fieldMapping.identifier === c
                                ? "该字段已作为标识符"
                                : isLikelyIdentifierColumn(c) ? "请确认该编码代表分组而非唯一单位；分层需有2-20个类别" : undefined;
                            return (
                                <label
                                    key={c}
                                    title={reason}
                                    className={`flex items-center gap-2.5 rounded-control px-2 py-1 text-label ${disabled
                                        ? "cursor-not-allowed text-muted-foreground"
                                        : checked
                                            ? "cursor-pointer bg-primary-muted font-medium text-primary"
                                            : "cursor-pointer text-foreground hover:bg-surface-container-low"
                                    }`}
                                >
                                    <input
                                        data-testid={`teacher-topic-mapping-stratified-${c}`}
                                        type="checkbox"
                                        className="h-4 w-4 shrink-0 accent-primary"
                                        disabled={disabled}
                                        checked={checked}
                                        onChange={(e) => {
                                            setFieldMapping(prev => assignFieldRole(prev, c, e.target.checked ? "stratified" : null));
                                        }}
                                    />
                                    <span className="min-w-0 truncate">{c}</span>
                                </label>
                            );
                        })}
                    </div>
                </div>
                <div className="space-y-1.5">
                    <Label className="text-foreground">数值变量（按需，已选 {fieldMapping.numeric.length}）</Label>
                    <p className="text-meta text-muted-foreground">均值目标和 PPS 辅助规模需要数值字段；纯分类比例研究可以不选。</p>
                    <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-surface border border-border bg-card p-2">
                        {fieldsFor("numeric").length === 0 && <p className="px-1 py-2 text-meta text-muted-foreground">没有符合条件的字段</p>}
                        {fieldsFor("numeric").map((c) => {
                            const checked = fieldMapping.numeric.includes(c);
                            const disabled = isPublishedTopic || fieldMapping.identifier === c;
                            const reason = fieldMapping.identifier === c
                                ? "该字段已作为标识符"
                                : isLikelyIdentifierColumn(c) ? "请确认该字段是数值度量而非单位编号" : undefined;
                            return (
                                <label
                                    key={c}
                                    title={reason}
                                    className={`flex items-center gap-2.5 rounded-control px-2 py-1 text-label ${disabled
                                        ? "cursor-not-allowed text-muted-foreground"
                                        : checked
                                            ? "cursor-pointer bg-primary-muted font-medium text-primary"
                                            : "cursor-pointer text-foreground hover:bg-surface-container-low"
                                    }`}
                                >
                                    <input
                                        data-testid={`teacher-topic-mapping-numeric-${c}`}
                                        type="checkbox"
                                        className="h-4 w-4 shrink-0 accent-primary"
                                        disabled={disabled}
                                        checked={checked}
                                        onChange={(e) => {
                                            setFieldMapping(prev => assignFieldRole(prev, c, e.target.checked ? "numeric" : null));
                                        }}
                                    />
                                    <span className="min-w-0 truncate">{c}</span>
                                </label>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className="space-y-1.5">
                <Label className="text-foreground">其他分类变量（不用于分层，已选 {fieldMapping.others.length}）</Label>
                <p className="text-meta text-muted-foreground">用于比例目标或分类分布比较；允许只有一个类别或超过20类，不要求执行分层抽样。</p>
                <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-surface border border-border bg-card p-2">
                    {fieldsFor("others").length === 0 && <p className="col-span-2 px-1 py-2 text-meta text-muted-foreground">没有符合条件的字段</p>}
                    {fieldsFor("others").map((field) => {
                        const checked = fieldMapping.others.includes(field);
                        const disabled = isPublishedTopic || fieldMapping.identifier === field;
                        return (
                            <label
                                key={field}
                                className={`flex items-center gap-2.5 rounded-control px-2 py-1 text-label ${disabled
                                    ? "cursor-not-allowed text-muted-foreground"
                                    : checked
                                        ? "cursor-pointer bg-primary-muted font-medium text-primary"
                                        : "cursor-pointer text-foreground hover:bg-surface-container-low"
                                }`}
                            >
                                <input
                                    type="checkbox"
                                    data-testid={`teacher-topic-mapping-others-${field}`}
                                    className="h-4 w-4 shrink-0 accent-primary"
                                    disabled={disabled}
                                    checked={checked}
                                    onChange={(event) => setFieldMapping(prev => assignFieldRole(prev, field, event.target.checked ? "others" : null))}
                                />
                                <span className="min-w-0 truncate">{field}</span>
                            </label>
                        );
                    })}
                </div>
            </div>

            <StudyContractEditor
                value={fieldMapping}
                onChange={setFieldMapping}
                topicName={newTopicName}
                categoricalFields={categoricalFields}
                analysisCategoryValues={analysisCategoryValues}
                disabled={Boolean(isPublishedTopic)}
            />
            {mappingNeedsSave && (
                <div role="status" className="space-y-2.5 rounded-surface border border-warning-border bg-warning-muted p-3.5 text-label text-warning">
                    <p>字段配置尚未保存，请先保存，再核对变量字典。更改字段角色或对照变量会使已保存的字典失效，需要重新确认。</p>
                    <Button data-testid="teacher-topic-save-mapping" variant="secondary" disabled={busy || !canProceedMapping} onClick={onRequestSaveMappingForDictionary}>保存字段配置并载入字典</Button>
                </div>
            )}
            {mappingSavedNotice && !mappingNeedsSave && (
                <p role="status" className="rounded-surface border border-success-border bg-success-muted px-4 py-2 text-label text-success">字段配置已保存，请核对并保存下方变量字典。不需要题目变量绑定与自主分析时，可直接继续。</p>
            )}
            {editingTopicId && (
                <details
                    ref={dictionaryDetailsRef}
                    data-testid="teacher-variable-dictionary"
                    data-dictionary-state={dictionaryState.dirty ? "dirty" : dictionaryConfirmed ? "confirmed" : "optional"}
                    className={cn(
                        "rounded-surface border p-3.5 transition-colors duration-100",
                        dictionaryState.dirty
                            ? "border-warning-border bg-warning-muted"
                            : dictionaryConfirmed
                                ? "border-success-border bg-surface-container-low"
                                : "border-outline-variant bg-surface-container-low",
                    )}
                >
                    <summary data-testid="teacher-variable-dictionary-toggle" className="cursor-pointer text-label font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                        变量字典（按需配置，单独保存）{dictionaryState.dirty ? " · 未保存" : dictionaryConfirmed ? " · 已确认生效" : ""}
                    </summary>
                    <p className="mt-1.5 text-meta text-muted-foreground">核对字段标签、单位、类别顺序和缺失值处理规则；不随“保存并继续”一起保存。</p>
                    <div className="mt-3">
                        <VariableDictionaryEditor
                            key={`${editingTopicId}-${dictionaryLoadVersion}`}
                            topicId={editingTopicId}
                            readOnly={isPublishedTopic}
                            disabled={mappingNeedsSave}
                            onStateChange={setDictionaryState}
                            onConfirmedChange={setDictionaryConfirmedOverride}
                        />
                    </div>
                </details>
            )}
        </div>
    );
}
