import * as React from "react";

function isRestorableFocusTarget(element: HTMLElement | null | undefined): element is HTMLElement {
  if (!element || !element.isConnected) return false;
  if (typeof document !== "undefined" && (element === document.body || element === document.documentElement)) return false;
  if (element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true") return false;
  if (element.hidden || element.closest("[hidden]") || element.classList.contains("hidden") || element.closest(".hidden")) return false;
  if (element.closest("[inert]")) return false;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
  }
  return true;
}

function tryFocusElement(element: HTMLElement | null | undefined): boolean {
  if (!isRestorableFocusTarget(element)) return false;
  element.focus();
  if (typeof document === "undefined") return true;
  return document.activeElement === element;
}

function findRestorableInContainer(container: HTMLElement, selector: string): HTMLElement | null {
  for (const element of container.querySelectorAll<HTMLElement>(selector)) {
    if (isRestorableFocusTarget(element)) return element;
  }
  return null;
}

function focusTopmostActiveOverlay(): boolean {
  if (typeof document === "undefined") return false;
  const overlays = [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')]
    .filter((overlay) => (
      overlay.isConnected
      && !overlay.closest("[inert]")
      && overlay.getAttribute("aria-hidden") !== "true"
    ));
  const topmost = overlays.at(-1);
  if (!topmost) return false;
  const candidate =
    findRestorableInContainer(
      topmost,
      'input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), select:not(:disabled)',
    )
    ?? findRestorableInContainer(
      topmost,
      'button:not(:disabled):not([data-slot="dialog-close"]), [href], [tabindex]:not([tabindex="-1"])',
    )
    ?? findRestorableInContainer(topmost, "button:not(:disabled)");
  if (candidate) {
    candidate.focus({ preventScroll: true });
    if (document.activeElement === candidate) return true;
  }
  topmost.focus({ preventScroll: true });
  return document.activeElement === topmost;
}

/**
 * Controlled application overlays often have no Radix Trigger, so preserve
 * their external opener explicitly. A fallback covers flows that replace the
 * original opener while the overlay is closing.
 */
export function useControlledOverlayFocusRestore(
  open: boolean | undefined,
  fallbackFocusRef?: React.RefObject<HTMLElement | null>,
) {
  const wasOpenRef = React.useRef(false);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const fallbackRef = React.useRef(fallbackFocusRef);
  fallbackRef.current = fallbackFocusRef;
  const pendingFrameRef = React.useRef<number | null>(null);

  if (open && !wasOpenRef.current && typeof document !== "undefined") {
    restoreFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  }

  React.useLayoutEffect(() => {
    if (open) {
      if (pendingFrameRef.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(pendingFrameRef.current);
        pendingFrameRef.current = null;
      }
      wasOpenRef.current = true;
      return () => {
        wasOpenRef.current = false;
        const opener = restoreFocusRef.current;
        if (typeof requestAnimationFrame !== "function") {
          restoreFocusRef.current = null;
          return;
        }
        pendingFrameRef.current = requestAnimationFrame(() => {
          pendingFrameRef.current = null;
          const active = typeof document !== "undefined" ? document.activeElement : null;
          const movedIntoActiveOverlay =
            active instanceof HTMLElement
            && active !== document.body
            && active.isConnected
            && !active.closest("[inert]")
            && Boolean(active.closest('[role="dialog"], [role="alertdialog"], [role="listbox"]'));
          if (!movedIntoActiveOverlay) {
            const restored =
              tryFocusElement(opener)
              || tryFocusElement(fallbackRef.current?.current)
              || focusTopmostActiveOverlay();
            void restored;
          }
          restoreFocusRef.current = null;
        });
      };
    }

    wasOpenRef.current = false;
  }, [open]);
}
