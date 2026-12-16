import { toast } from "sonner";
import { MaterialThemeProvider } from "@/components/MaterialThemeProvider";
import { RouteErrorBoundary } from "@/components/PageErrorBoundary";
import { lazy, Suspense, useRef, useState } from "react";
import { BarChart3, BookOpen, ClipboardList, Download, KeyRound, LayoutDashboard, LogOut, PenLine, School } from "lucide-react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AppToaster } from "@/components/AppToaster";
import { LoadingStatus } from "@/components/LoadingStatus";
import { PasswordChangeDialog } from "@/components/PasswordChangeDialog";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { TEACHER_PASSWORD_POLICY } from "@/lib/password-policy";
import { usePasswordChange } from "@/hooks/usePasswordChange";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useWorkspaceAuth } from "@/hooks/useWorkspaceAuth";
import { RequestError } from "@/components/RequestError";
import { getTeacherDocumentTitle } from "@/lib/document-title";
import { authApi, type TeacherUser } from "./api-client";
import { Login } from "./pages/Login";
import { TeacherIdContext } from "./teacher-draft";

const ClassManagement = lazy(async () => ({ default: (await import("./pages/ClassManagement")).ClassManagement }));
const Dashboard = lazy(async () => ({ default: (await import("./pages/Dashboard")).Dashboard }));
const GradeExport = lazy(async () => ({ default: (await import("./pages/GradeExport")).GradeExport }));
const GradingDetail = lazy(async () => ({ default: (await import("./pages/GradingDetail")).GradingDetail }));
const GradingManagement = lazy(async () => ({ default: (await import("./pages/GradingManagement")).GradingManagement }));
const StudentManagement = lazy(async () => ({ default: (await import("./pages/StudentManagement")).StudentManagement }));
const TaskManagement = lazy(async () => ({ default: (await import("./pages/TaskManagement")).TaskManagement }));
const TaskProgressDetail = lazy(async () => ({ default: (await import("./pages/TaskProgressDetail")).TaskProgressDetail }));
const TopicManagement = lazy(async () => ({ default: (await import("./pages/TopicManagement")).TopicManagement }));

function RouteLoading() {
    return <LoadingStatus className="min-h-[60vh]" label="正在加载教师端页面" />;
}

const menu = [
    { path: "/", label: "教学概览", icon: LayoutDashboard },
    { path: "/class", label: "班级管理", icon: School },
    { path: "/topic", label: "实验模板", icon: BookOpen },
    { path: "/task", label: "实验任务", icon: ClipboardList },
    { path: "/grading", label: "作业批改", icon: PenLine },
    { path: "/export", label: "成绩分析与导出", icon: Download },
];

