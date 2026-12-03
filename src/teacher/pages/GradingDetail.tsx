import { RequestError } from "@/components/RequestError";
import { requireApiData, useAsyncLoad } from "@/hooks/useAsyncLoad";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, History, XCircle } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useSectionNavigation } from "@/hooks/useSectionNavigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextContent } from "@/components/RichTextContent";
import { SamplingResultsSnapshot } from "@/components/SamplingResultsSnapshot";
import { QuestionnaireSnapshot } from "@/components/QuestionnaireSnapshot";
import { SamplePlanSnapshot } from "@/components/SamplePlanSnapshot";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/StatusBadge";
import { cn } from "@/lib/utils";
import { formatDateTimeDisplay } from "@/utils/format";
import { teacherApi, teacherResourceUrl, type SubmissionDetail } from "../api-client";
import { AnalysisAppendices } from "@/components/AnalysisAppendices";
import { WaveLoopSnapshot } from "@/components/WaveLoopSnapshot";
import { TargetMetricsPanel } from "@/student/components/TargetMetricsPanel";
import { clearTeacherDraft, readTeacherDraft, useTeacherId, writeTeacherDraft } from "../teacher-draft";
import { isValidScore, weightedScore } from "@/lib/scoring-weights";

interface GradingDraft {
    version: number;
    scores: { questionnaire: string; process: string; report: string };
    comment: string;
    rejectReason: string;
}

function isGradingDraft(value: GradingDraft | null): value is GradingDraft {
    return Boolean(value
        && Number.isInteger(value.version)
        && value.scores
        && typeof value.scores.questionnaire === "string"
        && typeof value.scores.process === "string"
        && typeof value.scores.report === "string"
        && typeof value.comment === "string"
        && typeof value.rejectReason === "string");
}

function parseScoreField(value: string) {
    if (value.trim() === "") return null;
    const parsed = Number(value);
    if (!isValidScore(parsed)) return null;
    return parsed;
}

function scoreFieldMessage(scores: { questionnaire: string; process: string; report: string }) {
    const values = [scores.questionnaire, scores.process, scores.report];
    if (values.some((value) => value.trim() !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100))) return "分项分数需在 0–100 之间。";
    if (values.some((value) => value.trim() !== "" && parseScoreField(value) === null)) return "分项分数最多保留两位小数。";
    if (values.some((value) => value.trim() === "")) return "请填写三项分数后再提交。";
    return null;
}

