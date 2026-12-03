import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";

import { installDomGlobals } from "@/test-utils/dom";

let restoreDom: (() => void) | null = null;

beforeEach(() => {
  restoreDom = installDomGlobals().restore;
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 0));
  restoreDom?.();
  restoreDom = null;
});

test("falls back to fallbackFocusRef when original opener stays connected but becomes disabled", async () => {
  const {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogTitle,
  } = await import(`./alert-dialog?disabled-opener=${crypto.randomUUID()}`);

  function DisabledOpenerHarness() {
    const [open, setOpen] = useState(false);
    const [openerDisabled, setOpenerDisabled] = useState(false);
    const fallbackRef = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={fallbackRef} type="button">页面主入口</button>
        <button
          type="button"
          disabled={openerDisabled}
          onClick={() => setOpen(true)}
        >
          查看已完成阶段
        </button>
        <AlertDialog open={open} onOpenChange={setOpen} fallbackFocusRef={fallbackRef}>
          <AlertDialogContent>
            <AlertDialogTitle>重置阶段？</AlertDialogTitle>
            <AlertDialogDescription>确认后该阶段将变为当前阶段。</AlertDialogDescription>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setOpenerDisabled(true);
                setOpen(false);
              }}
            >
              确认重置
            </AlertDialogAction>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  const view = render(<DisabledOpenerHarness />);
  const fallback = view.getByRole("button", { name: "页面主入口" });
  const opener = view.getByRole("button", { name: "查看已完成阶段" });
  opener.focus();
  fireEvent.click(opener);

  const confirmBtn = await view.findByRole("button", { name: "确认重置" });
  fireEvent.click(confirmBtn);

  await waitFor(() => expect(document.activeElement === fallback).toBe(true));
});

test("Dialog -> AlertDialog handoff keeps focus inside AlertDialog and restores to fallbackFocusRef on Escape", async () => {
  const { Dialog, DialogContent, DialogTitle } = await import(`./dialog?handoff=${crypto.randomUUID()}`);
  const {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogTitle,
  } = await import(`./alert-dialog?handoff=${crypto.randomUUID()}`);

  function HandoffHarness() {
    const [inspectOpen, setInspectOpen] = useState(false);
    const [reopenOpen, setReopenOpen] = useState(false);
    const stageBtnRef = useRef<HTMLButtonElement>(null);

    return (
      <>
        <button ref={stageBtnRef} type="button" onClick={() => setInspectOpen(true)}>
          阶段步骤按钮
        </button>
        <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
          <DialogContent>
            <DialogTitle>只读快照</DialogTitle>
            <button
              type="button"
              onClick={() => {
                setInspectOpen(false);
                setReopenOpen(true);
              }}
            >
              重新编辑此阶段
            </button>
          </DialogContent>
        </Dialog>
        <AlertDialog open={reopenOpen} onOpenChange={setReopenOpen} fallbackFocusRef={stageBtnRef}>
          <AlertDialogContent>
            <AlertDialogTitle>确认重开？</AlertDialogTitle>
            <AlertDialogDescription>重开将清理后续阶段。</AlertDialogDescription>
            <AlertDialogCancel>取消</AlertDialogCancel>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  const view = render(<HandoffHarness />);
  const stageBtn = view.getByRole("button", { name: "阶段步骤按钮" });
  stageBtn.focus();
  fireEvent.click(stageBtn);

  const reopenTrigger = await view.findByRole("button", { name: "重新编辑此阶段" });
  reopenTrigger.focus();
  fireEvent.click(reopenTrigger);

  const cancelBtn = await view.findByRole("button", { name: "取消" });
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  expect(document.activeElement === cancelBtn).toBe(true);

  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(view.queryByRole("alertdialog") === null).toBe(true));
  await waitFor(() => expect(document.activeElement === stageBtn).toBe(true));
});

test("Dialog restores focus to fallbackFocusRef when opened from an unmounting menu item or when activeElement was body", async () => {
  const { Dialog, DialogContent, DialogTitle } = await import(`./dialog?fallback=${crypto.randomUUID()}`);

  function MenuDialogHarness() {
    const [menuOpen, setMenuOpen] = useState(false);
    const [dialogOpen, setDialogOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);

    return (
      <>
        <button ref={triggerRef} type="button" onClick={() => setMenuOpen(true)}>
          打开账户菜单
        </button>
        {menuOpen ? (
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setDialogOpen(true);
            }}
          >
            修改密码
          </button>
        ) : null}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen} fallbackFocusRef={triggerRef}>
          <DialogContent>
            <DialogTitle>修改密码</DialogTitle>
            <input aria-label="当前密码" />
            <button type="button" onClick={() => setDialogOpen(false)}>取消</button>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  const view = render(<MenuDialogHarness />);
  const trigger = view.getByRole("button", { name: "打开账户菜单" });

  // Case 1: opener is a menu item that unmounts when the dialog opens
  fireEvent.click(trigger);
  const menuItem = view.getByRole("button", { name: "修改密码" });
  menuItem.focus();
  fireEvent.click(menuItem);
  await view.findByRole("dialog");

  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(view.queryByRole("dialog") === null).toBe(true));
  await waitFor(() => expect(document.activeElement === trigger).toBe(true));

  // Case 2: activeElement was document.body when the dialog opened (e.g. non-focusing click)
  fireEvent.click(trigger);
  const menuItem2 = view.getByRole("button", { name: "修改密码" });
  (document.activeElement as HTMLElement | null)?.blur?.();
  fireEvent.click(menuItem2);
  await view.findByRole("dialog");

  fireEvent.click(view.getByRole("button", { name: "取消" }));
  await waitFor(() => expect(view.queryByRole("dialog") === null).toBe(true));
  await waitFor(() => expect(document.activeElement === trigger).toBe(true));
});

