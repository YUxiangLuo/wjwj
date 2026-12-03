import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";
const bootstrap = installDomGlobals();
const { render, cleanup, fireEvent, waitFor, act } = await import("@testing-library/react");
mock.module("@/components/ui/select", () => ({
    Select: ({ children, value, onValueChange, disabled }: { children: ReactNode; value: string; onValueChange: (value: string) => void; disabled: boolean }) => <select aria-label="CSV 文件编码" value={value} disabled={disabled} onChange={e => onValueChange(e.target.value)}>{children}</select>,
    SelectTrigger: () => null, SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
    SelectItem: ({ children, value }: { children: ReactNode; value: string }) => <option value={value}>{children}</option>,
}));
const { CsvFileReviewDialog } = await import("./CsvFileReviewDialog");
const { StudentImportDialog } = await import("@/teacher/components/StudentImportDialog");
bootstrap.restore();
let restore: () => void;
beforeEach(() => { restore = installDomGlobals().restore; });
afterEach(async () => { cleanup(); await new Promise(resolve => setTimeout(resolve, 0)); restore(); });
const ambiguous = () => new File(["studentId,name\n000001,", Buffer.from("c2acc3af", "hex"), "\n"], "roster.csv");

test("ambiguous GBK requires review; changing encoding updates text before confirmation and persists BOM", async () => {
    const confirm = mock((_file: File) => {});
    const view = render(<CsvFileReviewDialog file={ambiguous()} onConfirm={confirm} onCancel={() => {}} />);
    await view.findByText("¬ï");
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.change(view.getByRole("combobox"), { target: { value: "gb18030" } });
    expect((view.getByTestId("csv-review-confirm") as HTMLButtonElement).disabled).toBe(true);
    await view.findByText("卢茂");
    fireEvent.click(view.getByTestId("csv-review-confirm"));
    fireEvent.click(view.getByTestId("csv-review-confirm"));
    expect(confirm).toHaveBeenCalledTimes(1);
    const file = confirm.mock.calls[0]![0];
    expect(file.name).toBe("roster.csv");
    const bytes = new Uint8Array(await file.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([239, 187, 191]);
    expect(new TextDecoder().decode(bytes)).toBe("studentId,name\n000001,卢茂\n");
});

test("truncated UTF-8 is an error, not an automatic GB18030 preview", async () => {
    const confirm = mock(() => {});
    const view = render(<CsvFileReviewDialog file={new File(["id,name\n001,", Buffer.from("e5bc", "hex"), "\n"], "broken.csv")} onConfirm={confirm} onCancel={() => {}} />);
    await view.findByRole("alert");
    expect(view.queryByText("寮")).toBeNull();
    expect((view.getByTestId("csv-review-confirm") as HTMLButtonElement).disabled).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
});

test("BOM fixes the encoding; UTF-16 preview is confirmed as UTF-8", async () => {
    const confirm = mock((_file: File) => {});
    const view = render(<CsvFileReviewDialog file={new File([Buffer.from("\uFEFFid,name\n001,张三\n", "utf16le")], "roster.csv")} onConfirm={confirm} onCancel={() => {}} />);
    await view.findByText("张三");
    expect((view.getByRole("combobox") as HTMLSelectElement).disabled).toBe(true);
    fireEvent.click(view.getByTestId("csv-review-confirm"));
    expect(new TextDecoder().decode(await confirm.mock.calls[0]![0].arrayBuffer())).toBe("id,name\n001,张三\n");
});

for (const content of ['id,name\n001,"unterminated', 'id,name,name\n001,甲,乙', 'id,name\n']) {
    test(`invalid CSV cannot be confirmed: ${JSON.stringify(content)}`, async () => {
        const view = render(<CsvFileReviewDialog file={new File([content], "roster.csv")} onConfirm={() => {}} onCancel={() => {}} />);
        await view.findByRole("alert");
        expect((view.getByTestId("csv-review-confirm") as HTMLButtonElement).disabled).toBe(true);
    });
}

test("a late file read cannot overwrite a newer file preview", async () => {
    let finish!: (buffer: ArrayBuffer) => void;
    const old = new File(["old"], "old.csv");
    const read = mock(() => new Promise<ArrayBuffer>(resolve => { finish = resolve; }));
    Object.defineProperty(old, "arrayBuffer", { value: read });
    const confirm = mock((_file: File) => {});
    const view = render(<CsvFileReviewDialog file={old} onConfirm={confirm} onCancel={() => {}} />);
    await waitFor(() => expect(read).toHaveBeenCalled());
    view.rerender(<CsvFileReviewDialog file={new File(["id,name\n001,新文件"], "new.csv")} onConfirm={confirm} onCancel={() => {}} />);
    await view.findByText("新文件");
    await act(async () => { finish(new TextEncoder().encode("id,name\n001,旧文件").buffer); await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(view.queryByText("旧文件")).toBeNull();
    fireEvent.click(view.getByTestId("csv-review-confirm"));
    expect(confirm.mock.calls[0]![0].name).toBe("new.csv");
});

test("roster CSV selection and cancellation never make an unreviewed file importable", async () => {
    const change = mock((_file: File | null) => {});
    const importRows = mock(() => {});
    const view = render(<StudentImportDialog open onOpenChange={() => {}} importFile={null} onImportFileChange={change} importing={false} importResult={null} onDownloadTemplate={() => {}} onDownloadErrors={() => {}} onImport={importRows} />);
    fireEvent.change(view.getByTestId("teacher-student-import-file"), { target: { files: [ambiguous()] } });
    await view.findByText("¬ï");
    expect(change.mock.calls.every(([file]) => file === null)).toBe(true);
    expect(importRows).not.toHaveBeenCalled();
    fireEvent.click(view.getAllByRole("button", { name: "取消" }).at(-1)!);
    await waitFor(() => expect(view.queryByTestId("csv-file-review")).toBeNull());
    expect(change.mock.calls.every(([file]) => file === null)).toBe(true);
});

test("a confirmed roster shows one selected-file state and keeps a reselect action", () => {
    const file = new File(["studentId,name\n001,张三\n"], "roster.csv");
    const view = render(<StudentImportDialog open onOpenChange={() => {}} importFile={file} onImportFileChange={() => {}} importing={false} importResult={null} onDownloadTemplate={() => {}} onDownloadErrors={() => {}} onImport={() => {}} />);
    const input = view.getByTestId("teacher-student-import-file") as HTMLInputElement;
    const click = mock(() => {});
    input.click = click;

    expect(input.className).toContain("hidden");
    expect(view.getByText("已选择：roster.csv")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "重新选择文件" }));
    expect(click).toHaveBeenCalledTimes(1);
});

test("BOM-less GBK decode failure guides users to switch the encoding selector above", async () => {
    const gbkBytes = new File(["studentId,name\n001,", Buffer.from("d5c5c8fd", "hex"), "\n"], "roster_gbk.csv");
    const view = render(<CsvFileReviewDialog file={gbkBytes} onConfirm={() => {}} onCancel={() => {}} />);
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toContain("GBK / GB18030");
    expect(alert.textContent).toContain("上方");

    fireEvent.change(view.getByRole("combobox"), { target: { value: "gb18030" } });
    await view.findByText("张三");
    const region = view.getByRole("region", { name: "CSV 内容预览，可横向和纵向滚动" });
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(region.className).toContain("focus-visible:ring-2");
    for (const th of region.querySelectorAll("th")) {
        expect(th.getAttribute("scope")).toBe("col");
    }
});

test("StudentImportDialog pins its footer and exposes keyboard-focusable error and skipped scroll regions", async () => {
    const view = render(
        <StudentImportDialog
            open
            onOpenChange={() => {}}
            importFile={new File(["studentId,name\n001,张三\n"], "roster_mixed.csv")}
            onImportFileChange={() => {}}
            importing={false}
            importResult={{
                successCount: 5,
                skippedCount: 2,
                failureCount: 6,
                errors: Array.from({ length: 6 }, (_, i) => ({ row: i + 2, reason: `学号格式无效 ${i + 1}` })),
                skipped: [
                    { row: 8, reason: "学号已存在：S001" },
                    { row: 9, reason: "学号已存在：S002" },
                ],
            }}
            onDownloadTemplate={() => {}}
            onDownloadErrors={() => {}}
            onImport={() => {}}
        />,
    );

    const dialog = view.getByRole("dialog");
    expect(dialog.className).toContain("flex-col");
    expect(dialog.className).toContain("overflow-hidden");
    expect(dialog.className).toContain("max-h-[85vh]");

    const footer = dialog.querySelector('[data-slot="dialog-footer"]')!;
    expect(footer.className).toContain("shrink-0");
    expect(footer.className).toContain("border-t");

    const errorList = view.getByTestId("teacher-student-import-errors-list");
    expect(errorList.getAttribute("role")).toBe("region");
    expect(errorList.getAttribute("tabindex")).toBe("0");
    expect(errorList.getAttribute("aria-label")).toBe("导入错误明细列表");
    expect(errorList.className).toContain("focus-visible:ring-2");

    const skippedList = view.getByTestId("teacher-student-import-skipped-list");
    expect(skippedList.getAttribute("role")).toBe("region");
    expect(skippedList.getAttribute("tabindex")).toBe("0");
    expect(skippedList.getAttribute("aria-label")).toBe("已存在跳过明细列表");
    expect(skippedList.className).toContain("focus-visible:ring-2");

    expect(await getAccessibilityViolations(dialog)).toEqual([]);
});
