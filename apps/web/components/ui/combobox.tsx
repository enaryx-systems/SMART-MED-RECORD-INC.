"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { usePopover } from "@/components/ui/use-popover";

/**
 * Free-text input with a styled suggestion list — the replacement for a
 * native <input list> + <datalist>. Typing filters the suggestions; ↑/↓ move,
 * Enter picks the highlighted one, Esc closes. Any typed value is allowed.
 */
export function Combobox({
  id,
  value,
  onChange,
  suggestions,
  placeholder,
  size = "md",
  disabled = false,
  invalid = false,
  className = "",
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  placeholder?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { open, setOpen, panelRef, style } = usePopover(wrapRef);
  const [active, setActive] = useState(-1);
  const [typed, setTyped] = useState(false);

  const q = value.trim().toLowerCase();
  const matches = Array.from(new Set(suggestions)).filter(
    (s) => !typed || !q || s.toLowerCase().includes(q),
  );

  useEffect(() => {
    if (!open) setTyped(false);
    setActive(-1);
  }, [open, value]);

  useEffect(() => {
    if (!open || active < 0) return;
    panelRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active, open, panelRef]);

  function pick(s: string) {
    onChange(s);
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <div
        className={`portal-input flex items-center gap-1 !pr-1 ${size === "sm" ? "!h-[30px] !pl-2 !text-xs" : ""} ${
          invalid ? "!border-red-500 ring-2 ring-red-200" : ""
        } ${disabled ? "bg-mint/20 text-ink/40" : ""} focus-within:border-emerald focus-within:ring-2 focus-within:ring-emerald/15`}
      >
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setTyped(true);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(matches.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && open && active >= 0 && matches[active]) {
              e.preventDefault();
              pick(matches[active]);
            } else if (e.key === "Tab") {
              setOpen(false);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink/40 disabled:cursor-not-allowed"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Show suggestions"
          onClick={() => setOpen((v) => !v)}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink/50 hover:bg-mint/60"
        >
          <ChevronDown
            size={size === "sm" ? 12 : 14}
            className={`transition-transform duration-fast ${open ? "rotate-180" : ""}`}
          />
        </button>
      </div>
      {open && matches.length > 0 && (
        <div
          ref={panelRef}
          id={listId}
          role="listbox"
          style={style}
          className="portal-popover no-scrollbar z-popover max-h-64 overflow-auto p-1"
        >
          {matches.map((s, i) => (
            <button
              key={s}
              type="button"
              role="option"
              data-index={i}
              aria-selected={s === value}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(s)}
              className={`block w-full truncate rounded-lg px-3 py-1.5 text-left text-sm transition-colors duration-fast ${
                s === value
                  ? "bg-emerald font-semibold text-white"
                  : i === active
                    ? "bg-mint/60 text-ink"
                    : "text-ink/80"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
