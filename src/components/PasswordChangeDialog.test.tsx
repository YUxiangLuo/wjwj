import { afterEach, beforeEach, expect, test } from "bun:test";
import { useState } from "react";

import { usePasswordChange } from "@/hooks/usePasswordChange";
import { ADMIN_PASSWORD_POLICY } from "@/lib/password-policy";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrapDom = installDomGlobals("http://localhost/admin");
const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
bootstrapDom.restore();

let restoreDom: (() => void) | null = null;

beforeEach(() => {
  restoreDom = installDomGlobals("http://localhost/admin").restore;
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 0));
  restoreDom?.();
  restoreDom = null;
});

test("PasswordChangeDialog focuses currentPassword input on open (not 显示密码) and renders neutral pending indicator when newPassword is empty", async () => {
  const { PasswordChangeDialog } = await import(`./PasswordChangeDialog?ux08=${crypto.randomUUID()}`);

  function Harness() {
    const [open, setOpen] = useState(false);
    const passwordChange = usePasswordChange({
      policy: ADMIN_PASSWORD_POLICY,
      forbiddenSubstrings: ["admin"],
      onSubmit: async () => ({ success: true }),
      onSuccess: () => {
        setOpen(false);
      },
    });
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>修改密码</button>
        <PasswordChangeDialog
          open={open}
          onOpenChange={setOpen}
          title="修改管理员密码"
          description="请设置符合安全策略的新密码。"
          form={passwordChange.form}
          onFieldChange={passwordChange.setField}
          error={passwordChange.error}
          errorFields={passwordChange.errorFields}
          saving={passwordChange.saving}
          onSubmit={passwordChange.submit}
          submitLabel="保存"
          policyMinLength={ADMIN_PASSWORD_POLICY.minLength}
          rules={passwordChange.rules}
          forbiddenHintLabel="用户名"
        />
      </>
    );
  }

  const view = render(<Harness />);
  const opener = view.getByRole("button", { name: "修改密码" });
  opener.focus();
  fireEvent.click(opener);

  const currentPasswordInput = await view.findByLabelText("当前密码");
  const toggleBtn = view.getByRole("button", { name: "显示密码" });
  expect(document.activeElement).toBe(currentPasswordInput);
  expect(document.activeElement).not.toBe(toggleBtn);

  // UX-23: Empty newPassword renders a neutral pending indicator ("·") in muted text, not green "✓".
  const pendingForbiddenRule = view.getByText("· 不包含用户名");
  expect(pendingForbiddenRule.className).toContain("text-muted-foreground");
  expect(pendingForbiddenRule.className).not.toContain("text-success");

  // Typing a password containing forbidden username turns it into "✗ 不包含用户名".
  const newPasswordInput = view.getByLabelText("新密码");
  fireEvent.change(newPasswordInput, { target: { value: "adminStrong!123" } });
  const failedForbiddenRule = await view.findByText("✗ 不包含用户名");
  expect(failedForbiddenRule.className).toContain("text-muted-foreground");
  expect(failedForbiddenRule.className).not.toContain("text-success");

  // Typing a valid password without forbidden username turns it green "✓ 不包含用户名".
  fireEvent.change(newPasswordInput, { target: { value: "SecureCampus!2026" } });
  const passedForbiddenRule = await view.findByText("✓ 不包含用户名");
  expect(passedForbiddenRule.className).toContain("text-success");

  expect(await getAccessibilityViolations(document.body)).toEqual([]);

  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
});
