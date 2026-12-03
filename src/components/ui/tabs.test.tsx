import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

test("TabsList defaults to underline variant with semibold primary-muted active wash and bottom indicator", () => {
    const view = render(
        <Tabs defaultValue="design">
            <TabsList aria-label="阶段切换">
                <TabsTrigger value="design">问卷设计</TabsTrigger>
                <TabsTrigger value="analysis">统计分析</TabsTrigger>
            </TabsList>
            <TabsContent value="design">设计内容</TabsContent>
            <TabsContent value="analysis">分析内容</TabsContent>
        </Tabs>,
    );

    const tablist = view.getByRole("tablist", { name: "阶段切换" });
    expect(tablist.getAttribute("data-variant")).toBe("underline");

    const designTab = view.getByRole("tab", { name: "问卷设计" });
    const analysisTab = view.getByRole("tab", { name: "统计分析" });
    expect(designTab.getAttribute("data-state")).toBe("active");
    expect(designTab.className).toContain("data-[state=active]:font-semibold");
    expect(designTab.className).toContain("data-[state=active]:bg-primary-muted");
    expect(designTab.querySelector('[data-slot="tabs-indicator"]')).not.toBeNull();
    expect(analysisTab.querySelector('[data-slot="tabs-indicator"]')).toBeNull();

    fireEvent.click(analysisTab);
    expect(analysisTab.getAttribute("data-state")).toBe("active");
    expect(analysisTab.querySelector('[data-slot="tabs-indicator"]')).not.toBeNull();
    expect(view.getByText("分析内容")).toBeTruthy();
});

test("TabsList segmented variant renders MD3 pill bar with elevated white active pill and no underline bar", () => {
    const view = render(
        <Tabs defaultValue="all">
            <TabsList variant="segmented" aria-label="视图筛选">
                <TabsTrigger value="all">全部课题</TabsTrigger>
                <TabsTrigger value="pending">待批改</TabsTrigger>
            </TabsList>
            <TabsContent value="all">全部列表</TabsContent>
            <TabsContent value="pending">待批改列表</TabsContent>
        </Tabs>,
    );

    const tablist = view.getByRole("tablist", { name: "视图筛选" });
    expect(tablist.getAttribute("data-variant")).toBe("segmented");
    expect(tablist.className).toContain("bg-surface-container");
    expect(tablist.className).toContain("rounded-pill");
    expect(tablist.className).toContain("p-1");

    const allTab = view.getByRole("tab", { name: "全部课题" });
    expect(allTab.getAttribute("data-variant")).toBe("segmented");
    expect(allTab.className).toContain("rounded-pill");
    expect(allTab.className).toContain("data-[state=active]:bg-surface-container-lowest");
    expect(allTab.className).toContain("data-[state=active]:shadow-surface");
    expect(allTab.className).toContain("data-[state=active]:font-semibold");
    expect(allTab.className).toContain("data-[state=active]:text-foreground");
    expect(allTab.querySelector('[data-slot="tabs-indicator"]')).toBeNull();
});
