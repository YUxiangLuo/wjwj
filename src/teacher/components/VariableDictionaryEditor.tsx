import { useEffect, useRef, useState } from "react";
import type { RawValue, VariableDictionary } from "@/domain/variables/types";
import { valueKey } from "@/domain/variables/dictionary";
import { teacherApi, type VariableDictionaryResponse } from "../api-client";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { ArrowDown, ArrowUp } from "lucide-react";

function scalarText(value: RawValue) { return JSON.stringify(value); }
function parseMissingValues(input: string): RawValue[] {
    const parsed: unknown = JSON.parse(input);
    if (!Array.isArray(parsed)) throw new Error("缺失编码必须是 JSON 数组");
    return parsed.map((value: unknown) => {
        if (value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return value;
        throw new Error("缺失编码仅支持 null、文本、有限数值或布尔值；文本需带双引号");
    });
}

function missingValuesDescription(input: string) {
    try {
        const missing = parseMissingValues(input);
        if (!missing.length) return "未指定缺失值";
        return missing.map(value => {
            if (value === null) return "空白单元格";
            if (value === "") return "空文本";
            if (typeof value === "string") return `文本 ${scalarText(value)}`;
            if (typeof value === "number") return `数值 ${value}`;
            return value ? "逻辑值 true（真）" : "逻辑值 false（假）";
        }).join("、") + "按缺失值处理";
    } catch {
        return "格式有误，请展开高级设置检查";
    }
}

export function VariableDictionaryEditor({ topicId, readOnly = false, disabled = false, onStateChange, onConfirmedChange }: { topicId: number; readOnly?: boolean; disabled?: boolean; onStateChange?: (state: { dirty: boolean; busy: boolean }) => void; onConfirmedChange?: (confirmed: boolean) => void }) {
    const [snapshot, setSnapshot] = useState<VariableDictionaryResponse | null>(null);
    const [draft, setDraft] = useState<VariableDictionary | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [missingInputs, setMissingInputs] = useState<Record<string, string>>({});
    const [baseline, setBaseline] = useState<string | null>(null);
    const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false);
    const reloadButtonRef = useRef<HTMLButtonElement>(null);
    const mountedRef = useRef(true);
    const loadSeqRef = useRef(0);
    const prevTopicIdRef = useRef(topicId);
    const dirty = baseline !== null && baseline !== JSON.stringify([draft, missingInputs]);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            loadSeqRef.current += 1;
        };
    }, []);
    useEffect(() => { onStateChange?.({ dirty, busy: loading || saving }); }, [dirty, loading, saving, onStateChange]);
    useEffect(() => () => onStateChange?.({ dirty: false, busy: false }), [onStateChange]);
    useEffect(() => {
        if (snapshot) onConfirmedChange?.(Boolean(snapshot.dictionary));
    }, [snapshot, onConfirmedChange]);
    useEffect(() => {
        if (!dirty && !saving) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty, saving]);
    function reload() {
        if (disabled || saving) return;
        if (dirty) {
            setReloadConfirmOpen(true);
            return;
        }
        void load();
    }

    async function load(targetTopicId = topicId) {
        const seq = ++loadSeqRef.current;
        const isCurrent = () => mountedRef.current && loadSeqRef.current === seq;
        setLoading(true); setError(null);
        try {
            const result = await teacherApi.getVariableDictionary(targetTopicId);
            if (!isCurrent()) return;
            if (result.success && result.data) {
                setSnapshot(result.data);
                const loaded = structuredClone(result.data.dictionary ?? result.data.suggestion);
                const inputs = Object.fromEntries(loaded.variables.map(variable => [variable.field, `[${variable.missing.map(scalarText).join(", ")}]`]));
                setDraft(loaded);
                setMissingInputs(inputs);
                setBaseline(JSON.stringify([loaded, inputs]));
            } else setError(result.error?.message ?? "无法载入变量字典");
        } catch {
            if (!isCurrent()) return;
            setError("无法载入变量字典；已有输入已保留");
        }
        finally {
            if (isCurrent()) setLoading(false);
        }
    }
    useEffect(() => {
        if (prevTopicIdRef.current !== topicId) {
            prevTopicIdRef.current = topicId;
            setSnapshot(null);
            setDraft(null);
            setMissingInputs({});
            setBaseline(null);
            setSaving(false);
            setReloadConfirmOpen(false);
        }
        void load(topicId);
    }, [topicId]);
    function update(index: number, patch: Partial<VariableDictionary["variables"][number]>) {
        setDraft((current) => current ? { ...current, variables: current.variables.map((item, i) => i === index ? { ...item, ...patch } : item) } : current);
    }
    async function save() {
        if (!snapshot || !draft || readOnly || disabled || snapshot.locked || loading || saving) return;
        const saveTopicId = topicId;
        const saveSeq = loadSeqRef.current;
        const isStillActive = () => mountedRef.current && prevTopicIdRef.current === saveTopicId && loadSeqRef.current === saveSeq;
        setSaving(true); setError(null);
        try {
            const variables = draft.variables.map(variable => {
                const missing = parseMissingValues(missingInputs[variable.field] ?? "[]");
                const keys = new Set(missing.map(valueKey));
                const restored = variable.kind === "nominal" || variable.kind === "ordinal"
                    ? variable.missing.filter(value => !keys.has(valueKey(value)) && !variable.categories.some(category => valueKey(category.value) === valueKey(value)))
                        .map(value => ({ value, label: String(value) })) : [];
                return { ...variable, missing, categories: [...variable.categories, ...restored].filter(category => !keys.has(valueKey(category.value))) };
            });
            const result = await teacherApi.updateVariableDictionary(saveTopicId, { source: snapshot.source, observedRevision: snapshot.revision, dictionary: { ...draft, variables } });
            if (!isStillActive()) return;
            if (result.success) await load(saveTopicId);
            else setError(result.error?.message ?? "保存失败；输入已保留");
        } catch (cause) {
            if (!isStillActive()) return;
            setError(cause instanceof SyntaxError
                ? '缺失编码格式无效，请填写 JSON 数组，例如 [null, "NA"]；文本编码需用双引号包围。输入已保留。'
                : cause instanceof Error ? cause.message : "缺失编码格式无效；输入已保留");
        }
        finally {
            if (mountedRef.current && prevTopicIdRef.current === saveTopicId) setSaving(false);
        }
    }
    if (loading) return <div role="status" className="text-label text-muted-foreground">正在读取变量字典…</div>;
    if (!draft) return <div className="space-y-3"><p className="text-label text-destructive">{error}</p><Button variant="outline" disabled={disabled} onClick={reload}>重新载入</Button></div>;
    const locked = readOnly || snapshot?.locked || saving || disabled;
    const isConfirmed = Boolean(snapshot?.dictionary);
    const emphasizeSave = dirty && !readOnly && !disabled && !snapshot?.locked;
    return <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-section-title font-semibold text-foreground">变量字典</h3>
                    <StatusBadge intent={dirty ? "warning" : isConfirmed ? "success" : "neutral"} dot>
                        {dirty ? "有未保存修改" : isConfirmed ? "已确认生效" : "未确认保存"}
                    </StatusBadge>
                </div>
                <p className="mt-1 text-label text-muted-foreground">{readOnly || snapshot?.locked ? "查看各字段的标签、单位、测量类型、类别顺序与缺失值处理规则。" : "逐字段确认标签、单位、测量类型、类别顺序与缺失值处理规则。"}</p>
            </div>
            {!readOnly && !snapshot?.locked && (
                <Button
                    variant={emphasizeSave ? "default" : isConfirmed ? "outline" : "secondary"}
                    onClick={save}
                    disabled={locked}
                >
                    {saving ? "保存中…" : "明确确认并保存"}
                </Button>
            )}
        </div>
        {!readOnly && !snapshot?.locked && !isConfirmed && (
            <p className="rounded-surface border border-info-border bg-info-muted px-3.5 py-2.5 text-meta text-info">
                当前展示的是系统自动推断草案，尚未对学生启用。若需开放学生端「题目变量绑定」与「单变量/交叉分析工作台」，请核对后点击右上角「明确确认并保存」；若本实验无需变量绑定，可直接继续下一步。
            </p>
        )}
        {readOnly && !isConfirmed && (
            <p className="rounded-surface border border-outline-variant bg-surface-container px-3.5 py-2.5 text-meta text-muted-foreground">
                该实验模板未保存变量字典（以下为默认字段推断预览，学生端不启用题目变量绑定与自主分析）。
            </p>
        )}
        <p className="text-label text-muted-foreground">标记为缺失的值不作为该变量的有效数据。以下是处理规则，不代表数据中一定存在缺失。</p>
        {error && <div role="alert" className="rounded-surface border border-destructive-border bg-destructive-muted p-3 text-label text-destructive">{error} <Button ref={reloadButtonRef} data-testid="teacher-dictionary-reload" variant="outline" className="ml-2 bg-card" disabled={saving || disabled} onClick={reload}>重新载入</Button></div>}
        {draft.variables.map((variable, index) => <section key={variable.field} className="space-y-2.5 rounded-surface border border-outline-variant bg-surface-container-lowest p-3">
            <div className="text-subheading font-semibold text-foreground">{variable.field}</div>
            <div className="grid grid-cols-3 gap-2.5">
                <Input aria-label={`${variable.field} 标签`} maxLength={120} disabled={locked} value={variable.label} onChange={e => update(index, { label: e.target.value })} />
                <Input aria-label={`${variable.field} 单位`} maxLength={60} disabled={locked} placeholder="单位（可空）" value={variable.unit} onChange={e => update(index, { unit: e.target.value })} />
                <Select disabled={locked} value={variable.kind} onValueChange={(kind: VariableDictionary["variables"][number]["kind"]) => update(index, { kind, categories: kind === "continuous" || kind === "identifier" ? [] : variable.categories.length ? variable.categories : snapshot?.suggestion.variables.find(item => item.field === variable.field)?.categories ?? [] })}>
                    <SelectTrigger aria-label={`${variable.field} 测量类型`} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="continuous">连续数值</SelectItem><SelectItem value="nominal">无序类别</SelectItem><SelectItem value="ordinal">有序类别</SelectItem><SelectItem value="identifier">标识 / 不用于分析</SelectItem></SelectContent>
                </Select>
            </div>
            {(variable.kind === "nominal" || variable.kind === "ordinal") && (() => {
                const isReadOnlyView = Boolean(readOnly || snapshot?.locked);
                return (
                    <div className="space-y-1.5">
                        <div className="text-label font-medium text-foreground">
                            {isReadOnlyView ? "类别（显示类型与顺序）" : "类别（显示类型，可调整顺序；缺失编码会在确认时排除）"}
                        </div>
                        {variable.categories.map((category, categoryIndex) => (
                            <div
                                key={`${scalarText(category.value)}-${categoryIndex}`}
                                className={isReadOnlyView ? "grid grid-cols-2 gap-2" : "grid grid-cols-[1fr_1fr_auto] gap-2"}
                            >
                                <Input disabled value={`${typeof category.value} · ${scalarText(category.value)}`} aria-label="类别类型和值" />
                                <Input disabled={locked} maxLength={120} aria-label={`${variable.field} 类别标签 ${categoryIndex + 1}`} value={category.label} onChange={e => update(index, { categories: variable.categories.map((item, i) => i === categoryIndex ? { ...item, label: e.target.value } : item) })} />
                                {!isReadOnlyView && (
                                    <div className="flex gap-1">
                                        <Button type="button" variant="outline" size="icon" disabled={locked || categoryIndex === 0} aria-label="类别上移" onClick={() => { const categories = [...variable.categories]; [categories[categoryIndex - 1], categories[categoryIndex]] = [categories[categoryIndex]!, categories[categoryIndex - 1]!]; update(index, { categories }); }}><ArrowUp /></Button>
                                        <Button type="button" variant="outline" size="icon" disabled={locked || categoryIndex === variable.categories.length - 1} aria-label="类别下移" onClick={() => { const categories = [...variable.categories]; [categories[categoryIndex], categories[categoryIndex + 1]] = [categories[categoryIndex + 1]!, categories[categoryIndex]!]; update(index, { categories }); }}><ArrowDown /></Button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                );
            })()}
            <div className="space-y-1.5">
                <p className="text-label" data-testid={`teacher-missing-summary-${index}`}><span className="font-medium">缺失值处理：</span><span className="whitespace-pre-wrap break-words">{missingValuesDescription(missingInputs[variable.field] ?? "[]")}</span></p>
                {!readOnly && !snapshot?.locked && <details className="rounded-control border border-outline-variant bg-surface-container-low px-3 py-2">
                    <summary data-testid={`teacher-missing-settings-${index}`} className="cursor-pointer text-label text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">高级设置：自定义缺失值</summary>
                    <div className="mt-3 space-y-2">
                        <label className="text-label font-medium text-foreground" htmlFor={`missing-${index}`}>缺失值编码（高级）</label>
                        <Input id={`missing-${index}`} aria-describedby={`missing-help-${index}`} disabled={locked} value={missingInputs[variable.field] ?? "[]"} onChange={e => setMissingInputs(current => ({ ...current, [variable.field]: e.target.value }))} className="bg-card" />
                        <p id={`missing-help-${index}`} className="text-meta text-muted-foreground">仅在数据使用特殊编码表示缺失时修改。请填写 JSON 数组，例如 [null, "NA", -999]；null 表示空白单元格，文本需带双引号。数值 0 只有列入这里才会按缺失值处理。</p>
                    </div>
                </details>}
            </div>
        </section>)}
        <AlertDialog
            open={reloadConfirmOpen}
            fallbackFocusRef={reloadButtonRef}
            onOpenChange={setReloadConfirmOpen}
        >
            <AlertDialogContent data-testid="teacher-dictionary-reload-dialog">
                <AlertDialogHeader>
                    <AlertDialogTitle>放弃未保存的字典修改？</AlertDialogTitle>
                    <AlertDialogDescription>
                        重新载入会丢弃变量字典中未保存的修改。继续吗？
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel variant="outline" data-testid="teacher-dictionary-reload-cancel">
                        继续编辑
                    </AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        data-testid="teacher-dictionary-reload-confirm"
                        onClick={() => {
                            setReloadConfirmOpen(false);
                            void load();
                        }}
                    >
                        放弃并重新载入
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    </div>;
}
