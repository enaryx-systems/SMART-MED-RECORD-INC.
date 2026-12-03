"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { usePopover } from "@/components/ui/use-popover";

export interface DropdownOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/**
 * The one select control used across the website and portal — never a native
 * <select>. Keyboard: ↑/↓ move, Enter/Space choose, Esc closes, typing a
 * letter jumps to the next matching option (even while closed, like a native
 * select — fast for row-by-row data entry). Pass `name` to submit the value
 * with a plain <form> via a hidden input.
 */
export function Dropdown({
  id,
  name,
  value,
  onChange,
  options,
  placeholder = "Select one",
  size = "md",
  disabled = false,
  className = "",
  triggerClassName = "",
  invalid = false,
  "aria-label": ariaLabel,
}: {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  /** md = 36px (forms), sm = 30px (inside tables / dense rows). */
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
  /** Extra classes for the trigger (e.g. the marketing site's larger fields). */
  triggerClassName?: string;
  /** Show the error state (red border), e.g. a required field left empty. */
  invalid?: boolean;
  "aria-label"?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const { open, setOpen, panelRef, style } = usePopover(wrapRef);
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const [active, setActive] = useState(Math.max(0, selectedIndex));
  const typeahead = useRef({ text: "", at: 0 });

  useEffect(() => {
    if (open) setActive(Math.max(0, selectedIndex));
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    panelRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active, open, panelRef]);

  function choose(i: number) {
    const o = options[i];
    if (!o || o.disabled) return;
    onChange(o.value);
    setOpen(false);
    buttonRef.current?.focus();
  }

  function step(from: number, dir: 1 | -1) {
    for (let n = 1; n <= options.length; n++) {
      const i = (from + dir * n + options.length) % options.length;
      if (!options[i].disabled) return i;
    }
    return from;
  }

  function findByPrefix(ch: string) {
    const now = Date.now();
    const t = typeahead.current;
    t.text = now - t.at < 700 ? t.text + ch : ch;
    t.at = now;
    const start = open ? active : selectedIndex;
    for (let n = 1; n <= options.length; n++) {
      const i = (start + n + options.length) % options.length;
      const o = options[i];
      if (!o.disabled && o.label.toLowerCase().startsWith(t.text)) return i;
    }
    return -1;
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      setActive((a) => step(a, e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (open) choose(active);
      else setOpen(true);
    } else if (e.key === "Tab") {
      setOpen(false);
    } else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey) {
      const i = findByPrefix(e.key.toLowerCase());
      if (i < 0) return;
      if (open) setActive(i);
      else onChange(options[i].value);
    }
  }

  const sizeClass = size === "sm" ? "!h-[30px] !px-2 !text-xs" : "";

  return (
    <div className={`relative ${className}`} ref={wrapRef}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        className={`portal-input flex items-center justify-between gap-2 text-left ${sizeClass} ${
          open ? "border-emerald ring-2 ring-emerald/15" : ""
        } ${invalid ? "!border-red-500 ring-2 ring-red-200" : ""} ${selected ? "" : "!text-ink/40"} ${triggerClassName}`}
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown
          size={size === "sm" ? 12 : 14}
          className={`shrink-0 text-ink/50 transition-transform duration-fast ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          id={listId}
          role="listbox"
          style={style}
          className="portal-popover no-scrollbar z-popover max-h-64 overflow-auto p-1"
        >
          {options.length === 0 && <p className="px-3 py-1.5 text-sm text-ink/50">No options</p>}
          {options.map((option, i) => {
            const isSel = value === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                data-index={i}
                aria-selected={isSel}
                disabled={option.disabled}
                tabIndex={-1}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(i)}
                className={`flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3 py-1.5 text-left text-sm transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-40 ${
                  isSel
                    ? "bg-emerald font-semibold text-white"
                    : i === active
                      ? "bg-mint/60 text-ink"
                      : "text-ink/80"
                }`}
              >
                {option.label}
                {isSel && <Check size={14} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
