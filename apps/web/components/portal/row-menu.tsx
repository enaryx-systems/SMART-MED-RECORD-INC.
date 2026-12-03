"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical, type LucideIcon } from "lucide-react";
import { IconButton, MenuItem } from "@/components/portal/button";

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

/**
 * Row actions behind a ⋮ button. The menu is fixed-positioned so the table's
 * horizontal scroll doesn't clip it; it closes on a pick, outside click,
 * Escape, scroll or resize.
 */
export function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [at, setAt] = useState<{ top: number; right: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !btn.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        btn.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    menu.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const r = btn.current!.getBoundingClientRect();
    // Open upwards when there isn't room below.
    const up = window.innerHeight - r.bottom < 230;
    setAt({ top: up ? r.top - 4 : r.bottom + 4, right: window.innerWidth - r.right, up });
  };

  return (
    <>
      <IconButton
        ref={btn}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={!!at}
        label={`Actions for ${label}`}
        tone={at ? "active" : "default"}
      >
        <MoreVertical size={17} />
      </IconButton>
      {at &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={`Actions for ${label}`}
            style={{
              position: "fixed",
              right: at.right,
              ...(at.up ? { bottom: window.innerHeight - at.top } : { top: at.top }),
            }}
            className="portal-popover z-popover w-48 overflow-hidden p-1 text-left"
          >
            {items.map((it, idx) => (
              <div key={it.label}>
                {it.danger && idx > 0 && <div className="my-1 border-t border-pine/10" />}
                <MenuItem
                  role="menuitem"
                  tone={it.danger ? "danger" : "default"}
                  disabled={it.disabled}
                  onClick={() => {
                    setAt(null);
                    it.onClick();
                  }}
                >
                  <it.icon size={15} className={it.danger ? "" : "text-emerald"} />
                  {it.label}
                </MenuItem>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
