import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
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

test("Table applies MD3 tonal header, semibold column heads with scope=col, body-only row hover, and distinct selected tint", () => {
    const view = render(
        <Table>
            <TableHeader>
                <TableRow data-testid="header-row">
                    <TableHead>实验课题</TableHead>
                    <TableHead>状态</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                <TableRow data-testid="body-row">
                    <TableCell>现制茶饮定价调研</TableCell>
                    <TableCell>进行中</TableCell>
                </TableRow>
                <TableRow data-testid="selected-row" data-state="selected">
                    <TableCell>校园便利店消费调研</TableCell>
                    <TableCell>已选中</TableCell>
                </TableRow>
            </TableBody>
        </Table>,
    );

    const header = view.container.querySelector('[data-slot="table-header"]') as HTMLElement;
    expect(header.className).toContain("bg-surface-container");

    const columnHeaders = view.getAllByRole("columnheader");
    expect(columnHeaders).toHaveLength(2);
    for (const th of columnHeaders) {
        expect(th.getAttribute("scope")).toBe("col");
        expect(th.className).toContain("font-semibold");
        expect(th.className).toContain("text-foreground");
    }

    const headerRow = view.getByTestId("header-row");
    expect(headerRow.className).not.toContain("hover:bg-surface-container-low");

    const bodyRow = view.getByTestId("body-row");
    expect(bodyRow.className).toContain("hover:bg-surface-container-low");
    expect(bodyRow.className).toContain("transition-colors");
    expect(bodyRow.className).toContain("data-[state=selected]:bg-primary-muted");

    const selectedRow = view.getByTestId("selected-row");
    expect(selectedRow.getAttribute("data-state")).toBe("selected");
    expect(selectedRow.className).toContain("data-[state=selected]:bg-primary-muted");
});
