import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { BarChart3 } from "lucide-react";

import { IconTile } from "@/components/IconTile";
import { StatusBadge } from "@/components/StatusBadge";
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

test("StatusBadge supports optional semantic dot, AAA text-auxiliary-strong, and tertiary intent", () => {
    const view = render(
        <div>
            <StatusBadge intent="success" dot>当前学期</StatusBadge>
            <StatusBadge intent="auxiliary">方法论跃迁</StatusBadge>
            <StatusBadge intent="tertiary" dot>分析真值</StatusBadge>
            <StatusBadge intent="neutral">历史学期</StatusBadge>
        </div>,
    );

    const chips = view.container.querySelectorAll<HTMLElement>('[data-slot="badge"]');
    expect(chips).toHaveLength(4);

    const [successChip, auxiliaryChip, tertiaryChip, neutralChip] = chips;
    expect(successChip?.getAttribute("data-intent")).toBe("success");
    const successDot = successChip?.querySelector('[data-slot="status-badge-dot"]');
    expect(successDot).not.toBeNull();
    expect(successDot?.className).toContain("h-1.5");
    expect(successDot?.className).toContain("w-1.5");
    expect(successDot?.className).toContain("bg-success");
    expect(successDot?.getAttribute("aria-hidden")).toBe("true");

    expect(auxiliaryChip?.className).toContain("text-auxiliary-strong");
    expect(auxiliaryChip?.className).toContain("bg-auxiliary-muted");
    expect(auxiliaryChip?.querySelector('[data-slot="status-badge-dot"]')).toBeNull();

    expect(tertiaryChip?.getAttribute("data-intent")).toBe("tertiary");
    expect(tertiaryChip?.className).toContain("bg-tertiary-muted");
    expect(tertiaryChip?.className).toContain("text-tertiary");
    expect(tertiaryChip?.className).toContain("border-tertiary-border");
    expect(tertiaryChip?.querySelector('[data-slot="status-badge-dot"]')?.className).toContain("bg-tertiary");

    expect(neutralChip?.getAttribute("data-intent")).toBe("neutral");
    expect(neutralChip?.querySelector('[data-slot="status-badge-dot"]')).toBeNull();
});

test("IconTile uses AAA text-auxiliary-strong and supports tertiary intent", () => {
    const view = render(
        <div>
            <IconTile data-testid="tile-aux" intent="auxiliary">
                <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </IconTile>
            <IconTile data-testid="tile-ter" intent="tertiary">
                <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </IconTile>
        </div>,
    );

    expect(view.getByTestId("tile-aux").className).toContain("text-auxiliary-strong");
    expect(view.getByTestId("tile-ter").className).toContain("bg-tertiary-muted");
    expect(view.getByTestId("tile-ter").className).toContain("text-tertiary");
});
