import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { useState } from "react";
import { installDomGlobals } from "@/test-utils/dom";

let restoreDom: (() => void) | null = null;

afterEach(async () => {
    cleanup();
    // Unmounting an open dialog schedules focus restoration on the next frame.
    await new Promise<number>(requestAnimationFrame);
    restoreDom?.();
    restoreDom = null;
});

test("controlled dialogs restore focus to their external opener", async () => {
    const dom = installDomGlobals("http://localhost/");
    restoreDom = dom.restore;
    const { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } = await import(`./dialog?focus=${crypto.randomUUID()}`);

    function ControlledDialogWithoutRadixTrigger() {
        const [open, setOpen] = useState(false);
        return (
            <>
                <button type="button" onClick={() => setOpen(true)}>打开测试弹窗</button>
                <Dialog open={open} onOpenChange={setOpen}>
                    <DialogContent>
                        <DialogTitle>测试弹窗</DialogTitle>
                        <DialogDescription>用于验证关闭后的焦点恢复。</DialogDescription>
                        <DialogClose>完成并关闭</DialogClose>
                    </DialogContent>
                </Dialog>
            </>
        );
    }

    const view = render(<ControlledDialogWithoutRadixTrigger />);
    const opener = view.getByRole("button", { name: "打开测试弹窗" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = view.getByRole("dialog");
    expect(dialog.className).toContain("max-h-[calc(100vh-2rem)]");
    expect(dialog.className).toContain("overflow-y-auto");
    const close = await view.findByRole("button", { name: "完成并关闭" });
    expect(document.activeElement).not.toBe(opener);
    fireEvent.click(close);

    await waitFor(() => expect(document.activeElement).toBe(opener));
});

test("DialogContent prefers autofocus and visible form inputs over preceding generic buttons while skipping hidden inputs", async () => {
    const dom = installDomGlobals("http://localhost/");
    restoreDom = dom.restore;
    const { Dialog, DialogContent, DialogDescription, DialogTitle } = await import(`./dialog?autofocus=${crypto.randomUUID()}`);

    const view = render(
        <Dialog open>
            <DialogContent>
                <DialogTitle>修改密码</DialogTitle>
                <DialogDescription>验证输入框优先获取初始焦点。</DialogDescription>
                <button type="button">显示密码</button>
                <input type="hidden" value="csrf" />
                <input type="file" className="hidden" aria-label="隐藏上传" />
                <input aria-label="当前密码" />
                <button type="button">保存</button>
            </DialogContent>
        </Dialog>,
    );

    const passwordInput = await view.findByLabelText("当前密码");
    expect(document.activeElement).toBe(passwordInput);
    cleanup();

    const uploadView = render(
        <Dialog open>
            <DialogContent>
                <DialogTitle>批量导入</DialogTitle>
                <DialogDescription>跳过隐藏文件控件。</DialogDescription>
                <input type="file" className="hidden" aria-label="隐藏文件输入" />
                <button type="button">选择文件</button>
            </DialogContent>
        </Dialog>,
    );
    const selectFileBtn = await uploadView.findByRole("button", { name: "选择文件" });
    expect(document.activeElement).toBe(selectFileBtn);
    cleanup();

    const explicitView = render(
        <Dialog open>
            <DialogContent>
                <DialogTitle>自定义焦点</DialogTitle>
                <DialogDescription>优先聚焦带 autofocus 的控件。</DialogDescription>
                <input aria-label="第一个输入" />
                <input aria-label="目标输入" data-autofocus="" />
            </DialogContent>
        </Dialog>,
    );
    const targetInput = await explicitView.findByLabelText("目标输入");
    expect(document.activeElement).toBe(targetInput);
});
