import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { useState } from "react";

import { Label } from "@/components/ui/label";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";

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

test("RichTextEditor pads its focus ring container, distinguishes disabled vs active toolbar states, and wires external Label + aria-labelledby", async () => {
  const { RichTextEditor } = await import(`./RichTextEditor?ux18=${crypto.randomUUID()}`);

  function EditorHarness() {
    const [value, setValue] = useState("<p>示例公告正文</p>");
    return (
      <div className="overflow-y-auto">
        <Label id="announcement-content-label" htmlFor="announcement-content">
          公告内容
        </Label>
        <RichTextEditor
          id="announcement-content"
          ariaLabelledBy="announcement-content-label"
          dataTestId="rich-editor-surface"
          editorTestId="rich-editor-textbox"
          value={value}
          onChange={setValue}
        />
      </div>
    );
  }

  const view = render(<EditorHarness />);
  const surface = await view.findByTestId("rich-editor-surface");
  const textbox = view.getByTestId("rich-editor-textbox");

  // Outer wrapper reserves padding so focus-within:ring-2 is never clipped by ancestor overflow-y-auto.
  expect(surface.parentElement?.className).toContain("p-1");
  expect(surface.className).toContain("focus-within:ring-2");

  // External label association: aria-labelledby is wired and generic fallback aria-label is omitted.
  expect(textbox.getAttribute("id")).toBe("announcement-content");
  expect(textbox.getAttribute("aria-labelledby")).toBe("announcement-content-label");
  expect(textbox.getAttribute("aria-label")).toBeNull();

  // Clicking the external <Label htmlFor="announcement-content"> focuses the contenteditable surface.
  const label = view.getByText("公告内容");
  expect(document.activeElement).not.toBe(textbox);
  fireEvent.click(label);
  // Tiptap focuses on the next frame. Avoid formatting two DOM trees on the first retry.
  await waitFor(() => expect(document.activeElement === textbox).toBe(true));

  // Toolbar button visual distinction & focus-visible rings.
  const redoBtn = view.getByRole("button", { name: "重做" }) as HTMLButtonElement;
  expect(redoBtn.disabled).toBe(true);
  expect(redoBtn.className).toContain("opacity-40");
  expect(redoBtn.className).toContain("bg-transparent");
  expect(redoBtn.className).not.toContain("bg-accent");
  expect(redoBtn.className).toContain("focus-visible:ring-2");
  expect(redoBtn.className).toContain("focus-visible:ring-ring");

  const boldBtn = view.getByRole("button", { name: "加粗" });
  expect(boldBtn.className).toContain("focus-visible:ring-2");
  expect(boldBtn.className).toContain("focus-visible:ring-ring");

  // Toggling Heading 2 switches active state to tonal bg-accent text-accent-foreground.
  const h2Btn = view.getByRole("button", { name: "标题 2" });
  fireEvent.click(h2Btn);
  await waitFor(() => {
    expect(h2Btn.getAttribute("aria-pressed")).toBe("true");
    expect(h2Btn.className).toContain("bg-accent");
    expect(h2Btn.className).toContain("text-accent-foreground");
  });

  expect(await getAccessibilityViolations(view.container)).toEqual([]);
});
