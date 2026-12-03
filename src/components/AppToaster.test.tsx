import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { installDomGlobals } from "@/test-utils/dom";
import { AppToaster } from "./AppToaster";

let restoreDom: (() => void) | null = null;

beforeEach(() => {
    restoreDom = installDomGlobals("http://localhost/admin").restore;
});

afterEach(async () => {
    toast.dismiss();
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    restoreDom?.();
    restoreDom = null;
});

test("AppToaster renders at top-center inside the 64px topbar with closeButton and 4000ms duration so toasts clear PageHeader and stage CTAs", async () => {
    const element = AppToaster();
    expect(element.props.position).toBe("top-center");
    expect(element.props.offset).toEqual({ top: 12 });
    expect(element.props.closeButton).toBe(true);
    expect(element.props.duration).toBe(4000);
    expect(element.props.toastOptions?.classNames?.toast).toContain("!shadow-floating");

    const view = render(<AppToaster />);
    toast.success("学期已创建");

    await waitFor(() => {
        const list = view.container.querySelector("[data-sonner-toaster]");
        expect(list !== null).toBe(true);
        expect(list?.getAttribute("data-y-position")).toBe("top");
        expect(list?.getAttribute("data-x-position")).toBe("center");
        const closeBtn = view.container.querySelector("[data-close-button]");
        expect(closeBtn !== null).toBe(true);
    });
});
