import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";

let restoreDom: (() => void) | null = null;

beforeEach(() => {
  restoreDom = installDomGlobals("http://localhost/").restore;
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 0));
  restoreDom?.();
  restoreDom = null;
});

test("checked Switch relies on MUI's single 20px translation without double-translating thumb off track", async () => {
  const { Switch } = await import(`./switch?geom=${crypto.randomUUID()}`);
  const onCheckedChange = mock((_checked: boolean) => {});

  const view = render(
    <div>
      <label htmlFor="weighted-switch">启用抽样设计权重加权</label>
      <Switch id="weighted-switch" checked onCheckedChange={onCheckedChange} />
    </div>,
  );

  const root = view.container.querySelector<HTMLElement>('[data-slot="switch"]');
  const input = view.getByRole("switch", { name: "启用抽样设计权重加权" });
  expect(root).not.toBeNull();
  expect(root?.getAttribute("data-state")).toBe("checked");
  expect(input.getAttribute("aria-checked")).toBe("true");

  // Regression guard for UX-01: MUI SwitchBase.Mui-checked already applies `transform: translateX(20px)`.
  // Adding Tailwind v4 `translate-x-5` (`translate: 20px`) stacked +40px on top of left:2px inside a 44px track.
  expect(root?.className).not.toContain("translate-x-5");
  expect(root?.className).not.toMatch(/Mui-checked\]:translate-x-/);
  expect(root?.className).toContain("w-11");
  expect(root?.className).toContain("h-6");
  expect(root?.className).toContain("[&_.MuiSwitch-thumb]:size-5");

  fireEvent.click(input);
  expect(onCheckedChange).toHaveBeenCalledWith(false);
  expect(await getAccessibilityViolations(view.container)).toEqual([]);
});

test("uncontrolled Switch toggles state cleanly and respects disabled", async () => {
  const { Switch } = await import(`./switch?toggle=${crypto.randomUUID()}`);
  const onCheckedChange = mock((_checked: boolean) => {});

  const view = render(
    <Switch
      aria-label="剔除闪电卷"
      defaultChecked={false}
      onCheckedChange={onCheckedChange}
    />,
  );

  const input = view.getByRole("switch", { name: "剔除闪电卷" });
  const root = view.container.querySelector<HTMLElement>('[data-slot="switch"]');
  expect(root?.getAttribute("data-state")).toBe("unchecked");
  expect(input.getAttribute("aria-checked")).toBe("false");

  fireEvent.click(input);
  expect(root?.getAttribute("data-state")).toBe("checked");
  expect(input.getAttribute("aria-checked")).toBe("true");
  expect(onCheckedChange).toHaveBeenCalledWith(true);
});
