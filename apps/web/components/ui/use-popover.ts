"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * Shared open/close + positioning for the custom Dropdown and DatePicker.
 * The panel is `position: fixed` and placed from the trigger's bounding box,
 * so it never gets clipped by a scrolling table or card (`overflow: auto`).
 * Flips above the trigger when there isn't room below. Closes on outside
 * click and Escape; follows the trigger on scroll/resize.
 */
export function usePopover<T extends HTMLElement>(
  anchorRef: RefObject<T | null>,
  {
    panelHeight = 280,
    matchWidth = true,
    align = "start",
  }: {
    panelHeight?: number;
    matchWidth?: boolean;
    /** "end" lines the panel's right edge up with the trigger's right edge. */
    align?: "start" | "end";
  } = {},
) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({});

  const place = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const actual = panelRef.current?.offsetHeight || panelHeight;
    const below = window.innerHeight - r.bottom;
    const flip = below < actual + 8 && r.top > below;
    const width = matchWidth ? r.width : undefined;
    const panelWidth = panelRef.current?.offsetWidth || width || 0;
    const wanted = align === "end" ? r.right - panelWidth : r.left;
    const left = Math.max(8, Math.min(wanted, window.innerWidth - panelWidth - 8));
    setStyle({
      position: "fixed",
      left,
      top: flip ? undefined : r.bottom + 4,
      bottom: flip ? window.innerHeight - r.top + 4 : undefined,
      minWidth: width,
      // never taller than the space on the chosen side
      maxHeight: Math.max(160, (flip ? r.top : below) - 12),
    });
  }, [anchorRef, panelHeight, matchWidth, align]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const id = requestAnimationFrame(place);
    return () => cancelAnimationFrame(id);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      const t = e.target as Node;
      if (anchorRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        (anchorRef.current?.querySelector("input,button") as HTMLElement | null)?.focus?.();
      }
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place, anchorRef]);

  return { open, setOpen, panelRef, style };
}
