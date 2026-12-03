import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { BarChart3, Users } from "lucide-react";
import { MemoryRouter } from "react-router-dom";

import { AuthLoginScreen } from "@/components/AuthLoginScreen";
import { PageHeader } from "@/components/PageHeader";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { installDomGlobals } from "@/test-utils/dom";

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/").restore;
});

afterEach(() => {
    cleanup();
    restoreDom?.();
    restoreDom = null;
});

test("WorkspaceShell, WorkspaceSidebar, and PageHeader establish L-shaped tonal chrome and semibold hierarchy", () => {
    const view = render(
        <MemoryRouter initialEntries={["/"]}>
            <WorkspaceShell
                sidebarTitle="教师工作台"
                sidebarIcon={BarChart3}
                menuItems={[
                    { path: "/", label: "教学概览", icon: BarChart3 },
                    { path: "/class", label: "班级管理", icon: Users },
                ]}
                sidebarFooter={<div>张岚</div>}
                pageTitle="教学概览"
                pageSubtitle="商务统计虚拟仿真系统"
                headerActions={<button type="button">退出登录</button>}
            >
                <PageHeader data-testid="section-header">
                    <h1>页面主标题</h1>
                </PageHeader>
            </WorkspaceShell>
        </MemoryRouter>,
    );

    const banner = view.getByRole("banner");
    const main = view.getByRole("main");
    expect(main.contains(banner)).toBe(false);
    expect(banner.className).toContain("bg-navigation");
    expect(banner.className).toContain("border-navigation-border");

    const topbarHeading = banner.querySelector("h1");
    expect(topbarHeading?.className).toContain("font-semibold");

    const brandEmblem = view.container.querySelector('[data-slot="sidebar-brand-emblem"]');
    expect(brandEmblem?.className).toContain("bg-primary-container");
    expect(brandEmblem?.className).toContain("text-primary-container-foreground");

    const activeNav = view.getByRole("link", { name: "教学概览" });
    expect(activeNav.getAttribute("aria-current")).toBe("page");
    expect(activeNav.className).toContain("workspace-nav-link");
    expect(activeNav.className).toContain("[&[aria-current=page]]:font-semibold");
    expect(activeNav.className).toContain("[&[aria-current=page]]:bg-navigation-active");

    const pageHeader = view.getByTestId("section-header");
    expect(pageHeader.className).toContain("[&_h1]:font-semibold");
    expect(pageHeader.className).toContain("[&_h2]:font-semibold");
});

test("AuthLoginScreen renders floating overlay card, 4px portal accent rule, tonal role pill, semibold title, and preserves 200% zoom hook", async () => {
    const view = render(
        <AuthLoginScreen
            portal="admin"
            heading="管理员登录"
            description="使用管理员用户名和密码登录"
            accountLabel="用户名"
            accountPlaceholder="请输入用户名"
            resetHint="忘记密码？请通过服务器运维命令重置"
            username="admin"
            password=""
            loading={false}
            error={null}
            alternateLinks={[
                { href: "/teacher/login", label: "教师登录" },
                { href: "/student/login", label: "学生登录" },
            ]}
            onUsernameChange={() => undefined}
            onPasswordChange={() => undefined}
            onSubmit={(event) => event.preventDefault()}
        />,
    );

    const main = view.getByRole("main");
    expect(main.hasAttribute("data-auth-login-screen")).toBe(true);
    expect(main.getAttribute("data-portal")).toBe("admin");
    expect(main.className).toContain("bg-surface-container");

    const paper = view.container.querySelector(".MuiPaper-root") as HTMLElement;
    expect(paper.className).toContain("shadow-floating");
    expect(paper.className).toContain("rounded-overlay");
    expect(paper.className).toContain("bg-surface-container-lowest");

    const accentRule = view.container.querySelector('[data-slot="portal-accent-rule"]') as HTMLElement;
    expect(accentRule).not.toBeNull();
    expect(accentRule.className).toContain("h-1");
    expect(accentRule.className).toContain("bg-primary");

    const rolePill = view.container.querySelector('[data-slot="portal-role-pill"]') as HTMLElement;
    expect(rolePill.textContent).toBe("系统管理端");
    expect(rolePill.className).toContain("bg-primary-container");
    expect(rolePill.className).toContain("text-primary-container-foreground");

    const title = view.getByRole("heading", { name: "管理员登录" });
    expect(title.className).toContain("font-semibold");

    const authSource = await Bun.file("src/components/AuthLoginScreen.tsx").text();
    expect(authSource).toContain("border-info-border bg-info-muted");
});
