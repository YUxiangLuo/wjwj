const SYSTEM_NAME = "商务统计虚拟仿真系统";

function title(page: string, area: string) {
    return `${page} - ${SYSTEM_NAME} - ${area}`;
}

function normalizePath(pathname: string): string {
    if (!pathname || pathname === "/") return "/";
    return pathname.replace(/\/+$/, "") || "/";
}

export function getStudentDocumentTitle(pathname: string) {
    const normalized = normalizePath(pathname);
    if (normalized === "/") return title("任务大厅", "学生端");
    if (normalized === "/login") return title("学生登录", "学生端");
    if (normalized === "/profile") return title("个人信息", "学生端");
    if (/^\/task\/[^/]+\/experiment$/.test(normalized)) return title("实验过程", "学生端");
    if (/^\/task\/[^/]+\/preview$/.test(normalized)) return title("提交预览", "学生端");
    if (/^\/task\/[^/]+\/result$/.test(normalized)) return title("实验结果", "学生端");
    if (/^\/task\/[^/]+$/.test(normalized)) return title("课题详情", "学生端");
    return title("页面未找到", "学生端");
}

export function getTeacherDocumentTitle(pathname: string) {
    const normalized = normalizePath(pathname);
    if (normalized === "/") return title("教学概览", "教师端");
    if (normalized === "/login") return title("教师登录", "教师端");
    if (/^\/class\/[^/]+\/students$/.test(normalized)) return title("班级学生", "教师端");
    if (/^\/task\/[^/]+\/progress$/.test(normalized)) return title("任务进度", "教师端");
    if (/^\/grading\/[^/]+$/.test(normalized)) return title("批改详情", "教师端");
    if (normalized === "/class") return title("班级管理", "教师端");
    if (normalized === "/topic") return title("实验模板", "教师端");
    if (normalized === "/task") return title("实验任务", "教师端");
    if (normalized === "/grading") return title("作业批改", "教师端");
    if (normalized === "/export") return title("成绩分析与导出", "教师端");
    return title("页面未找到", "教师端");
}

export function getAdminDocumentTitle(pathname: string) {
    const normalized = normalizePath(pathname);
    if (normalized === "/") return title("首页概览", "管理后台");
    if (normalized === "/login") return title("管理员登录", "管理后台");
    if (normalized === "/semester") return title("学期管理", "管理后台");
    if (normalized === "/teacher") return title("教师管理", "管理后台");
    if (normalized === "/class") return title("班级管理", "管理后台");
    if (normalized === "/student") return title("学生管理", "管理后台");
    if (normalized === "/announcement") return title("公告管理", "管理后台");
    return title("页面未找到", "管理后台");
}
