import { isValidElement, type ReactNode } from "react";

/**
 * Turn a table cell's rendered content into plain text for CSV / Excel / PDF
 * export. Plain strings, numbers, fragments and elements with text children
 * are walked directly; display components (status pills, due dates, people,
 * firms…) declare their own text via a static `exportText(props)` — see
 * `withExportText`.
 */
type WithExport = { exportText?: (props: Record<string, unknown>) => string };

export function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node))
    return node.map(nodeText).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (isValidElement(node)) {
    const type = node.type as unknown;
    const props = (node.props ?? {}) as Record<string, unknown>;
    const exportText = typeof type === "function" ? (type as WithExport).exportText : undefined;
    if (exportText) return exportText(props);
    return nodeText(props.children as ReactNode);
  }
  return "";
}

/** Attach export text to a display component (used by nodeText). */
export function withExportText<P>(component: (props: P) => ReactNode, text: (props: P) => string) {
  (component as unknown as WithExport).exportText = text as (p: Record<string, unknown>) => string;
  return component;
}
