import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

test("Card implements MD3 3-card taxonomy (outlined default, elevated, filled) and semibold CardTitle", () => {
    const view = render(
        <div>
            <Card data-testid="card-default">
                <CardHeader>
                    <CardTitle>默认描边卡</CardTitle>
                    <CardDescription>平级结构内容</CardDescription>
                </CardHeader>
                <CardContent>主体内容</CardContent>
            </Card>
            <Card variant="elevated" interactive data-testid="card-elevated">
                <CardHeader>
                    <CardTitle>抬升焦点卡</CardTitle>
                </CardHeader>
            </Card>
            <Card variant="filled" data-testid="card-filled">
                <CardHeader>
                    <CardTitle>填充辅助卡</CardTitle>
                </CardHeader>
            </Card>
        </div>,
    );

    const outlined = view.getByTestId("card-default");
    const elevated = view.getByTestId("card-elevated");
    const filled = view.getByTestId("card-filled");

    expect(outlined.getAttribute("data-variant")).toBe("outlined");
    expect(outlined.className).toContain("bg-surface-container-lowest");
    expect(outlined.className).toContain("border-outline-variant");
    expect(outlined.className).toContain("shadow-none");

    expect(elevated.getAttribute("data-variant")).toBe("elevated");
    expect(elevated.className).toContain("bg-surface-container-lowest");
    expect(elevated.className).toContain("border-outline-variant");
    expect(elevated.className).toContain("shadow-surface");
    expect(elevated.className).toContain("hover:shadow-surface-hover");
    expect(elevated.className).toContain("hover:border-primary-border");

    expect(filled.getAttribute("data-variant")).toBe("filled");
    expect(filled.className).toContain("bg-surface-container");
    expect(filled.className).toContain("border-transparent");
    expect(filled.className).toContain("shadow-none");

    const titles = view.container.querySelectorAll('[data-slot="card-title"]');
    expect(titles).toHaveLength(3);
    for (const title of titles) {
        expect(title.className).toContain("font-semibold");
    }
});
