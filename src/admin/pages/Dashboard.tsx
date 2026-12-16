import { useEffect, useState } from "react";
import { AlertCircle, Calendar, CheckCircle2, Clock, GraduationCap, RefreshCw, School, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { KpiStatCard, type KpiStatIntent } from "@/components/KpiStatCard";
import { LoadingStatus } from "@/components/LoadingStatus";
import { RichTextContent } from "@/components/RichTextContent";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminPlatformOverviewCharts } from "@/components/charts/PortalAnalyticsCharts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireApiData, useAsyncLoad } from "@/hooks/useAsyncLoad";
import { formatDateDisplay } from "@/utils/format";
import { ANNOUNCEMENT_SCOPE_INTENT, ANNOUNCEMENT_SCOPE_LABELS } from "../announcement-scope";
import { announcementApi, statsApi, type Announcement, type Stats } from "../api-client";

export function Dashboard() {
    const [stats, setStats] = useState<Stats | null>(null);
    const [announcements, setAnnouncements] = useState<Announcement[] | null>(null);
    const { loading, error: loadError, run } = useAsyncLoad("首页数据加载失败");

    const loadDashboard = async () => {
        return run(async () => {
            const [statsResponse, announcementsResponse] = await Promise.all([
                statsApi.getStats(),
                announcementApi.list(),
            ]);
            return {
                stats: requireApiData(statsResponse, "统计数据加载失败"),
                announcements: requireApiData(announcementsResponse, "公告加载失败"),
            };
        }, (data) => {
            setStats(data.stats);
            setAnnouncements(data.announcements.filter((item) => item.status === 1).slice(0, 5));
        });
    };

    useEffect(() => {
        void loadDashboard();
    }, []);

    const cards: Array<{
        key: string;
        label: string;
        value: string | number | null;
        icon: typeof Calendar;
        intent: KpiStatIntent;
        to: string;
        hint: string;
    }> = [
        { key: "semester", label: "当前教学学期", value: stats ? stats.currentSemester || "未设置" : null, icon: Calendar, intent: "primary", to: "/semester", hint: "切换活跃学期" },
        { key: "teachers", label: "在册授课教师", value: stats?.teacherCount ?? null, icon: Users, intent: "tertiary", to: "/teacher", hint: "全平台累计教师" },
        { key: "classes", label: "实验教学班级", value: stats?.classCount ?? null, icon: School, intent: "auxiliary", to: "/class", hint: "全平台累计班级" },
        { key: "students", label: "注册实训学生", value: stats?.studentCount ?? null, icon: GraduationCap, intent: "info", to: "/student", hint: "全平台累计学生" },
    ];

    return (
        <div className="space-y-3.5" aria-busy={loading}>
            {loading && <span className="sr-only" role="status">正在加载管理员首页数据</span>}
            {loadError && (
                <div role="alert" className="flex items-center justify-between gap-4 rounded-surface border border-destructive-border bg-destructive-muted px-4 py-3 text-destructive">
                    <div className="flex min-w-0 items-center gap-3">
                        <AlertCircle aria-hidden="true" className="h-5 w-5 shrink-0" />
                        <p className="text-label">{loadError}</p>
                    </div>
                    <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void loadDashboard()}>
                        <RefreshCw aria-hidden="true" className={loading ? "animate-spin" : undefined} />
                        重新加载
                    </Button>
                </div>
            )}

            <section aria-label="管理概览" className="grid grid-cols-4 gap-3.5">
                {cards.map(({ key, label, value, icon, intent, to, hint }) => (
                    <KpiStatCard
                        key={key}
                        label={label}
                        value={value === null ? (loading ? null : "—") : value}
                        loading={value === null && loading}
                        icon={icon}
                        intent={intent}
                        to={to}
                        hint={hint}
                        testId={`admin-dashboard-stat-${key}`}
                        className="py-3"
                    />
                ))}
            </section>

            {stats !== null && (
                <section
                    aria-label="平台批改队列状态"
                    data-testid="admin-dashboard-governance-status"
                    data-status={stats.pendingItems > 0 ? "pending" : "clear"}
                    className={
                        stats.pendingItems > 0
                            ? "flex items-center justify-between gap-3 rounded-surface border border-warning-border bg-warning-muted px-4 py-2 text-warning"
                            : "flex items-center justify-between gap-3 rounded-surface border border-success-border bg-success-muted px-4 py-2 text-success"
                    }
                >
                    <div className="flex min-w-0 items-center gap-2.5">
                        {stats.pendingItems > 0 ? (
                            <Clock aria-hidden="true" className="h-4 w-4 shrink-0 text-warning" />
                        ) : (
                            <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-success" />
                        )}
                        <span className="text-label font-semibold text-foreground">全平台批改队列</span>
                        <span
                            className={
                                stats.pendingItems > 0
                                    ? "text-label font-semibold tabular-nums text-warning"
                                    : "text-label font-semibold tabular-nums text-success"
                            }
                        >
                            全平台待批改提交 {stats.pendingItems} 份
                        </span>
                    </div>
                    <span className="shrink-0 text-meta text-muted-foreground">
                        {stats.pendingItems > 0 ? "请提醒相关授课教师及时完成评分" : "当前全平台实验提交已全部批改"}
                    </span>
                </section>
            )}

            <section aria-labelledby="admin-recent-announcements-heading">
                <Card variant="elevated" className="gap-0 overflow-hidden py-0">
                    <div className="flex items-center justify-between gap-4 border-b border-outline-variant px-5 py-3">
                        <h2 id="admin-recent-announcements-heading" className="text-subheading font-semibold text-foreground">
                            最近平台公告
                        </h2>
                        <Button asChild variant="outline" size="sm">
                            <Link to="/announcement">管理公告</Link>
                        </Button>
                    </div>
                    <div data-testid="admin-dashboard-announcements" className="divide-y divide-outline-variant">
                        {announcements === null
                            ? loading
                                ? <LoadingStatus label="正在加载最近公告" showLabel className="px-5 py-6 text-label text-muted-foreground" />
                                : <p className="px-5 py-6 text-center text-label text-muted-foreground">公告数据暂不可用，请重试</p>
                            : announcements.length
                                ? announcements.map((item) => (
                                    <article key={item.id} className="px-5 py-3.5 transition-colors hover:bg-surface-container-low">
                                        <div className="flex items-center justify-between gap-4">
                                            <h3 className="min-w-0 truncate text-body font-semibold text-foreground">{item.title}</h3>
                                            <div className="flex shrink-0 items-center gap-2 text-meta text-muted-foreground">
                                                <StatusBadge intent={ANNOUNCEMENT_SCOPE_INTENT[item.targetScope]}>
                                                    {ANNOUNCEMENT_SCOPE_LABELS[item.targetScope]}
                                                </StatusBadge>
                                                <time className="tabular-nums">{formatDateDisplay(item.createdAt, "-")}</time>
                                            </div>
                                        </div>
                                        <RichTextContent html={item.content} className="mt-1 line-clamp-2 text-label text-muted-foreground" />
                                    </article>
                                ))
                                : <p className="px-5 py-6 text-center text-label text-muted-foreground">暂无已发布公告</p>}
                    </div>
                </Card>
            </section>

            {!loading && !loadError && stats !== null && (
                <AdminPlatformOverviewCharts stats={stats} />
            )}
        </div>
    );
}
