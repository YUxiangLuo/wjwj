import { afterEach, beforeEach, expect, test } from "bun:test";
import { useState } from "react";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { installDomGlobals } from "@/test-utils/dom";

const bootstrapDom = installDomGlobals("http://localhost/teacher");
const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { DatetimePicker24 } = await import("./DatetimePicker24");
bootstrapDom.restore();

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/teacher").restore;
});

afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

test("DatetimePicker24 provides an explicit 确定 button to close the popover cleanly without leaving dialog CTAs covered", async () => {
    function Harness({ allowClear }: { allowClear: boolean }) {
        const [value, setValue] = useState("2026-12-20T18:00");
        return (
            <DatetimePicker24
                id="extend-deadline"
                data-testid="picker-trigger"
                value={value}
                onChange={setValue}
                allowClear={allowClear}
            />
        );
    }

    const view = render(<Harness allowClear={false} />);
    const trigger = view.getByTestId("picker-trigger");
    expect(trigger.getAttribute("data-slot")).toBe("popover-trigger");
    trigger.focus();
    fireEvent.click(trigger);

    const popover = await view.findByRole("dialog", { name: "日期与时间选择器" });
    expect(popover !== null).toBe(true);

    const confirmBtn = view.queryByRole("button", { name: "确定" });
    expect(confirmBtn !== null).toBe(true);
    expect(confirmBtn?.getAttribute("data-variant")).toBe("secondary");
    expect(popover.querySelectorAll('[data-slot="button"][data-variant="default"]')).toHaveLength(0);
    expect(view.queryByRole("button", { name: "清除" }) === null).toBe(true);

    fireEvent.click(confirmBtn!);
    await waitFor(() => expect(view.queryByRole("dialog", { name: "日期与时间选择器" }) === null).toBe(true));
    await waitFor(() => expect(document.activeElement === trigger).toBe(true));

    // Reopen with allowClear=true and confirm both 清除 and 确定 work cleanly
    cleanup();
    const clearableView = render(<Harness allowClear />);
    const clearableTrigger = clearableView.getByTestId("picker-trigger");
    fireEvent.click(clearableTrigger);
    await clearableView.findByRole("dialog", { name: "日期与时间选择器" });

    fireEvent.click(clearableView.getByRole("button", { name: "清除" }));
    expect(clearableTrigger.textContent).toContain("选择日期与时间");
    fireEvent.click(clearableView.getByRole("button", { name: "确定" }));
    await waitFor(() => expect(clearableView.queryByRole("dialog", { name: "日期与时间选择器" }) === null).toBe(true));
});

test("DatetimePicker24 focuses calendar day button on open, themes DayPicker with MD3 variables, and uses MD3 Select for hour/minute", async () => {
    function PickerHarness() {
        const [value, setValue] = useState("2026-12-20T18:00");
        return (
            <div>
                <div data-testid="picker-value">{value}</div>
                <DatetimePicker24
                    id="task-deadline"
                    data-testid="picker-trigger"
                    value={value}
                    onChange={setValue}
                />
            </div>
        );
    }

    const view = render(<PickerHarness />);
    const trigger = view.getByTestId("picker-trigger");
    trigger.focus();
    fireEvent.click(trigger);

    const popover = await view.findByRole("dialog", { name: "日期与时间选择器" });

    // UX-10: Focus must land inside the popover (on the selected/today day button), never on document.body.
    await waitFor(() => {
        expect(popover.contains(document.activeElement)).toBe(true);
        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement?.classList.contains("rdp-day_button")).toBe(true);
    });

    // UX-10: DayPicker must be themed with MD3 semantic CSS variables (no raw #0000ff defaults).
    const rdpRoot = popover.querySelector<HTMLElement>(".rdp-root");
    expect(rdpRoot).not.toBeNull();
    expect(rdpRoot?.style.getPropertyValue("--rdp-accent-color")).toBe("var(--primary)");
    expect(rdpRoot?.style.getPropertyValue("--rdp-accent-background-color")).toBe("var(--primary-muted)");
    expect(rdpRoot?.style.getPropertyValue("--rdp-today-color")).toBe("var(--primary)");

    // UX-10: Native <select> elements are replaced with MD3 <Select> comboboxes.
    expect(popover.querySelectorAll("select")).toHaveLength(0);
    const hourTrigger = view.getByRole("combobox", { name: "时（24 小时）" });
    const minuteTrigger = view.getByRole("combobox", { name: "分" });
    expect(hourTrigger.textContent).toContain("18");
    expect(minuteTrigger.textContent).toContain("00");

    // Opening Hour Select and pressing Escape closes only the Select, keeping DatetimePicker24 open.
    fireEvent.click(hourTrigger);
    await view.findByRole("listbox");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(view.queryByRole("listbox")).toBeNull());
    expect(view.queryByRole("dialog", { name: "日期与时间选择器" })).not.toBeNull();

    // Selecting Hour=15 and Minute=30 updates the formatted 24-hour value.
    fireEvent.click(hourTrigger);
    const hour15 = await view.findByRole("option", { name: "15" });
    fireEvent.click(hour15);
    await waitFor(() => expect(view.getByTestId("picker-value").textContent).toBe("2026-12-20T15:00"));

    fireEvent.click(minuteTrigger);
    const minute30 = await view.findByRole("option", { name: "30" });
    fireEvent.click(minute30);
    await waitFor(() => expect(view.getByTestId("picker-value").textContent).toBe("2026-12-20T15:30"));

    expect(await getAccessibilityViolations(popover)).toEqual([]);
});
