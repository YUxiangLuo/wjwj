import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, ChevronLeft, ChevronRight, RotateCcw, Search, Users } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { IconTile } from "@/components/IconTile";
import { LoadingStatus } from "@/components/LoadingStatus";
import { PageHeader } from "@/components/PageHeader";
import { RequestError } from "@/components/RequestError";
import { StatusBadge, type StatusBadgeIntent } from "@/components/StatusBadge";
import { requireApiData, useAsyncLoad } from "@/hooks/useAsyncLoad";
import { formatDateTimeDisplay } from "@/utils/format";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    classApi,
    studentApi,
    type Class,
    type Student,
    type StudentExperiment,
} from "../api-client";

const PAGE_SIZE = 20;

const experimentStatusIntent: Record<StudentExperiment["status"], StatusBadgeIntent> = {
    in_progress: "primary",
    submitted: "info",
    graded: "success",
    rejected: "destructive",
};

export function StudentManagement() {
    const location = useLocation();
    const navigate = useNavigate();
    const { confirm, dialog } = useConfirmDialog();
    const resetPending = useRef(false);
    const [resetting, setResetting] = useState(false);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const mounted = useRef(true);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const resetPassword = async (student: Student) => {
        if (resetPending.current) return;
        resetPending.current = true;
        setResetting(true);
        try {
            if (!await confirm({
                title: "重置学生密码？",
                description: `将把 ${student.name}（${student.studentId}）的密码重置为学号，原密码将失效，全部登录会话将失效，学生需要重新登录。`,
                confirmLabel: "确认重置",
                tone: "destructive",
                fallbackFocusRef: searchInputRef,
            }) || !mounted.current) return;
            const response = await studentApi.resetPassword(student.id);
            if (!mounted.current) return;
            if (response.success) toast.success("密码已重置为学号");
            else toast.error(response.error?.message ?? "重置失败，请重试");
        } catch {
            if (mounted.current) toast.error("重置失败，请重试");
        } finally {
            resetPending.current = false;
            if (mounted.current) setResetting(false);
        }
    };

    const requestedClassId = useMemo(() => {
        const value = new URLSearchParams(location.search).get("classId");
        return value && /^[1-9]\d*$/.test(value) ? value : "all";
    }, [location.search]);

    const [students, setStudents] = useState<Student[]>([]);
    const [classes, setClasses] = useState<Class[]>([]);
    const [classId, setClassId] = useState(requestedClassId);
    const [search, setSearch] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const { loading, error: loadError, run: runList } = useAsyncLoad("学生列表加载失败");
    const [selected, setSelected] = useState<Student | null>(null);
    const [experiments, setExperiments] = useState<StudentExperiment[]>([]);
    const { loading: experimentsLoading, error: experimentsError, run: runExperiments, cancel: cancelExperiments } = useAsyncLoad("实验记录加载失败");

    const load = async ({
        nextClassId = classId,
        nextSearch = appliedSearch,
        nextPage = page,
    }: {
        nextClassId?: string;
        nextSearch?: string;
        nextPage?: number;
    } = {}) => {
        setPage(nextPage);
        return runList(
            async () => {
                const [studentsResponse, classesResponse] = await Promise.all([
                    studentApi.listPaged({
                        classId: nextClassId,
                        search: nextSearch || undefined,
                        page: nextPage,
                        pageSize: PAGE_SIZE,
                    }),
                    classApi.list(),
                ]);
                return {
                    data: requireApiData(studentsResponse, "学生列表加载失败"),
                    classes: requireApiData(classesResponse, "班级选项加载失败"),
                };
            },
            ({ data, classes: nextClasses }) => {
                setClasses(nextClasses);
                setStudents(data.items);
                setTotal(data.total);
                setPage(data.page);
            },
        );
    };

    useEffect(() => {
        setClassId(requestedClassId);
    }, [requestedClassId]);

    useEffect(() => {
        void load({ nextClassId: classId, nextPage: 1 });
    }, [classId]);

    const filtered = students;
    const selectedClassName = classes.find((item) => String(item.id) === classId)?.name;
    const isUnknownSelectedClass = classId !== "all" && !selectedClassName;
    const effectiveClassLabel = classId === "all"
        ? "全部班级"
        : (selectedClassName ?? `未知班级 (#${classId})`);
    const hasFilters = classId !== "all" || Boolean(appliedSearch);
    const completedOnPage = useMemo(
        () => students.filter((item) => item.progress >= 100).length,
        [students],
    );

    const applySearch = () => {
        const nextSearch = search.trim();
        setAppliedSearch(nextSearch);
        void load({ nextSearch, nextPage: 1 });
    };

    const setClassFilter = (nextClassId: string) => {
        setClassId(nextClassId);
        const params = new URLSearchParams(location.search);
        if (nextClassId === "all") params.delete("classId");
        else params.set("classId", nextClassId);
        navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
    };

    const clearFilters = () => {
        setSearch("");
        setAppliedSearch("");
        setClassFilter("all");
        void load({ nextClassId: "all", nextSearch: "", nextPage: 1 });
    };

    const openExperiments = async (item: Student) => {
        setSelected(item);
        setExperiments([]);
        await runExperiments(
            async () => requireApiData(await studentApi.getExperiments(item.id), "实验记录加载失败"),
            setExperiments,
        );
    };

    return (
        <div className="space-y-4">
            <PageHeader border={false}>
                <p className="text-label text-muted-foreground">
                    跨班级查看学生名册与五阶段实验进度，支持重置登录密码；班级学生导入与调班由授课教师在教师端维护。
                </p>
            </PageHeader>

            <Card variant="filled" className="gap-0 px-5 py-3">
                <dl aria-label="学生概览" className="grid grid-cols-3 divide-x divide-outline-variant">
                    <div className="space-y-0.5 pr-4">
                        <dt className="text-meta text-muted-foreground">当前范围学生</dt>
                        <dd className="text-subheading font-semibold tabular-nums text-foreground">
                            {loading || loadError ? "-" : total}
                        </dd>
                    </div>
                    <div className="space-y-0.5 px-4">
                        <dt className="text-meta text-muted-foreground">当前筛选班级</dt>
                        <dd className="truncate text-subheading font-semibold text-primary" title={effectiveClassLabel}>
                            {loading || loadError ? "-" : effectiveClassLabel}
                        </dd>
                    </div>
                    <div className="space-y-0.5 pl-4">
                        <dt className="text-meta text-muted-foreground">本页已完成</dt>
                        <dd
                            className={
                                completedOnPage > 0
                                    ? "text-subheading font-semibold tabular-nums text-success"
                                    : "text-subheading font-semibold tabular-nums text-foreground"
                            }
                        >
                            {loading || loadError ? "-" : completedOnPage}
                        </dd>
                    </div>
                </dl>
            </Card>

            <section aria-labelledby="student-roster-heading">
                <Card variant="elevated" className="gap-0 overflow-hidden py-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant px-4 py-3">
                        <div className="flex items-baseline gap-2.5">
                            <h2 id="student-roster-heading" className="text-body font-semibold text-foreground">学生名册</h2>
                            <span className="text-meta tabular-nums text-muted-foreground">
                                {loading || loadError
                                    ? "共 - 名学生"
                                    : `${effectiveClassLabel} · 共 ${total} 名学生`}
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <form
                                role="search"
                                className="flex flex-wrap items-center gap-2"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    applySearch();
                                }}
                            >
                                <div className="relative w-52">
                                    <Label htmlFor="admin-student-search" className="sr-only">搜索学号或姓名</Label>
                                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                                    <Input
                                        ref={searchInputRef}
                                        id="admin-student-search"
                                        value={search}
                                        onChange={(event) => setSearch(event.target.value)}
                                        placeholder="搜索学号或姓名"
                                        className="pl-9"
                                    />
                                </div>
                                <Button type="submit" variant="secondary">
                                    <Search className="h-4 w-4" aria-hidden="true" />
                                    搜索
                                </Button>
                            </form>
                            <Select value={classId} onValueChange={setClassFilter}>
                                <SelectTrigger aria-label="按班级筛选学生" className="w-44">
                                    <SelectValue placeholder="选择班级" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">全部班级</SelectItem>
                                    {isUnknownSelectedClass && (
                                        <SelectItem value={classId}>{effectiveClassLabel}</SelectItem>
                                    )}
                                    {classes.map((item) => (
                                        <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {hasFilters && (
                                <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>清除筛选</Button>
                            )}
                        </div>
                    </div>

                    {loadError ? (
                        <div className="p-4">
                            <RequestError message={loadError} onRetry={() => void load()} />
                        </div>
                    ) : loading ? (
                        <LoadingStatus className="py-12" label="正在加载学生列表" />
                    ) : (
                        <Table aria-label="学生列表">
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-4 pr-3">学生</TableHead>
                                    <TableHead className="px-3">班级</TableHead>
                                    <TableHead className="px-3">实验进度</TableHead>
                                    <TableHead className="pl-3 pr-4 text-right">操作</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filtered.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={4} className="py-12 text-center">
                                            <div className="flex flex-col items-center gap-2.5 text-muted-foreground">
                                                <IconTile intent="primary">
                                                    <Users className="h-5 w-5" aria-hidden="true" />
                                                </IconTile>
                                                <div>
                                                    <p className="font-semibold text-foreground">
                                                        {selectedClassName && !appliedSearch
                                                            ? `${selectedClassName}暂无学生`
                                                            : hasFilters
                                                                ? "没有符合当前条件的学生"
                                                                : "暂无学生"}
                                                    </p>
                                                    <p className="mt-1 text-label text-muted-foreground">
                                                        {hasFilters
                                                            ? "请更改搜索关键词或切换班级筛选。"
                                                            : "教师在班级内导入或添加学生后将显示在此处。"}
                                                    </p>
                                                </div>
                                                {hasFilters && (
                                                    <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                                                        清除筛选
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : filtered.map((item) => {
                                    const isComplete = item.progress >= 100;
                                    return (
                                        <TableRow key={item.id}>
                                            <TableCell className="py-2.5 pl-4 pr-3 whitespace-normal">
                                                <div className="font-semibold text-foreground">{item.name}</div>
                                                <div className="font-mono text-meta tabular-nums text-muted-foreground">{item.studentId}</div>
                                            </TableCell>
                                            <TableCell className="px-3 py-2.5 whitespace-normal">{item.className ?? "-"}</TableCell>
                                            <TableCell className="px-3 py-2.5">
                                                <div className="flex items-center gap-2">
                                                    <Progress
                                                        aria-label={`${item.name}实验进度`}
                                                        value={item.progress}
                                                        intent={isComplete ? "success" : "primary"}
                                                        className="w-24"
                                                    />
                                                    <span
                                                        aria-hidden="true"
                                                        className={
                                                            isComplete
                                                                ? "w-11 text-meta font-semibold tabular-nums text-success"
                                                                : item.progress > 0
                                                                    ? "w-11 text-meta font-medium tabular-nums text-foreground"
                                                                    : "w-11 text-meta tabular-nums text-muted-foreground"
                                                        }
                                                    >
                                                        {item.progress}%
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="py-2 pl-3 pr-4 text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-8 px-2.5"
                                                        onClick={() => void openExperiments(item)}
                                                    >
                                                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />实验
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 px-2"
                                                        disabled={resetting}
                                                        onClick={() => void resetPassword(item)}
                                                    >
                                                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />重置密码
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    )}

                    {!loading && !loadError && total > 0 && (
                        <div className="flex items-center justify-between border-t border-outline-variant bg-surface-container-lowest px-4 py-3" data-testid="student-list-pagination">
                            <p className="text-meta tabular-nums text-muted-foreground">
                                共 {total} 人 · 第 {page} / {Math.max(1, Math.ceil(total / PAGE_SIZE))} 页
                            </p>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={page <= 1}
                                    onClick={() => void load({ nextPage: page - 1 })}
                                    aria-label="上一页"
                                    data-testid="student-list-prev-page"
                                >
                                    <ChevronLeft className="h-4 w-4" />
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={page >= Math.ceil(total / PAGE_SIZE)}
                                    onClick={() => void load({ nextPage: page + 1 })}
                                    aria-label="下一页"
                                    data-testid="student-list-next-page"
                                >
                                    <ChevronRight className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                    )}
                </Card>
            </section>

            {dialog}
            <Dialog
                open={selected !== null}
                fallbackFocusRef={searchInputRef}
                onOpenChange={(open) => {
                    if (!open) { cancelExperiments(); setSelected(null); }
                }}
            >
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>{selected?.name} 的实验记录</DialogTitle>
                        <DialogDescription>
                            查看该学生各项实验的阶段、进度、状态与成绩明细。
                        </DialogDescription>
                    </DialogHeader>
                    {selected && (
                        <dl className="grid grid-cols-3 gap-3 rounded-surface bg-surface-container px-4 py-3">
                            <div>
                                <dt className="text-meta text-muted-foreground">学号</dt>
                                <dd className="font-mono text-label font-semibold text-foreground">{selected.studentId}</dd>
                            </div>
                            <div>
                                <dt className="text-meta text-muted-foreground">所属班级</dt>
                                <dd className="truncate text-label font-semibold text-foreground">{selected.className ?? "未分班"}</dd>
                            </div>
                            <div>
                                <dt className="text-meta text-muted-foreground">整体完成度</dt>
                                <dd
                                    className={
                                        selected.progress >= 100
                                            ? "text-label font-semibold tabular-nums text-success"
                                            : "text-label font-semibold tabular-nums text-foreground"
                                    }
                                >
                                    {selected.progress}%
                                </dd>
                            </div>
                        </dl>
                    )}
                    <Card variant="outlined" className="gap-0 overflow-hidden py-0">
                        <Table aria-label="该学生的实验记录">
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="px-3">任务</TableHead>
                                    <TableHead className="px-3">阶段</TableHead>
                                    <TableHead className="px-3">状态</TableHead>
                                    <TableHead className="px-3">进度</TableHead>
                                    <TableHead className="px-3">成绩</TableHead>
                                    <TableHead className="px-3">最后更新</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {experiments.map((item) => {
                                    const badgeIntent = experimentStatusIntent[item.status] ?? "neutral";
                                    return (
                                        <TableRow key={item.id}>
                                            <TableCell className="min-w-[11rem] px-3 whitespace-normal break-words font-semibold text-foreground">{item.taskName ?? "未命名任务"}</TableCell>
                                            <TableCell className="px-3 tabular-nums">第 {item.currentStage} / 5 阶段</TableCell>
                                            <TableCell className="px-3">
                                                <StatusBadge intent={badgeIntent} dot>{item.statusText ?? "进行中"}</StatusBadge>
                                            </TableCell>
                                            <TableCell className={item.progress >= 100 ? "px-3 font-semibold tabular-nums text-success" : "px-3 tabular-nums"}>
                                                {item.progress}%
                                            </TableCell>
                                            <TableCell className="px-3 tabular-nums">{item.score ?? "-"}</TableCell>
                                            <TableCell className="px-3 text-meta tabular-nums text-muted-foreground">
                                                {formatDateTimeDisplay(item.lastUpdate, "-")}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                                {!experiments.length && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                                            {experimentsLoading ? "正在加载实验记录…" : experimentsError ?? "暂无实验记录"}
                                            {!experimentsLoading && experimentsError && selected && (
                                                <div className="mt-3">
                                                    <Button type="button" variant="outline" size="sm" onClick={() => void openExperiments(selected)}>重试加载实验记录</Button>
                                                </div>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </Card>
                </DialogContent>
            </Dialog>
        </div>
    );
}