export function GradingDetail() {
    const teacherId = useTeacherId();
    const { submissionId } = useParams();
    const navigate = useNavigate();
    const { search } = useLocation();
    const returnToList = () => navigate(`/grading${search}`);
    const [section, selectSection, navigationRef] = useSectionNavigation<string>("questionnaire", "main > header, header");
    const mutationInFlight = useRef(false);
    const identityRef = useRef<HTMLHeadingElement>(null);
    const submitTriggerRef = useRef<HTMLButtonElement>(null);
    const confirmGradeRef = useRef<HTMLButtonElement>(null);
    const [data, setData] = useState<SubmissionDetail | null>(null);
    const { loading, error: loadError, run, cancel } = useAsyncLoad("批改记录加载失败");
    const [conflict, setConflict] = useState(false);
    const [saving, setSaving] = useState(false);
    const [rejectOpen, setRejectOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState("");
    const [scores, setScores] = useState({ questionnaire: "", process: "", report: "" });
    const [comment, setComment] = useState("");
    const [draftChanged, setDraftChanged] = useState(false);
    const [gradeConfirmOpen, setGradeConfirmOpen] = useState(false);
    const id = Number(submissionId);
    const draftScope = `grading:${id}`;
    const currentId = useRef(id);
    currentId.current = id;
    const load = () => run(async () => requireApiData(await teacherApi.getSubmissionDetail(id), "批改记录加载失败"), (loaded) => {
        setData(loaded);
        setConflict(false);
        const draft = readTeacherDraft<GradingDraft>(teacherId, draftScope);
        const restored = isGradingDraft(draft) && draft.version === loaded.version ? draft : null;
        if (draft && !restored) clearTeacherDraft(teacherId, draftScope);
        setScores({
            questionnaire: restored?.scores.questionnaire ?? (loaded.scoreQuestionnaire == null ? "" : String(loaded.scoreQuestionnaire)),
            process: restored?.scores.process ?? (loaded.scoreProcess == null ? "" : String(loaded.scoreProcess)),
            report: restored?.scores.report ?? (loaded.scoreReport == null ? "" : String(loaded.scoreReport)),
        });
        setComment(restored?.comment ?? loaded.teacherComment ?? "");
        setRejectReason(restored?.rejectReason ?? loaded.rejectReason ?? "");
        setDraftChanged(false);
    });
    useEffect(() => {
        currentId.current = id;
        setData(null);
        setConflict(false);
        setSaving(false);
        setDraftChanged(false);
        mutationInFlight.current = false;
        setRejectOpen(false);
        setGradeConfirmOpen(false);
        if (Number.isInteger(id) && id > 0) void load();
        return () => { currentId.current = Number.NaN; cancel(); };
    }, [id, cancel]);
    useEffect(() => {
        if (data?.id === id) identityRef.current?.focus();
    }, [data?.id, id]);
    useEffect(() => {
        if (!draftChanged || !data || data.id !== id) return;
        writeTeacherDraft(teacherId, draftScope, { version: data.version, scores, comment, rejectReason });
    }, [comment, data, draftChanged, draftScope, id, rejectReason, scores, teacherId]);
    const weights = data?.weights ?? { questionnaire: 30, process: 30, report: 40 };
    const parsedScores = useMemo(() => ({
        questionnaire: parseScoreField(scores.questionnaire),
        process: parseScoreField(scores.process),
        report: parseScoreField(scores.report),
    }), [scores]);
    const scoresReady = parsedScores.questionnaire !== null && parsedScores.process !== null && parsedScores.report !== null;
    const total = useMemo(() => {
        if (!scoresReady) return null;
        return weightedScore({
            questionnaire: parsedScores.questionnaire!,
            process: parsedScores.process!,
            report: parsedScores.report!,
        }, weights);
    }, [parsedScores, scoresReady, weights]);
    const grade = async (continueGrading = false) => {
        if (!data || !scoresReady || !canGrade || mutationInFlight.current) return;
        mutationInFlight.current = true;
        setGradeConfirmOpen(false);
        setSaving(true);
        const response = await teacherApi.submitGrade(id, data.version, {
            scoreQuestionnaire: parsedScores.questionnaire!,
            scoreProcess: parsedScores.process!,
            scoreReport: parsedScores.report!,
            comment,
        });
        if (currentId.current !== id) return;
        if (!response.success) {
            mutationInFlight.current = false;
            setSaving(false);
            toast.error(response.error?.message ?? "评分失败");
            if (response.error?.code === "VERSION_CONFLICT") setConflict(true);
            return;
        }
        toast.success("评分已保存");
        clearTeacherDraft(teacherId, draftScope);
        setDraftChanged(false);
        if (continueGrading) {
            // Query after saving: the completed submission is no longer pending.
            // Start at page one so removals cannot skip items across page boundaries.
            const query = new URLSearchParams(search);
            const next = await teacherApi.getGradingList({ status: "pending", keyword: query.get("keyword")?.trim() || undefined, taskId: query.get("taskId") ?? undefined, page: 1, pageSize: 1 });
            if (currentId.current !== id) return;
            if (next.success && next.data) {
                const item = next.data.items[0];
                if (item) {
                    navigate(`/grading/${item.id}${search}`);
                    return;
                }
                toast.success("当前搜索范围内已无待批改作业");
            } else {
                toast.error("评分已保存，但下一份作业加载失败，请从列表继续批改");
            }
        }
        returnToList();
    };
    const reject = async () => {
        const trimmedReason = rejectReason.trim();
        if (!data || !canGrade || trimmedReason.length < 5 || trimmedReason.length > 1000 || mutationInFlight.current) return;
        mutationInFlight.current = true;
        setSaving(true);
        const response = await teacherApi.rejectSubmission(id, data.version, rejectReason);
        if (currentId.current !== id) return;
        mutationInFlight.current = false;
        setSaving(false);
        if (!response.success) {
            toast.error(response.error?.message ?? "驳回失败");
            if (response.error?.code === "VERSION_CONFLICT") { setConflict(true); setRejectOpen(false); }
            return;
        }
        toast.success("已驳回，学生可修改后重交");
        clearTeacherDraft(teacherId, draftScope);
        returnToList();
    };
    if (!Number.isInteger(id) || id <= 0) return <p className="py-12 text-center text-muted-foreground">未找到提交记录</p>;
    if (!data && loadError) return <RequestError message={loadError} onRetry={() => void load()} />;
    if (loading && !data) return <p role="status" aria-live="polite" className="py-12 text-center text-muted-foreground">加载中...</p>;
    if (!data) return <p className="py-12 text-center text-muted-foreground">未找到提交记录</p>;
    const canGrade = !saving && !conflict && !loading && !loadError && (data.status === "submitted" || data.status === "graded");
    const hasWaveLoop = (data.waves?.length ?? 0) > 0 || Boolean(data.adjustmentPlan);
    const activeSection = !hasWaveLoop && section === "waves" ? "questionnaire" : section;
    const scoreLabels = {
        questionnaire: `问卷设计（${weights.questionnaire}%）`,
        process: `实验过程（${weights.process}%）`,
        report: `实验报告（${weights.report}%）`,
    };
    return (
        <div className="space-y-4">
            {loadError && <RequestError message={loadError} onRetry={() => void load()} retrying={loading} />}
            {conflict && <div role="alert" className="space-y-3 rounded-surface border border-warning-border bg-warning-muted p-4 text-label text-warning"><p>记录已在其他页面更新，请加载最新记录后重新核对。</p><Button variant="outline" className="bg-card" disabled={loading} onClick={() => void load()}>重新加载最新记录</Button></div>}
            <div ref={navigationRef} className="space-y-3 scroll-mt-20">
            <div className="flex items-center justify-between gap-3 rounded-surface border border-outline-variant bg-surface-container-low px-3 py-1.5">
                <Button variant="ghost" size="sm" className="text-muted-foreground hover:bg-surface-container hover:text-foreground" disabled={saving} onClick={returnToList}><ArrowLeft className="mr-1.5 h-4 w-4" />返回列表</Button>
                <div className="flex items-center gap-2">
                    <StatusBadge
                        dot
                        intent={data.status === "graded" ? "success" : data.status === "rejected" ? "destructive" : "warning"}
                    >
                        {data.status === "graded" ? "已批改" : data.status === "rejected" ? "已驳回" : "待批改"}
                    </StatusBadge>
                </div>
            </div>
            <div className="flex items-start gap-3" data-testid="teacher-grading-workspace">
            <Card variant="outlined" className="min-w-0 flex-1 gap-3 py-4" data-testid="teacher-grading-evidence">
                <CardHeader className="px-4">
                    <CardTitle>
                        <h2 ref={identityRef} tabIndex={-1} aria-describedby="grading-student-identity" className="text-section-title font-semibold text-foreground outline-none">{data.studentName} · {data.topic}</h2>
                    </CardTitle>
                    <p id="grading-student-identity" className="text-meta text-muted-foreground">{data.className} · {data.studentId}</p>
                </CardHeader>
                <CardContent className="px-4">
                    <Tabs value={activeSection} onValueChange={selectSection}>
                        <TabsList className="custom-scrollbar sticky top-16 z-20 flex h-auto w-full flex-nowrap justify-start gap-0.5 overflow-x-auto bg-card px-0.5 py-1.5" aria-label="提交材料">
                            {hasWaveLoop && (
                                <TabsTrigger value="waves" className="h-auto shrink-0 px-2 py-1.5 text-meta">试投质检与调优</TabsTrigger>
                            )}
                            <TabsTrigger value="questionnaire" className="h-auto shrink-0 px-2 py-1.5 text-meta">问卷</TabsTrigger>
                            <TabsTrigger value="plan" className="h-auto shrink-0 px-2 py-1.5 text-meta">正式轮方案</TabsTrigger>
                            <TabsTrigger value="sampling" className="h-auto shrink-0 px-2 py-1.5 text-meta">抽样结果</TabsTrigger>
                            <TabsTrigger value="report" className="h-auto shrink-0 px-2 py-1.5 text-meta">商业报告</TabsTrigger>
                        </TabsList>
                        {hasWaveLoop && (
                            <TabsContent value="waves" className="mt-4">
                                <WaveLoopSnapshot
                                    key={`${data.id}-${data.version}`}
                                    waves={data.waves}
                                    adjustmentPlan={data.adjustmentPlan}
                                    analysisTarget={data.studyContract ? { target: data.studyContract.contract.target, inferred: data.studyContract.inferred } : null}
                                    unitLabel={data.targetMetrics?.unit ?? ""}
                                    confidenceLevel={data.targetMetrics?.confidenceLevel ?? data.samplePlan?.confidenceLevel}
                                />
                            </TabsContent>
                        )}
                        <TabsContent value="questionnaire" className="mt-4"><QuestionnaireSnapshot questionnaire={data.questionnaire} /></TabsContent>
                        <TabsContent value="plan" className="mt-4"><SamplePlanSnapshot value={data.samplePlan} populationSize={data.populationSize} /></TabsContent>
                        <TabsContent value="sampling" className="mt-4 space-y-4">
                            {data.samplingResults && (
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-outline-variant bg-surface-container-low px-4 py-3">
                                    <p className="min-w-0 flex-1 text-label text-muted-foreground">页面最多预览每种抽样方法的前 50 行；CSV 包含本次提交的完整样本。</p>
                                    <Button asChild variant="outline" size="sm" className="shrink-0 bg-card">
                                        <a
                                            href={teacherResourceUrl(`/api/teacher/grading/${id}/sampling-export?type=all`)}
                                            download
                                            data-testid="teacher-sampling-export"
                                        >
                                            <Download className="mr-1.5 h-4 w-4" />
                                            导出完整样本
                                        </a>
                                    </Button>
                                </div>
                            )}
                            <div className="[&_[data-testid=sampling-results-snapshot]_.grid-cols-4>div>p:first-child]:whitespace-nowrap">
                                <SamplingResultsSnapshot value={data.samplingResults} samplingPolicy={data.samplingPolicy} />
                            </div>
                            <div className="rounded-surface border border-outline-variant bg-surface-container-lowest p-4">
                                <h3 className="flex items-center gap-2 text-label font-semibold text-foreground"><History className="h-4 w-4 text-muted-foreground" />抽样执行记录</h3>
                                <p className="mt-1 text-meta text-muted-foreground">每个实验保留最近 100 次服务端抽样记录。</p>
                                {data.samplingAttempts?.length ? (
                                    <div
                                        role="region"
                                        tabIndex={0}
                                        aria-label="抽样执行记录列表"
                                        className="custom-scrollbar mt-3 max-h-64 space-y-1.5 overflow-y-auto rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        {data.samplingAttempts.map((attempt) => {
                                            const methodLabel = {
                                                simple: "简单随机",
                                                systematic: "系统抽样",
                                                pps: "PPS",
                                                stratified: "分层抽样",
                                            }[attempt.method];
                                            const waveNumber = (attempt as { waveNumber?: number | null }).waveNumber;
                                            return (
                                                <div key={attempt.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-control bg-surface-container-low px-3 py-2 text-label">
                                                    <span className="font-medium tabular-nums text-foreground">{waveNumber ? `第 ${waveNumber} 轮 · ` : ""}{methodLabel} · {attempt.sampleCount.toLocaleString()} 个</span>
                                                    <span className="text-meta tabular-nums text-muted-foreground">seed {attempt.seed} · {formatDateTimeDisplay(attempt.createdAt)}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : <p className="mt-3 text-label text-muted-foreground">暂无执行记录（旧提交不会补记历史尝试）。</p>}
                            </div>
                        </TabsContent>
                        <TabsContent value="report" className="mt-4 space-y-6 pt-1"><RichTextContent html={data.reportContent} />{data.targetMetrics && <div className="mt-6"><TargetMetricsPanel target={data.targetMetrics} /></div>}<AnalysisAppendices records={data.analysisAppendices ?? []} /></TabsContent>
                    </Tabs>
                </CardContent>
            </Card>
            {data.status === "rejected" ? (
                <Card
                    variant="elevated"
                    className="sticky top-20 w-[17.5rem] shrink-0 gap-0 overflow-hidden border-destructive-border py-0"
                    data-testid="teacher-grading-rejected-panel"
                >
                    <CardHeader
                        data-testid="teacher-grading-panel-header"
                        className="border-b border-destructive-border bg-destructive-muted px-4 py-3.5 [.border-b]:pb-3.5"
                    >
                        <CardTitle className="flex items-center gap-2 text-subheading font-semibold text-destructive">
                            <XCircle className="h-5 w-5" />
                            驳回理由
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4">
                        <p className="whitespace-pre-wrap text-label text-foreground">{data.rejectReason}</p>
                    </CardContent>
                </Card>
            ) : (
                <Card
                    variant="elevated"
                    className={cn(
                        "sticky top-20 flex max-h-[calc(100dvh-6rem)] w-[17.5rem] shrink-0 flex-col gap-0 overflow-hidden py-0",
                        data.status === "graded" ? "border-success-border" : "border-primary-border",
                    )}
                    data-testid="teacher-grading-panel"
                >
                    <CardHeader
                        data-testid="teacher-grading-panel-header"
                        className={cn(
                            "shrink-0 border-b px-4 py-3.5 [.border-b]:pb-3.5",
                            data.status === "graded"
                                ? "border-success-border bg-success-muted"
                                : "border-primary-border bg-primary-muted",
                        )}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <CardTitle className={cn("text-section-title font-semibold", data.status === "graded" ? "text-success" : "text-primary")}>评分</CardTitle>
                            {data.status === "graded" ? (
                                <StatusBadge intent="success" dot className="bg-surface-container-lowest">可重评</StatusBadge>
                            ) : (
                                <StatusBadge intent="primary" dot className="bg-surface-container-lowest">评分中</StatusBadge>
                            )}
                        </div>
                        <p className="break-words text-meta text-foreground">{data.studentName} · {data.studentId}</p>
                        {data.status === "graded" && (
                            <p className="text-meta text-muted-foreground">修改分项或评语后点击「更新评分」即可覆盖原记录。</p>
                        )}
                    </CardHeader>
                    <CardContent className="custom-scrollbar space-y-3.5 overflow-y-auto p-4">
                        <div className="space-y-2.5">
                            {(["questionnaire", "process", "report"] as const).map((key) => {
                                const inputId = `grading-score-${key}`;
                                const rawVal = scores[key];
                                const fieldInvalid = rawVal.trim() !== "" && parseScoreField(rawVal) === null;
                                return (
                                    <div key={key} className="flex items-center justify-between gap-2">
                                        <Label htmlFor={inputId} className={`whitespace-nowrap text-meta font-medium ${fieldInvalid ? "text-destructive" : "text-foreground"}`}>{scoreLabels[key]}</Label>
                                        <Input
                                            id={inputId}
                                            type="number"
                                            min={0}
                                            max={100}
                                            step={0.01}
                                            aria-invalid={fieldInvalid}
                                            value={rawVal}
                                            placeholder="0–100"
                                            disabled={!canGrade}
                                            className={`h-9 w-24 text-right tabular-nums ${fieldInvalid ? "border-destructive" : ""}`}
                                            onChange={(event) => {
                                                setScores((current) => ({ ...current, [key]: event.target.value }));
                                                setDraftChanged(true);
                                            }}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="grading-comment">教师评语</Label>
                            <Textarea id="grading-comment" rows={3} maxLength={2000} value={comment} disabled={!canGrade} onChange={(event) => { setComment(event.target.value); setDraftChanged(true); }} />
                        </div>
                        <div
                            data-testid="teacher-grading-total-dock"
                            data-ready={scoresReady ? "true" : "false"}
                            className={cn(
                                "space-y-2.5 rounded-surface border p-3.5 transition-colors duration-100",
                                scoresReady
                                    ? "border-primary-border bg-primary-muted"
                                    : "border-outline-variant bg-surface-container",
                            )}
                        >
                            {!scoresReady && (
                                <p className={`text-meta ${([scores.questionnaire, scores.process, scores.report]).some((v) => v.trim() !== "" && parseScoreField(v) === null) ? "text-destructive" : "text-muted-foreground"}`} role="status">
                                    {scoreFieldMessage(scores)}
                                </p>
                            )}
                            <p className={cn("text-label", scoresReady ? "text-foreground" : "text-muted-foreground")}>
                                加权总分：
                                <span className={cn("text-page-title font-semibold tabular-nums", scoresReady ? "text-primary" : "text-foreground")}>
                                    {total === null ? "—" : total.toFixed(2)}
                                </span>
                            </p>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                                {data.status === "submitted" && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="border-destructive-border bg-card text-destructive hover:border-destructive-border hover:bg-destructive-muted hover:text-destructive"
                                        disabled={!canGrade || saving}
                                        onClick={() => setRejectOpen(true)}
                                    >
                                        驳回修改
                                    </Button>
                                )}
                                {gradeConfirmOpen ? (
                                    <>
                                        <p className="w-full text-label text-muted-foreground" role="status">
                                            {scoreFieldMessage(scores)
                                                ?? (total === 0
                                                    ? "三项得分都是 0，加权总分为 0.00。确认记为 0 分吗？"
                                                    : `确认提交评分？加权总分为 ${total?.toFixed(2) ?? "—"}。`)}
                                        </p>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="bg-card"
                                            disabled={saving}
                                            onClick={() => {
                                                setGradeConfirmOpen(false);
                                                requestAnimationFrame(() => submitTriggerRef.current?.focus());
                                            }}
                                        >
                                            取消
                                        </Button>
                                        <Button ref={confirmGradeRef} size="sm" data-testid="teacher-grade-confirm" disabled={!canGrade || !scoresReady} onClick={() => void grade()}>确认提交</Button>
                                        {data.status === "submitted" && <>
                                            <Button variant="secondary" size="sm" data-testid="teacher-grade-next" disabled={!canGrade || !scoresReady} onClick={() => void grade(true)}>保存并批改下一份</Button>
                                            <p className="w-full text-meta text-muted-foreground">{new URLSearchParams(search).has("taskId") ? "仅继续批改当前任务及搜索范围内的待批改作业。" : "继续批改当前搜索范围内的待批改作业。"}</p>
                                        </>}
                                    </>
                                ) : (
                                    <Button
                                        ref={submitTriggerRef}
                                        size="sm"
                                        disabled={!canGrade || saving || !scoresReady}
                                        onClick={() => {
                                            setGradeConfirmOpen(true);
                                            requestAnimationFrame(() => confirmGradeRef.current?.focus());
                                        }}
                                    >
                                        {saving ? "保存中..." : data.status === "graded" ? "更新评分" : "提交评分"}
                                    </Button>
                                )}
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}
            </div>
            </div>
            <Dialog open={rejectOpen} onOpenChange={(open) => { if (!saving) setRejectOpen(open); }}>
                <DialogContent showCloseButton={!saving}>
                    <DialogHeader>
                        <DialogTitle>驳回实验</DialogTitle>
                        <DialogDescription>说明需要修改的内容；学生重新提交后原评分和驳回状态会被清除。</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-1.5">
                        <Label htmlFor="grading-reject-reason">请说明需要修改的内容</Label>
                        <Textarea id="grading-reject-reason" rows={5} maxLength={1000} value={rejectReason} disabled={saving} onChange={(event) => { setRejectReason(event.target.value); setDraftChanged(true); }} />
                        <p className="text-meta tabular-nums text-muted-foreground" role="status">
                            需填写 5–1000 字（当前 {rejectReason.trim().length} 字）
                        </p>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" disabled={saving} onClick={() => setRejectOpen(false)}>取消</Button>
                        <Button variant="destructive" disabled={!canGrade || rejectReason.trim().length < 5 || rejectReason.trim().length > 1000} onClick={() => void reject()}>{saving ? "正在驳回…" : "确认驳回"}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
