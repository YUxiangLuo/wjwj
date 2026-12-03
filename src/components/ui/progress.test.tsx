import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

import { Progress, type ProgressIntent } from "@/components/ui/progress";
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

test("Progress uses deepened surface-container-high empty track and supports all semantic intents", () => {
    const intents: readonly ProgressIntent[] = [
        "primary",
        "success",
        "warning",
        "destructive",
        "tertiary",
        "auxiliary",
    ];

    const view = render(
        <div>
            <Progress aria-label="默认进度" value={0} />
            {intents.map((intent) => (
                <Progress key={intent} aria-label={`进度-${intent}`} value={64} intent={intent} />
            ))}
        </div>,
    );

    const defaultBar = view.getByRole("progressbar", { name: "默认进度" });
    expect(defaultBar.getAttribute("data-slot")).toBe("progress");
    expect(defaultBar.getAttribute("data-intent")).toBe("primary");
    expect(defaultBar.className).toContain("bg-surface-container-high");
    expect(defaultBar.className).not.toContain("bg-primary-muted");
    expect(defaultBar.className).toContain("[&_.MuiLinearProgress-bar]:bg-primary");
    expect(defaultBar.getAttribute("aria-valuenow")).toBe("0");

    for (const intent of intents) {
        const bar = view.getByRole("progressbar", { name: `进度-${intent}` });
        expect(bar.getAttribute("data-intent")).toBe(intent);
        expect(bar.className).toContain("bg-surface-container-high");
        expect(bar.className).toContain(`[&_.MuiLinearProgress-bar]:bg-${intent}`);
    }
});
