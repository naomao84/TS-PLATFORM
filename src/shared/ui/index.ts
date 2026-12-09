import { useState, useEffect } from "react";

export { Button } from "./Button";
export type { ButtonProps, ButtonVariant, ButtonSize } from "./Button";

export { Badge } from "./Badge";
export type { BadgeProps, BadgeTone } from "./Badge";

export { Input } from "./Input";
export type { InputProps } from "./Input";

export { Select } from "./Select";
export type { SelectProps, SelectOption } from "./Select";

export { Card } from "./Card";
export type { CardProps, CardPadding } from "./Card";

export { PageShell } from "./PageShell";
export type { PageShellProps, UIDensity } from "./PageShell";

export { DataTableShell } from "./DataTableShell";
export type { DataTableShellProps, DataTableColumn } from "./DataTableShell";

export { ConfirmDialog } from "./ConfirmDialog";
export type { ConfirmDialogProps } from "./ConfirmDialog";

export { SideDrawer } from "./SideDrawer";
export type { SideDrawerProps } from "./SideDrawer";

export { FullWorkspaceOverlay } from "./FullWorkspaceOverlay";
export type { FullWorkspaceOverlayProps } from "./FullWorkspaceOverlay";

/**
 * Syncs [data-density="compact" | "comfortable"] on document.documentElement
 * and persists user preference to localStorage.
 */
export function syncDocumentDensity(density: "compact" | "comfortable"): void {
  if (typeof document === "undefined") return;
  const resolved = density === "comfortable" ? "comfortable" : "compact";
  if (document.documentElement.getAttribute("data-density") !== resolved) {
    document.documentElement.setAttribute("data-density", resolved);
  }
  try {
    localStorage.setItem("app_ui_density", resolved);
  } catch {}
}

export function getDocumentDensity(): "compact" | "comfortable" {
  if (typeof document === "undefined") return "compact";
  const attr = document.documentElement.getAttribute("data-density");
  if (attr === "comfortable" || attr === "compact") return attr;
  try {
    const saved = localStorage.getItem("app_ui_density");
    if (saved === "comfortable" || saved === "compact") return saved;
  } catch {}
  return "compact";
}

export function useDocumentDensity(): [
  "compact" | "comfortable",
  (next: "compact" | "comfortable") => void,
] {
  const [density, setDensityState] = useState<"compact" | "comfortable">(() =>
    getDocumentDensity()
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    syncDocumentDensity(density);
    const observer = new MutationObserver(() => {
      const current = getDocumentDensity();
      setDensityState((prev) => (prev !== current ? current : prev));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-density"],
    });
    return () => observer.disconnect();
  }, [density]);

  const setDensity = (next: "compact" | "comfortable") => {
    syncDocumentDensity(next);
    setDensityState(next);
  };

  return [density, setDensity];
}