function TeacherWorkspace({
    user,
    onLogout,
}: {
    user: TeacherUser;
    onLogout: () => Promise<void>;
}) {
    const location = useLocation();
    const [passwordOpen, setPasswordOpen] = useState(false);
    const [logoutOpen, setLogoutOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const logoutPendingRef = useRef(false);
    const passwordTriggerRef = useRef<HTMLButtonElement>(null);
    const logoutTriggerRef = useRef<HTMLButtonElement>(null);
    const passwordChange = usePasswordChange({
        policy: TEACHER_PASSWORD_POLICY,
        forbiddenSubstrings: [user.employeeId],
        onSubmit: authApi.changePassword,
        onSuccess: () => {
            setPasswordOpen(false);
            toast.success("密码已更新");
        },
    });
    const normalizedPath = location.pathname !== "/" ? (location.pathname.replace(/\/+$/, "") || "/") : "/";
    const title = (() => {
        const exact = menu.find((item) => normalizedPath === item.path);
        if (exact) return exact.label;
        if (/^\/class\/[^/]+\/students$/.test(normalizedPath)) return "班级管理";
        if (/^\/task\/[^/]+\/progress$/.test(normalizedPath)) return "实验任务";
        if (/^\/grading\/[^/]+$/.test(normalizedPath)) return "作业批改";
        return "页面未找到";
    })();

    const handleLogout = async () => {
        if (logoutPendingRef.current) return;
        logoutPendingRef.current = true;
        setLoggingOut(true);
        try {
            await onLogout();
        } finally {
            logoutPendingRef.current = false;
            setLoggingOut(false);
            setLogoutOpen(false);
        }
    };

    return (
        <TeacherIdContext.Provider value={user.id}>
            <WorkspaceShell
                sidebarTitle="教师工作台"
                sidebarIcon={BarChart3}
                menuItems={menu}
                sidebarFooter={
                    <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9">
                            <AvatarFallback className="bg-navigation-active font-medium text-navigation-active-foreground">
                                {user.name.charAt(0)}
                            </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-label font-medium text-navigation-foreground">{user.name}</p>
                            <p className="truncate text-meta text-navigation-muted">{user.employeeId}</p>
                        </div>
                    </div>
                }
                pageTitle={title}
                pageSubtitle="商务统计虚拟仿真系统"
                headerActions={
                    <div className="flex shrink-0 items-center gap-2">
                        <Button
                            ref={passwordTriggerRef}
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label="修改密码"
                            onClick={() => {
                                passwordChange.reset();
                                setPasswordOpen(true);
                            }}
                        >
                            <KeyRound className="h-4 w-4" aria-hidden="true" />
                            修改密码
                        </Button>
                        <Button
                            ref={logoutTriggerRef}
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="退出登录"
                            disabled={loggingOut}
                            onClick={() => setLogoutOpen(true)}
                        >
                            <LogOut className="h-4 w-4" aria-hidden="true" />
                            退出登录
                        </Button>
                    </div>
                }
            >
                <RouteErrorBoundary><Suspense fallback={<RouteLoading />}><Routes>
                        <Route index element={<Dashboard />} />
                        <Route path="class" element={<ClassManagement />} />
                        <Route path="class/:classId/students" element={<StudentManagement />} />
                        <Route path="topic" element={<TopicManagement />} />
                        <Route path="task" element={<TaskManagement />} />
                        <Route path="task/:taskId/progress" element={<TaskProgressDetail />} />
                        <Route path="grading" element={<GradingManagement />} />
                        <Route path="grading/:submissionId" element={<GradingDetail />} />
                        <Route path="export" element={<GradeExport />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes></Suspense></RouteErrorBoundary>
            </WorkspaceShell>
            <PasswordChangeDialog
                open={passwordOpen}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) passwordChange.reset();
                    setPasswordOpen(nextOpen);
                }}
                fallbackFocusRef={passwordTriggerRef}
                title="修改密码"
                description="新密码须至少 8 位，包含字母、数字和特殊字符，且不能包含工号。"
                form={passwordChange.form}
                onFieldChange={passwordChange.setField}
                error={passwordChange.error}
                errorFields={passwordChange.errorFields}
                saving={passwordChange.saving}
                onSubmit={passwordChange.submit}
                submitLabel="保存"
                showPolicyHints={true}
                policyMinLength={TEACHER_PASSWORD_POLICY.minLength}
                rules={passwordChange.rules}
                forbiddenHintLabel="工号"
            />
            <AlertDialog
                open={logoutOpen}
                onOpenChange={(nextOpen) => {
                    if (!loggingOut) setLogoutOpen(nextOpen);
                }}
                fallbackFocusRef={logoutTriggerRef}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>确认退出登录？</AlertDialogTitle>
                        <AlertDialogDescription>
                            退出后需要重新登录才能继续管理班级、实验任务与作业批改。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel variant="outline" disabled={loggingOut}>取消</AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            disabled={loggingOut}
                            onClick={(event) => {
                                event.preventDefault();
                                void handleLogout();
                            }}
                        >
                            {loggingOut ? "退出中..." : "退出"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </TeacherIdContext.Provider>
    );
}

export function TeacherApp() {
    const location = useLocation();
    const { user, checking, error, retry } = useWorkspaceAuth(authApi.me);
    useDocumentTitle(getTeacherDocumentTitle(location.pathname));

    const content = checking
        ? <LoadingStatus className="min-h-screen bg-background" label="正在验证教师登录状态" />
        : error
            ? <main className="min-h-screen bg-background p-8"><RequestError message={error} onRetry={() => void retry()} /></main>
            : location.pathname === "/login"
                ? (user ? <Navigate to="/" replace /> : <Login />)
                : !user
                    ? <Navigate to="/login" replace />
                    : (
                        <TeacherWorkspace
                            user={user}
                            onLogout={async () => {
                                const response = await authApi.logout();
                                if (!response.success) { toast.error("尚未安全退出，请检查网络后重试。不要将设备交给他人。"); return; }
                            }}
                        />
                    );

    return (
        <MaterialThemeProvider portal="teacher">
            {content}
            <AppToaster />
        </MaterialThemeProvider>
    );
}

export default TeacherApp;
