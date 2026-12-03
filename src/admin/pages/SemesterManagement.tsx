import { RequestError } from "@/components/RequestError";
import { requireApiData, useAsyncLoad } from "@/hooks/useAsyncLoad";
import { useState, useEffect, useMemo, useRef } from "react";
import { Plus, Trash2, Star, Loader2, Pencil, School, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { semesterApi, type Semester } from "../api-client";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { toast } from "sonner";
import { IconTile } from "@/components/IconTile";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { LoadingStatus } from "@/components/LoadingStatus";

export function isRecommendedSemesterName(value: string) {
    return /^\d{4}-\d{4}-[12]$/.test(value.trim());
}

export function formatSemesterDeleteBlockerTitle(blockers: readonly string[]) {
    if (blockers.length === 0) return "删除学期";
    const isCurrent = blockers.includes("当前学期");
    const rest = blockers.filter((item) => item !== "当前学期");
    if (isCurrent && rest.length > 0) {
        return `该学期为当前学期且含 ${rest.join("、")}，无法删除`;
    }
    if (isCurrent) {
        return "该学期为当前学期，无法删除";
    }
    return `该学期含 ${rest.join("、")}，无法删除`;
}

export function SemesterManagement() {
    const { confirm, dialog } = useConfirmDialog();
    const [semesters, setSemesters] = useState<Semester[]>([]);
    const { loading, error: loadError, run } = useAsyncLoad("学期列表加载失败");
    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [newSemesterName, setNewSemesterName] = useState("");
    const [setAsCurrent, setSetAsCurrent] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [settingCurrentId, setSettingCurrentId] = useState<number | null>(null);
    const [editingSemester, setEditingSemester] = useState<Semester | null>(null);
    const [editName, setEditName] = useState("");
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState<"all" | "current" | "history">("all");
    const createSemesterBtnRef = useRef<HTMLButtonElement>(null);
    const addNameInputRef = useRef<HTMLInputElement>(null);
    const wasSubmittingRef = useRef(false);

    useEffect(() => {
        void loadSemesters();
    }, []);

    useEffect(() => {
        const wasSubmitting = wasSubmittingRef.current;
        wasSubmittingRef.current = submitting;
        if (wasSubmitting && !submitting && showAddModal) {
            requestAnimationFrame(() => {
                if (addNameInputRef.current?.isConnected && !addNameInputRef.current.disabled) {
                    addNameInputRef.current.focus();
                }
            });
        }
    }, [submitting, showAddModal]);

    async function loadSemesters() {
        return run(async () => requireApiData(await semesterApi.list(), "学期列表加载失败"), setSemesters);
    }

    function openAddModal() {
        setNewSemesterName("");
        setSetAsCurrent(false);
        setShowAddModal(true);
    }

    function handleAddModalOpenChange(open: boolean) {
        if (submitting) return;
        if (!open) {
            setNewSemesterName("");
            setSetAsCurrent(false);
        }
        setShowAddModal(open);
    }

    async function handleAddSemester() {
        if (!newSemesterName.trim() || submitting) return;

        // Keep the recommendation aligned with the academic-year names used by
        // the dashboard and the default teaching data.
        if (!isRecommendedSemesterName(newSemesterName)) {
            const shouldContinue = await confirm({
                title: "学期名称不符合推荐格式",
                description: "建议使用 YYYY-YYYY-1 或 YYYY-YYYY-2（例如 2026-2027-1）。\n继续创建不影响系统功能，但学期名称可能不易辨识。",
                confirmLabel: "继续创建",
                fallbackFocusRef: addNameInputRef,
            });
            if (!shouldContinue) {
                return;
            }
        }

        setSubmitting(true);
        try {
            const res = await semesterApi.create({
                name: newSemesterName.trim(),
                setAsCurrent,
            });

            if (res.success) {
                setNewSemesterName("");
                setSetAsCurrent(false);
                setShowAddModal(false);
                toast.success(setAsCurrent ? "学期已创建并设为当前学期" : "学期已创建");
                void loadSemesters();
            } else {
                toast.error(res.error?.message ?? "创建失败");
            }
        } finally {
            setSubmitting(false);
        }
    }

    async function handleSetCurrent(semester: Semester) {
        if (settingCurrentId !== null) return;
        setSettingCurrentId(semester.id);
        try {
            const res = await semesterApi.setCurrent(semester.id);
            if (res.success) {
                toast.success(`已将「${semester.name}」设为当前学期`);
                void loadSemesters();
            } else {
                toast.error(res.error?.message ?? "设置失败");
            }
        } finally {
            setSettingCurrentId(null);
        }
    }

    function openEdit(semester: Semester) {
        setEditingSemester(semester);
        setEditName(semester.name);
        setShowEditModal(true);
    }

    async function handleEditSemester() {
        if (!editingSemester || !editName.trim() || submitting) return;

        setSubmitting(true);
        try {
            const res = await semesterApi.update(editingSemester.id, { name: editName.trim() });
            if (res.success) {
                setShowEditModal(false);
                setEditingSemester(null);
                toast.success("学期名称已更新");
                void loadSemesters();
            } else {
                toast.error(res.error?.message ?? "更新失败");
            }
        } finally {
            setSubmitting(false);
        }
    }

    function deleteBlockers(semester: Semester) {
        if (semester.deleteBlockers) return semester.deleteBlockers;
        const fallback: string[] = [];
        if (semester.isCurrent === 1) fallback.push("当前学期");
        if (semester.classCount > 0) fallback.push(`${semester.classCount} 个班级`);
        return fallback;
    }

    async function handleDelete(semester: Semester) {
        if (deleteBlockers(semester).length > 0) return;

        const shouldDelete = await confirm({
            title: `删除学期「${semester.name}」`,
            description: "删除后该学期将从列表中移除，且无法恢复。",
            confirmLabel: "删除学期",
            tone: "destructive",
            fallbackFocusRef: createSemesterBtnRef,
        });
        if (!shouldDelete) {
            return;
        }

        const res = await semesterApi.delete(semester.id);
        if (res.success) {
            toast.success("学期已删除");
            void loadSemesters();
        } else {
            toast.error(res.error?.message ?? "删除失败");
        }
    }

    const formatDate = (dateStr: string) => {
        return new Date(dateStr).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
    };

    const summary = useMemo(() => {
        const total = semesters.length;
        const current = semesters.find((item) => item.isCurrent);
        const history = total - (current ? 1 : 0);
        const withClasses = semesters.filter((item) => item.classCount > 0).length;
        return {
            total,
            currentName: current?.name ?? "暂无",
            history,
            withClasses,
        };
    }, [semesters]);

    const hasFilters = Boolean(searchTerm.trim()) || statusFilter !== "all";

    const clearFilters = () => {
        setSearchTerm("");
        setStatusFilter("all");
    };

    const filteredSemesters = useMemo(() => {
        const keyword = searchTerm.trim().toLowerCase();
        return semesters.filter((semester) => {
            const matchesKeyword = !keyword || semester.name.toLowerCase().includes(keyword);
            const matchesStatus =
                statusFilter === "all" ||
                (statusFilter === "current" ? semester.isCurrent : !semester.isCurrent);
            return matchesKeyword && matchesStatus;
        });
    }, [semesters, searchTerm, statusFilter]);

    return (
        <div className="space-y-4">
            <PageHeader border={false}>
                <p className="text-label text-muted-foreground">维护教学学年学期档案，指定全平台默认活跃学期。</p>
                <Button ref={createSemesterBtnRef} type="button" className="shrink-0" data-testid="semester-create-open" onClick={openAddModal}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    创建学期
                </Button>
            </PageHeader>

            <Card variant="filled" className="gap-0 px-5 py-3">
                <dl aria-label="学期概览" className="grid grid-cols-4 divide-x divide-outline-variant">
                    <div className="space-y-0.5 pr-4">
                        <dt className="text-meta text-muted-foreground">学期总数</dt>
                        <dd className="text-subheading font-semibold tabular-nums text-foreground">
                            {loading || loadError ? "-" : summary.total}
                        </dd>
                    </div>
                    <div className="space-y-0.5 px-4">
                        <dt className="text-meta text-muted-foreground">当前学期</dt>
                        <dd className="truncate text-subheading font-semibold tabular-nums text-primary" title={summary.currentName}>
                            {loading || loadError ? "-" : summary.currentName}
                        </dd>
                    </div>
                    <div className="space-y-0.5 px-4">
                        <dt className="text-meta text-muted-foreground">历史学期</dt>
                        <dd className="text-subheading font-semibold tabular-nums text-foreground">
                            {loading || loadError ? "-" : summary.history}
                        </dd>
                    </div>
                    <div className="space-y-0.5 pl-4">
                        <dt className="text-meta text-muted-foreground">已建班学期</dt>
                        <dd className="text-subheading font-semibold tabular-nums text-tertiary">
                            {loading || loadError ? "-" : summary.withClasses}
                        </dd>
                    </div>
                </dl>
            </Card>

            <section aria-labelledby="semester-list-heading">
                <Card variant="elevated" className="gap-0 overflow-hidden py-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant px-4 py-3">
                        <div className="flex items-baseline gap-2.5">
                            <h2 id="semester-list-heading" className="text-body font-semibold text-foreground">学期列表</h2>
                            <span className="text-meta tabular-nums text-muted-foreground">
                                {loading || loadError ? "共 - 条数据" : `共 ${filteredSemesters.length} 条数据`}
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                                <Input
                                    placeholder="搜索学期名称..."
                                    aria-label="搜索学期名称"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="w-52 pl-9"
                                />
                            </div>
                            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as "all" | "current" | "history")}>
                                <SelectTrigger aria-label="按学期状态筛选" className="w-36">
                                    <SelectValue placeholder="状态筛选" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">全部状态</SelectItem>
                                    <SelectItem value="current">当前学期</SelectItem>
                                    <SelectItem value="history">历史学期</SelectItem>
                                </SelectContent>
                            </Select>
                            {hasFilters && (
                                <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                                    清除筛选
                                </Button>
                            )}
                        </div>
                    </div>

                    {loadError ? (
                        <div className="p-4">
                            <RequestError message={loadError} onRetry={() => void loadSemesters()} />
                        </div>
                    ) : loading ? (
                        <LoadingStatus className="py-12" iconClassName="text-muted-foreground" label="正在加载学期列表" />
                    ) : (
                        <Table aria-label="学期列表">
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-4 pr-3">学期名称</TableHead>
                                    <TableHead className="px-3">状态</TableHead>
                                    <TableHead className="px-3">班级数量</TableHead>
                                    <TableHead className="px-3">创建时间</TableHead>
                                    <TableHead className="pl-3 pr-4 text-right">操作</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredSemesters.map((semester) => {
                                    const isCurrentSemester = semester.isCurrent === 1;
                                    const blockers = deleteBlockers(semester);
                                    const blockerReason = formatSemesterDeleteBlockerTitle(blockers);
                                    const blockerId = `semester-delete-blocker-${semester.id}`;
                                    return (
                                        <TableRow
                                            key={semester.id}
                                            data-testid={`semester-row-${semester.id}`}
                                            data-state={isCurrentSemester ? "selected" : undefined}
                                        >
                                            <TableCell className={isCurrentSemester ? "pl-4 pr-3 font-semibold text-primary" : "pl-4 pr-3 font-medium text-foreground"}>
                                                {semester.name}
                                            </TableCell>
                                            <TableCell className="px-3">
                                                {isCurrentSemester ? (
                                                    <StatusBadge intent="primary" dot>当前学期</StatusBadge>
                                                ) : (
                                                    <StatusBadge intent="neutral">历史学期</StatusBadge>
                                                )}
                                            </TableCell>
                                            <TableCell className="px-3 tabular-nums text-foreground">
                                                <div className="flex items-center gap-1.5">
                                                    <School className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                                    <span className={semester.classCount > 0 ? "font-medium text-foreground" : "text-muted-foreground"}>
                                                        {semester.classCount}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-3 tabular-nums text-muted-foreground">{formatDate(semester.createdAt)}</TableCell>
                                            <TableCell className="py-2 pl-3 pr-4 text-right">
                                                <div className="flex flex-col items-end gap-0.5">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {!isCurrentSemester && (
                                                            <Button
                                                                type="button"
                                                                data-testid={`semester-set-current-${semester.id}`}
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={settingCurrentId !== null}
                                                                onClick={() => void handleSetCurrent(semester)}
                                                                className="h-8 px-2.5"
                                                            >
                                                                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                                                                设为当前
                                                            </Button>
                                                        )}
                                                        <Button
                                                            type="button"
                                                            data-testid={`semester-edit-open-${semester.id}`}
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => openEdit(semester)}
                                                            className="h-8 px-2"
                                                        >
                                                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                                            编辑
                                                        </Button>
                                                        <span
                                                            className="inline-flex"
                                                            title={blockerReason}
                                                        >
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                data-testid={`semester-delete-${semester.id}`}
                                                                aria-describedby={blockers.length > 0 ? blockerId : undefined}
                                                                onClick={() => void handleDelete(semester)}
                                                                className="h-8 px-2 text-destructive hover:bg-destructive-muted hover:text-destructive"
                                                                disabled={blockers.length > 0}
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                                                删除
                                                            </Button>
                                                        </span>
                                                    </div>
                                                    {blockers.length > 0 && (
                                                        <p id={blockerId} className="max-w-72 text-right text-meta text-muted-foreground whitespace-normal">
                                                            {blockerReason}
                                                        </p>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                                {filteredSemesters.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                                            <div className="flex flex-col items-center gap-2.5">
                                                <IconTile intent="primary">
                                                    <Search className="h-5 w-5" aria-hidden="true" />
                                                </IconTile>
                                                <p className="font-semibold text-foreground">
                                                    {hasFilters ? "未找到符合筛选条件的学期" : "暂无符合条件的数据"}
                                                </p>
                                                {hasFilters && (
                                                    <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                                                        清除筛选
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    )}
                </Card>
            </section>

            <Dialog open={showAddModal} onOpenChange={handleAddModalOpenChange}>
                <DialogContent showCloseButton={!submitting}>
                    <form onSubmit={(event) => { event.preventDefault(); void handleAddSemester(); }} className="space-y-4">
                        <DialogHeader>
                            <DialogTitle>创建学期</DialogTitle>
                            <DialogDescription>用于组织班级和教学任务，名称限 1–20 个字符。</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-1">
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="semesterName">学期名称</Label>
                                    <span className="text-meta tabular-nums text-muted-foreground">{newSemesterName.trim().length}/20</span>
                                </div>
                                <Input
                                    ref={addNameInputRef}
                                    id="semesterName"
                                    data-testid="semester-create-name"
                                    placeholder="例如：2026-2027-1"
                                    maxLength={20}
                                    disabled={submitting}
                                    value={newSemesterName}
                                    onChange={(e) => setNewSemesterName(e.target.value)}
                                />
                                <p className={newSemesterName.trim() && isRecommendedSemesterName(newSemesterName) ? "text-meta text-success" : "text-meta text-muted-foreground"}>
                                    {newSemesterName.trim() && isRecommendedSemesterName(newSemesterName)
                                        ? "✓ 符合推荐学年学期格式"
                                        : "建议格式：YYYY-YYYY-1 或 YYYY-YYYY-2（例如 2026-2027-1）"}
                                </p>
                            </div>
                            <div className="flex items-center justify-between rounded-surface bg-surface-container-low px-3.5 py-3">
                                <div className="space-y-0.5">
                                    <Label htmlFor="setAsCurrent" className="cursor-pointer text-body font-medium text-foreground">设为当前学期</Label>
                                    <p className="text-meta text-muted-foreground">创建后立即切换为默认教学学期</p>
                                </div>
                                <Switch
                                    id="setAsCurrent"
                                    disabled={submitting}
                                    checked={setAsCurrent}
                                    onCheckedChange={setSetAsCurrent}
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => handleAddModalOpenChange(false)} disabled={submitting}>
                                取消
                            </Button>
                            <Button type="submit" data-testid="semester-create-submit" disabled={submitting || !newSemesterName.trim()}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                                确认创建
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={showEditModal} onOpenChange={(open) => { if (!submitting) { setShowEditModal(open); if (!open) setEditingSemester(null); } }}>
                <DialogContent showCloseButton={!submitting}>
                    <form onSubmit={(event) => { event.preventDefault(); void handleEditSemester(); }} className="space-y-4">
                        <DialogHeader>
                            <DialogTitle>编辑学期</DialogTitle>
                            <DialogDescription>修改学期名称（1–20 个字符）。</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-1">
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="editSemesterName">学期名称</Label>
                                    <span className="text-meta tabular-nums text-muted-foreground">{editName.trim().length}/20</span>
                                </div>
                                <Input
                                    id="editSemesterName"
                                    data-testid="semester-edit-name"
                                    placeholder="例如：2026-2027-1"
                                    maxLength={20}
                                    disabled={submitting}
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                />
                            </div>
                            <p className="rounded-surface bg-surface-container-low px-3.5 py-2.5 text-meta text-muted-foreground">
                                建议格式：YYYY-YYYY-1 或 YYYY-YYYY-2（例如 2026-2027-1），修改名称不会改变已关联班级的归属关系。
                            </p>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => { setShowEditModal(false); setEditingSemester(null); }} disabled={submitting}>
                                取消
                            </Button>
                            <Button type="submit" data-testid="semester-edit-submit" disabled={submitting || !editName.trim()}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                                保存
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
            {dialog}
        </div>
    );
}