test("conditionally mounted Dialog (open={true} on mount) captures opener and restores focus when unmounted while open", async () => {
  const { Dialog, DialogContent, DialogTitle } = await import(`./dialog?cond-mount=${crypto.randomUUID()}`);

  function ConditionalMountHarness() {
    const [selected, setSelected] = useState<string | null>(null);
    return (
      <>
        <button type="button" onClick={() => setSelected("topic-1")}>
          查看课题详情
        </button>
        {selected ? (
          <Dialog open onOpenChange={(nextOpen: boolean) => { if (!nextOpen) setSelected(null); }}>
            <DialogContent>
              <DialogTitle>课题详情：{selected}</DialogTitle>
              <button type="button" onClick={() => setSelected(null)}>关闭详情</button>
            </DialogContent>
          </Dialog>
        ) : null}
      </>
    );
  }

  const view = render(<ConditionalMountHarness />);
  const opener = view.getByRole("button", { name: "查看课题详情" });

  // First open -> Escape (unmounts Dialog while open={true})
  opener.focus();
  fireEvent.click(opener);
  await view.findByRole("dialog");
  expect(document.activeElement).not.toBe(opener);

  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));

  // Second open -> button close (unmounts Dialog while open={true})
  fireEvent.click(opener);
  const closeBtn = await view.findByRole("button", { name: "关闭详情" });
  fireEvent.click(closeBtn);
  await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

test("nested conditionally mounted Dialog restores focus into parent Dialog on Escape instead of body", async () => {
  const { Dialog, DialogContent, DialogTitle } = await import(`./dialog?nested-cond=${crypto.randomUUID()}`);

  function NestedConditionalHarness() {
    const [outerOpen, setOuterOpen] = useState(false);
    const [reviewOpen, setReviewOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOuterOpen(true)}>
          批量导入
        </button>
        <Dialog open={outerOpen} onOpenChange={setOuterOpen}>
          <DialogContent>
            <DialogTitle>批量导入学生</DialogTitle>
            <input type="file" className="hidden" aria-label="上传名单" />
            <button type="button" onClick={() => setReviewOpen(true)}>
              选择文件
            </button>
            {outerOpen && reviewOpen ? (
              <Dialog open onOpenChange={(nextOpen: boolean) => { if (!nextOpen) setReviewOpen(false); }}>
                <DialogContent>
                  <DialogTitle>确认 CSV 编码与内容</DialogTitle>
                  <button type="button" onClick={() => setReviewOpen(false)}>取消核对</button>
                </DialogContent>
              </Dialog>
            ) : null}
          </DialogContent>
        </Dialog>
      </>
    );
  }

  const view = render(<NestedConditionalHarness />);
  const outerTrigger = view.getByRole("button", { name: "批量导入" });
  outerTrigger.focus();
  fireEvent.click(outerTrigger);

  const selectFileBtn = await view.findByRole("button", { name: "选择文件" });
  selectFileBtn.focus();
  fireEvent.click(selectFileBtn);

  await view.findByRole("heading", { name: "确认 CSV 编码与内容" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

  await waitFor(() => expect(view.queryByRole("heading", { name: "确认 CSV 编码与内容" })).toBeNull());
  // Outer dialog remains open and focus restores cleanly to the opener inside the outer dialog.
  expect(view.queryByRole("heading", { name: "批量导入学生" })).not.toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(selectFileBtn));

  // Case 2: if inner dialog opens while activeElement was body, closing still moves focus inside remaining parent dialog.
  (document.activeElement as HTMLElement | null)?.blur?.();
  fireEvent.click(selectFileBtn);
  await view.findByRole("heading", { name: "确认 CSV 编码与内容" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(view.queryByRole("heading", { name: "确认 CSV 编码与内容" })).toBeNull());
  const outerDialog = view.getByRole("dialog");
  await waitFor(() => expect(outerDialog.contains(document.activeElement)).toBe(true));
});
