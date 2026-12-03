import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { AlertTriangle, BarChart3, CheckCircle2, Clock } from "lucide-react";
import { MemoryRouter } from "react-router-dom";

import { KpiStatCard, type KpiStatIntent } from "@/components/KpiStatCard";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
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

test("KpiStatCard activates all semantic intents cleanly without rainbow IconTile clutter and lifts interactive links", async () => {
    const view = render(
        <MemoryRouter>
            <div className="grid grid-cols-4 gap-3">
                <KpiStatCard
                    label="在册教师"
                    value={18}
                    icon={BarChart3}
                    intent="neutral"
                    to="/teacher"
                    hint="维护账号"
                    testId="kpi-neutral"
                />
                <KpiStatCard
                    label="当前教学学期"
                    value="2026-2027-1"
                    icon={Clock}
                    intent="primary"
                    to="/semester"
                    hint="切换学期"
                    testId="kpi-primary"
                />
                <KpiStatCard
                    label="待批改作业"
                    value={4}
                    icon={AlertTriangle}
                    intent="warning"
                    to="/grading"
                    hint="优先处理"
                    testId="kpi-warning"
                />
                <KpiStatCard
                    label="废卷预警"
                    value="52%"
                    icon={AlertTriangle}
                    intent="destructive"
                    testId="kpi-destructive"
                />
                <KpiStatCard
                    label="已完成课题"
                    value={9}
                    icon={CheckCircle2}
                    intent="success"
                    testId="kpi-success"
                />
                <KpiStatCard
                    label="抽样指标"
                    value={3}
                    icon={BarChart3}
                    intent="tertiary"
                    testId="kpi-tertiary"
                />
                <KpiStatCard
                    label="平均得分"
                    value="88.5"
                    icon={BarChart3}
                    intent="auxiliary"
                    testId="kpi-auxiliary"
                />
                <KpiStatCard
                    label="参考样本"
                    value={240}
                    icon={BarChart3}
                    intent="info"
                    testId="kpi-info"
                />
            </div>
        </MemoryRouter>,
    );

    const cardsByIntent = new Map<KpiStatIntent, HTMLElement>();
    for (const card of view.container.querySelectorAll<HTMLElement>('[data-slot="kpi-stat-card"]')) {
        cardsByIntent.set(card.getAttribute("data-intent") as KpiStatIntent, card);
    }

    // All cards use Level-1 elevation and never sink to hover:bg-muted
    for (const card of cardsByIntent.values()) {
        expect(card.className).toContain("shadow-surface");
        expect(card.className).not.toContain("hover:bg-muted");
    }

    // Neutral card stays crisp elevated white without top accent bar
    const neutralCard = cardsByIntent.get("neutral")!;
    expect(neutralCard.className).toContain("bg-surface-container-lowest");
    expect(neutralCard.className).toContain("hover:border-primary-border");
    expect(neutralCard.className).toContain("hover:shadow-surface-hover");
    expect(neutralCard.className).toContain("transition-shadow");
    expect(neutralCard.querySelector('[data-slot="kpi-accent-bar"]')).toBeNull();

    // Non-urgent semantic intents keep crisp elevated white surface + 3px top semantic accent bar
    const elevatedWhiteIntents: readonly KpiStatIntent[] = ["primary", "success", "info", "auxiliary", "tertiary"];
    for (const intent of elevatedWhiteIntents) {
        const card = cardsByIntent.get(intent)!;
        expect(card.className).toContain("bg-surface-container-lowest");
        const bar = card.querySelector('[data-slot="kpi-accent-bar"]');
        expect(bar).not.toBeNull();
        expect(bar?.className).toContain("h-[3px]");
        expect(bar?.className).toContain(`bg-${intent}`);
    }

    // Urgent warning & destructive intents use subtle tonal surface + semantic value emphasis
    const warningCard = cardsByIntent.get("warning")!;
    expect(warningCard.className).toContain("bg-warning-muted");
    expect(warningCard.className).toContain("border-warning-border");
    expect(warningCard.className).toContain("hover:shadow-surface-hover");
    expect(view.getByTestId("kpi-warning").className).toContain("text-warning");

    const destructiveCard = cardsByIntent.get("destructive")!;
    expect(destructiveCard.className).toContain("bg-destructive-muted");
    expect(destructiveCard.className).toContain("border-destructive-border");
    expect(view.getByTestId("kpi-destructive").className).toContain("text-destructive");

    // Short numeric values use text-display font-semibold tabular-nums; long text uses text-subheading font-semibold
    const shortVal = view.getByTestId("kpi-neutral");
    expect(shortVal.className).toContain("text-display");
    expect(shortVal.className).toContain("font-semibold");
    expect(shortVal.className).toContain("tabular-nums");

    const longVal = view.getByTestId("kpi-primary");
    expect(longVal.className).toContain("text-subheading");
    expect(longVal.className).toContain("font-semibold");

    expect(await getAccessibilityViolations(view.container)).toEqual([]);
});
