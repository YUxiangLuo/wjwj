import { IconTile } from "@/components/IconTile";
import { RequestError } from "@/components/RequestError";
import { PageHeader } from "@/components/PageHeader";
import { requireApiData, useAsyncLoad } from "@/hooks/useAsyncLoad";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingStatus } from "@/components/LoadingStatus";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { teacherApi, type Teacher } from "../api-client";

export function TeacherManagement() {
    const [rows, setRows] = useState<Teacher[]>([]);
    const { loading, error: loadError, run } = useAsyncLoad("教师列表加载失败");
    const [search, setSearch] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");
    const [editing, setEditing] = useState<Teacher | null>(null);
    const [creating, setCreating] = useState(false);
    const [form, setForm] = useState({ employeeId: "", name: "" });
    const [saving, setSaving] = useState(false);
    const { confirm, dialog } = useConfirmDialog();
    const createTeacherBtnRef = useRef<HTMLButtonElement>(null);
    const pending = useRef(false);
    const resetPending = useRef(false);
    const [resetting, setResetting] = useState(false);
    const mounted = useRef(true);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const resetPassword = async (teacher: Teacher) => {
        if (resetPending.current) return;
        resetPending.current = true;
        setResetting(true);
        try {
            if (!await confirm({
                title: "重置教师密码？",
                description: `将把 ${teacher.name}（${teacher.employeeId}）的密码重置为工号，原密码将失效，全部登录会话将失效，教师需要重新登录。`,
                confirmLabel: "确认重置",
                tone: "destructive",
                fallbackFocusRef: createTeacherBtnRef,
            }) || !mounted.current) return;
            const response = await teacherApi.resetPassword(teacher.id);
            if (!mounted.current) return;
            if (response.success) toast.success("密码已重置为工号");
            else toast.error(response.error?.message ?? "重置失败，请重试");
        } catch {
            if (mounted.current) toast.error("重置失败，请重试");
        } finally {
            resetPending.current = false;
            if (mounted.current) setResetting(false);
        }
    };

    const closeEditor = () => {
        if (pending.current) return;
        setCreating(false);
        setEditing(null);
        setForm({ employeeId: "", name: "" });
    };

    function deleteBlockers(row: Teacher) {
        if (row.deleteBlockers) return row.deleteBlockers;
        const fallback: string[] = [];
        if (row.classCount > 0) fallback.push(`${row.classCount} 个班级`);
        if ((row.topicCount ?? 0) > 0) fallback.push(`${row.topicCount} 个实验模板`);
        return fallback;
    }

    async function handleDelete(row: Teacher) {
        if (deleteBlockers(row).length > 0) return;
        const shouldDelete = await confirm({
            title: `删除教师「${row.name}」`,
            description: `将永久删除工号 ${row.employeeId} 的账号与全部登录会话，保留该教师作为操作者的审计记录。此操作不可恢复。`,
            confirmLabel: "永久删除",
            tone: "destructive",
            fallbackFocusRef: createTeacherBtnRef,
        });
        if (!shouldDelete) return;
        const response = await teacherApi.delete(row.id);
        if (response.success) {
            toast.success("教师已删除");
            void load(appliedSearch);
        } else {
            toast.error(response.error?.message ?? "删除失败");
        }
    }

    const load = async (keyword = appliedSearch) => {
        const normalized = keyword.trim();
        setAppliedSearch(normalized);
        return run(async () => requireApiData(await teacherApi.list(normalized || undefined), "教师列表加载失败"), setRows);
    };

    useEffect(() => {
        void load("");
    }, []);

    const applySearch = () => {
        void load(search);
    };

    const clearSearch = () => {
        setSearch("");
        void load("");
    };

    const save = async () => {
        if (pending.current) return;
        pending.current = true;
        setSaving(true);
        try {
            const response = editing
                ? await teacherApi.update(editing.id, { name: form.name.trim() })
                : await teacherApi.create({ employeeId: form.employeeId.trim(), name: form.name.trim() });
            if (!mounted.current) return;
            if (!response.success) {
                toast.error(response.error?.message ?? "保存失败");
                return;
            }
            setEditing(null);
            setCreating(false);
            setForm({ employeeId: "", name: "" });
            if (!editing) {
                toast.success("教师已创建，初始密码与工号相同");
            } else {
                toast.success("保存成功");
            }
            void load(appliedSearch);
        } finally {
            pending.current = false;
            if (mounted.current) setSaving(false);
        }
    };

    const summary = useMemo(() => {
        const total = rows.length;
        const classTotal = rows.reduce((sum, item) => sum + item.classCount, 0);
        const topicTotal = rows.reduce((sum, item) => sum + (item.topicCount ?? 0), 0);
        return { total, classTotal, topicTotal };
    }, [rows]);

    const formatDate = (dateStr: string) => {
        const parsed = new Date(dateStr);
        return Number.isNaN(parsed.getTime()) ? "-" : parsed.toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
    };

    return (
        <div className="space-y-4">
            <PageHeader border={false}>
                <p className="text-label text-muted-foreground">新建及重置后的登录密码默认与教师工号相同，教师登录后可自行修改密码。</p>
                <Button ref={createTeacherBtnRef} type="button" className="shrink-0" onClick={() => { setEditing(null); setCreating(true); setForm({ employeeId: "", name: "" }); }}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    新增教师
                </Button>
            </PageHeader>

            <Card variant="filled" className="gap-0 px-5 py-3">
                <dl aria-label="教师概览" className="grid grid-cols-3 divide-x divide-outline-variant">
                    <div className="space-y-0.5 pr-4">
                        <dt className="text-meta text-muted-foreground">{appliedSearch ? "当前匹配教师" : "在册教师"}</dt>
                        <dd className="text-subheading font-semibold tabular-nums text-foreground">
                            {loading || loadError ? "-" : summary.total}
                        </dd>
                    </div>
                    <div className="space-y-0.5 px-4">
                        <dt className="text-meta text-muted-foreground">关联教学班级</dt>
                        <dd className="text-subheading font-semibold tabular-nums text-tertiary">
                            {loading || loadError ? "-" : summary.classTotal}
                        </dd>
                    </div>
                    <div className="space-y-0.5 pl-4">
                        <dt className="text-meta text-muted-foreground">创建实验模板</dt>
                        <dd className="text-subheading font-semibold tabular-nums text-auxiliary-strong">
                            {loading || loadError ? "-" : summary.topicTotal}
                        </dd>
                    </div>
                </dl>
            </Card>

            <section aria-labelledby="teacher-list-heading">
                <Card variant="elevated" className="gap-0 overflow-hidden py-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant px-4 py-3">
                        <div className="flex items-baseline gap-2.5">
                            <h2 id="teacher-list-heading" className="text-body font-semibold text-foreground">教师列表</h2>
                            <span className="text-meta tabular-nums text-muted-foreground">
                                {loading || loadError ? "共 - 位教师" : `共 ${rows.length} 位教师`}
                            </span>
                        </div>
                        <form
                            role="search"
                            className="flex flex-wrap items-center gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                applySearch();
                            }}
                        >
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                                <Input
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="搜索工号或姓名"
                                    aria-label="搜索教师工号或姓名"
                                    className="w-52 pl-9"
                                />
                            </div>
                            <Button type="submit" variant="secondary">
                                <Search className="h-4 w-4" aria-hidden="true" />
                                搜索
                            </Button>
                            {appliedSearch && (
                                <Button type="button" variant="ghost" size="sm" onClick={clearSearch}>
                                    清除筛选
                                </Button>
                            )}
                        </form>
                    </div>

                    {loadError ? (
                        <div className="p-4">
                            <RequestError message={loadError} onRetry={() => void load(appliedSearch)} />
                        </div>
                    ) : loading ? (
                        <LoadingStatus className="py-12" label="正在加载教师列表" />
                    ) : (
                        <Table aria-label="教师列表">
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-4 pr-3">教师</TableHead>
                                    <TableHead className="px-3">班级数</TableHead>
                                    <TableHead className="px-3">实验模板</TableHead>
                                    <TableHead className="px-3">创建时间</TableHead>
                                    <TableHead className="pl-3 pr-4 text-right">操作</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={5} className="py-12 text-center">
                                            <div className="flex flex-col items-center gap-2.5 text-muted-foreground">
                                                <IconTile intent="primary">
                                                    <Search className="h-5 w-5" aria-hidden="true" />
                                                </IconTile>
                                                <p className="font-semibold text-foreground">
                                                    {appliedSearch ? `未找到与“${appliedSearch}”匹配的教师` : "暂无教师数据"}
                                                </p>
                                                {appliedSearch && (
                                                    <Button type="button" variant="outline" size="sm" onClick={clearSearch}>
                                                        清除筛选
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : rows.map((row) => {
                                    const blockers = deleteBlockers(row);
                                    const blockerReason = blockers.length > 0 ? `该教师仍有 ${blockers.join("、")}，无法删除` : "删除教师";
                                    const blockerId = `teacher-delete-blocker-${row.id}`;
                                    const topicCount = row.topicCount ?? 0;
                                    return (
                                        <TableRow key={row.id}>
                                            <TableCell className="py-2.5 pl-4 pr-3 whitespace-normal">
                                                <div className="font-semibold text-foreground">{row.name}</div>
                                                <div className="font-mono text-meta tabular-nums text-muted-foreground">{row.employeeId}</div>
                                            </TableCell>
                                            <TableCell className="px-3 tabular-nums">
                                                <span
                                                    className={
                                                        row.classCount > 0
                                                            ? "inline-flex min-w-8 items-center justify-center rounded-control bg-primary-muted px-2 py-0.5 font-semibold text-primary"
                                                            : "inline-flex min-w-8 items-center justify-center rounded-control bg-surface-container-low px-2 py-0.5 text-muted-foreground"
                                                    }
                                                >
                                                    {row.classCount}
                                                </span>
                                            </TableCell>
                                            <TableCell className="px-3 tabular-nums">
                                                <span
                                                    className={
                                                        topicCount > 0
                                                            ? "inline-flex min-w-8 items-center justify-center rounded-control bg-tertiary-muted px-2 py-0.5 font-semibold text-tertiary"
                                                            : "inline-flex min-w-8 items-center justify-center rounded-control bg-surface-container-low px-2 py-0.5 text-muted-foreground"
                                                    }
                                                >
                                                    {topicCount}
                                                </span>
                                            </TableCell>
                                            <TableCell className="px-3 tabular-nums text-muted-foreground">{formatDate(row.createdAt)}</TableCell>
                                            <TableCell className="py-2 pl-3 pr-4 text-right">
                                                <div className="flex flex-col items-end gap-0.5">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-8 px-2"
                                                            onClick={() => {
                                                                setCreating(false);
                                                                setEditing(row);
                                                                setForm({ employeeId: row.employeeId, name: row.name });
                                                            }}
                                                        >
                                                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />编辑
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-8 px-2"
                                                            disabled={resetting}
                                                            onClick={() => void resetPassword(row)}
                                                        >
                                                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />重置密码
                                                        </Button>
                                                        <span
                                                            className="inline-flex"
                                                            title={blockerReason}
                                                        >
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                className="h-8 px-2 text-destructive hover:bg-destructive-muted hover:text-destructive"
                                                                data-testid={`admin-teacher-delete-${row.id}`}
                                                                aria-describedby={blockers.length > 0 ? blockerId : undefined}
                                                                disabled={blockers.length > 0}
                                                                onClick={() => void handleDelete(row)}
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />删除
                                                            </Button>
                                                        </span>
                                                    </div>
                                                    {blockers.length > 0 && (
                                                        <p id={blockerId} className="max-w-80 text-right text-meta text-muted-foreground whitespace-normal">
                                                            {blockerReason}
                                                        </p>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    )}
                </Card>
            </section>

            <Dialog open={creating || editing !== null} onOpenChange={(open) => { if (!open) closeEditor(); }}>
                <DialogContent showCloseButton={!saving}>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (!saving && form.name.trim() && (editing || form.employeeId.trim())) {
                                void save();
                            }
                        }}
                    >
                        <DialogHeader>
                            <DialogTitle>{editing ? "编辑教师" : "新增教师"}</DialogTitle>
                            <DialogDescription>
                                {editing
                                    ? "修改教师姓名。工号作为登录凭证标识，创建后不可变更。"
                                    : "填写工号和姓名以创建教师账号，创建后初始密码与工号相同。"}
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-1">
                            <div className="space-y-2">
                                <Label htmlFor="admin-teacher-employee-id">工号</Label>
                                <Input
                                    id="admin-teacher-employee-id"
                                    placeholder="例如：T004"
                                    maxLength={50}
                                    value={form.employeeId}
                                    disabled={saving || !!editing}
                                    onChange={(event) => setForm({ ...form, employeeId: event.target.value })}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="admin-teacher-name">姓名</Label>
                                <Input
                                    id="admin-teacher-name"
                                    placeholder="请输入教师姓名"
                                    maxLength={100}
                                    disabled={saving}
                                    value={form.name}
                                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                                />
                            </div>
                            <p className="rounded-surface bg-surface-container-low px-3.5 py-2.5 text-meta text-muted-foreground">
                                {editing
                                    ? "如需重置教师登录凭证，请在教师列表操作列点击「重置密码」。"
                                    : "新建教师账号默认密码与工号一致，教师首次登录后可在工作台顶栏修改密码。"}
                            </p>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" disabled={saving} onClick={closeEditor}>取消</Button>
                            <Button
                                type="submit"
                                aria-busy={saving}
                                disabled={saving || !form.name.trim() || (!editing && !form.employeeId.trim())}
                            >
                                {saving ? "保存中..." : "保存"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
            {dialog}
        </div>
    );
}
