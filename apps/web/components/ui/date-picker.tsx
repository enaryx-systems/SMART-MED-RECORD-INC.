"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { usePopover } from "@/components/ui/use-popover";

/**
 * The one date control used across the website and portal — never a native
 * <input type="date">. Value in/out is an ISO day string "YYYY-MM-DD" (same
 * contract as the native input, so callers and the API are unchanged); empty
 * string means no date.
 *
 * Two ways in: type MM/DD/YYYY straight into the field (slashes are inserted
 * for you; Enter or leaving the field commits), or open the calendar. The
 * calendar header switches to a month grid and then a year grid, so far-off
 * dates (e.g. a date of birth) are three clicks away.
 */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

function parseIso(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return { y: +match[1], m: +match[2] - 1, d: +match[3] };
}

function isoToDisplay(iso: string) {
  const p = parseIso(iso);
  return p ? `${pad(p.m + 1)}/${pad(p.d)}/${p.y}` : "";
}

/** "MM/DD/YYYY" (also accepts M/D/YYYY, MM-DD-YYYY, MMDDYYYY) → ISO or null. */
function displayToIso(text: string): string | null {
  const t = text.trim();
  let m: number, d: number, y: number;
  const sep = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const packed = /^(\d{2})(\d{2})(\d{4})$/.exec(t);
  if (sep) [m, d, y] = [+sep[1], +sep[2], +sep[3]];
  else if (packed) [m, d, y] = [+packed[1], +packed[2], +packed[3]];
  else return null;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return toIso(y, m - 1, d);
}

/** Auto-insert slashes while typing digits: 0312 → 03/12, 03121990 → 03/12/1990. */
function maskTyping(raw: string) {
  if (/[^\d/]/.test(raw) || raw.includes("/")) return raw.slice(0, 10);
  const digits = raw.slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function todayIso() {
  const t = new Date();
  return toIso(t.getFullYear(), t.getMonth(), t.getDate());
}

export function DatePicker({
  id,
  name,
  value,
  onChange,
  min,
  max,
  placeholder = "MM/DD/YYYY",
  size = "md",
  disabled = false,
  required,
  className = "",
  invalid: invalidProp = false,
  "aria-label": ariaLabel,
}: {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  /** Earliest allowed day, "YYYY-MM-DD". */
  min?: string;
  /** Latest allowed day, "YYYY-MM-DD". */
  max?: string;
  placeholder?: string;
  /** md = 36px (forms), sm = 30px (inside tables / dense rows). */
  size?: "sm" | "md";
  disabled?: boolean;
  required?: boolean;
  className?: string;
  /** Show the error state (red border), e.g. a required field left empty. */
  invalid?: boolean;
  "aria-label"?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { open, setOpen, panelRef, style } = usePopover(wrapRef, {
    panelHeight: 330,
    matchWidth: false,
  });
  const [text, setText] = useState(isoToDisplay(value));
  const [invalid, setInvalid] = useState(false);

  // Keep the text in sync when the value changes from outside.
  useEffect(() => {
    setText(isoToDisplay(value));
    setInvalid(false);
  }, [value]);

  const outOfRange = (iso: string) => (!!min && iso < min) || (!!max && iso > max);

  function commitText() {
    if (text.trim() === "") {
      setInvalid(false);
      if (value !== "") onChange("");
      return;
    }
    const iso = displayToIso(text);
    if (!iso || outOfRange(iso)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(isoToDisplay(iso));
    if (iso !== value) onChange(iso);
  }

  function pick(iso: string) {
    onChange(iso);
    setText(isoToDisplay(iso));
    setInvalid(false);
    setOpen(false);
    inputRef.current?.focus();
  }

  const sm = size === "sm";

  return (
    <div className={`relative ${className}`} ref={wrapRef}>
      {name && <input type="hidden" name={name} value={value} />}
      <div
        className={`portal-input flex items-center gap-1 !pr-1 ${sm ? "!h-[30px] !pl-2 !text-xs" : ""} ${
          invalid || invalidProp ? "!border-red-500 ring-2 ring-red-200" : ""
        } ${open ? "border-emerald ring-2 ring-emerald/15" : ""} ${
          disabled ? "cursor-not-allowed bg-mint/20 text-ink/40" : ""
        } focus-within:border-emerald focus-within:ring-2 focus-within:ring-emerald/15`}
      >
        <input
          ref={inputRef}
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={text}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            setText(maskTyping(e.target.value));
            setInvalid(false);
          }}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitText();
            } else if (e.key === "ArrowDown" && e.altKey) {
              e.preventDefault();
              setOpen(true);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent tabular-nums outline-none placeholder:text-ink/40 disabled:cursor-not-allowed"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Open calendar"
          onClick={() => setOpen((v) => !v)}
          className={`flex shrink-0 items-center justify-center rounded-md text-ink/50 transition-colors duration-fast hover:bg-mint/60 hover:text-emerald disabled:pointer-events-none ${
            sm ? "h-6 w-6" : "h-7 w-7"
          } ${open ? "bg-mint/60 text-emerald" : ""}`}
        >
          <CalendarDays size={sm ? 13 : 15} />
        </button>
      </div>

      {open && (
        <div ref={panelRef} style={style} className="portal-popover z-popover w-[272px] p-3">
          <Calendar value={value} min={min} max={max} onPick={pick} />
        </div>
      )}
    </div>
  );
}

/**
 * Just the calendar icon + popover, for fields that keep their own free-text
 * box (e.g. a cell that also accepts date ranges). `value` / `onPick` are ISO.
 */
export function CalendarButton({
  value,
  onPick,
  min,
  max,
  disabled = false,
  className = "",
}: {
  value: string;
  onPick: (iso: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { open, setOpen, panelRef, style } = usePopover(wrapRef, {
    panelHeight: 330,
    matchWidth: false,
  });
  return (
    <div ref={wrapRef} className={`inline-flex ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label="Open calendar"
        title="Pick a date"
        onClick={() => setOpen((v) => !v)}
        className={`flex h-7 w-7 items-center justify-center rounded-md text-ink/50 transition-colors duration-fast hover:bg-mint/60 hover:text-emerald disabled:pointer-events-none disabled:opacity-40 ${
          open ? "bg-mint/60 text-emerald" : ""
        }`}
      >
        <CalendarDays size={15} />
      </button>
      {open && (
        <div ref={panelRef} style={style} className="portal-popover z-popover w-[272px] p-3">
          <Calendar
            value={value}
            min={min}
            max={max}
            onPick={(iso) => {
              onPick(iso);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

function Calendar({
  value,
  min,
  max,
  onPick,
}: {
  value: string;
  min?: string;
  max?: string;
  onPick: (iso: string) => void;
}) {
  const today = todayIso();
  const start = parseIso(value) ?? parseIso(max && today > max ? max : today)!;
  const [view, setView] = useState<"days" | "months" | "years">("days");
  const [year, setYear] = useState(start.y);
  const [month, setMonth] = useState(start.m);

  const minYear = parseIso(min ?? "")?.y ?? 1900;
  const maxYear = parseIso(max ?? "")?.y ?? 2100;
  const outOfRange = (iso: string) => (!!min && iso < min) || (!!max && iso > max);

  function shiftMonth(delta: number) {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  }

  const navBtn =
    "flex h-7 w-7 items-center justify-center rounded-md text-ink/60 transition-colors duration-fast hover:bg-mint/60 hover:text-ink disabled:opacity-30";
  const cell =
    "flex items-center justify-center rounded-lg text-sm transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-30";

  if (view === "years") {
    const first = Math.floor(year / 12) * 12;
    const years = Array.from({ length: 12 }, (_, i) => first + i);
    return (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            className={navBtn}
            onClick={() => setYear(year - 12)}
            disabled={first <= minYear}
            aria-label="Earlier years"
          >
            <ChevronLeft size={15} />
          </button>
          <span className="text-sm font-semibold text-pine">
            {first} – {first + 11}
          </span>
          <button
            type="button"
            className={navBtn}
            onClick={() => setYear(year + 12)}
            disabled={first + 11 >= maxYear}
            aria-label="Later years"
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              disabled={y < minYear || y > maxYear}
              onClick={() => {
                setYear(y);
                setView("months");
              }}
              className={`${cell} h-10 ${y === start.y ? "bg-emerald font-semibold text-white" : "text-ink hover:bg-mint/60"}`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (view === "months") {
    return (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            className={navBtn}
            onClick={() => setYear(year - 1)}
            disabled={year <= minYear}
            aria-label="Previous year"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            onClick={() => setView("years")}
            className="rounded-md px-2 py-1 text-sm font-semibold text-pine hover:bg-mint/60"
          >
            {year}
          </button>
          <button
            type="button"
            className={navBtn}
            onClick={() => setYear(year + 1)}
            disabled={year >= maxYear}
            aria-label="Next year"
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {MONTHS.map((name, m) => {
            const lastDay = toIso(year, m, new Date(year, m + 1, 0).getDate());
            const firstDay = toIso(year, m, 1);
            const disabled = (!!min && lastDay < min) || (!!max && firstDay > max);
            return (
              <button
                key={name}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setMonth(m);
                  setView("days");
                }}
                className={`${cell} h-10 ${
                  year === start.y && m === start.m && value
                    ? "bg-emerald font-semibold text-white"
                    : "text-ink hover:bg-mint/60"
                }`}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const firstWeekday = new Date(year, month, 1).getDay();
  const gridStart = new Date(year, month, 1 - firstWeekday);
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    return {
      iso: toIso(d.getFullYear(), d.getMonth(), d.getDate()),
      day: d.getDate(),
      inMonth: d.getMonth() === month,
    };
  });
  const prevDisabled = !!min && toIso(year, month, 1) <= min;
  const nextDisabled = !!max && toIso(year, month, new Date(year, month + 1, 0).getDate()) >= max;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          className={navBtn}
          onClick={() => shiftMonth(-1)}
          disabled={prevDisabled}
          aria-label="Previous month"
        >
          <ChevronLeft size={15} />
        </button>
        <button
          type="button"
          onClick={() => setView("months")}
          className="rounded-md px-2 py-1 text-sm font-semibold text-pine hover:bg-mint/60"
        >
          {MONTHS[month]} {year}
        </button>
        <button
          type="button"
          className={navBtn}
          onClick={() => shiftMonth(1)}
          disabled={nextDisabled}
          aria-label="Next month"
        >
          <ChevronRight size={15} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((w) => (
          <span key={w} className="py-1 text-[11px] font-medium text-ink/50">
            {w}
          </span>
        ))}
        {days.map(({ iso, day, inMonth }) => {
          const isSel = iso === value;
          const isToday = iso === today;
          return (
            <button
              key={iso}
              type="button"
              disabled={outOfRange(iso)}
              onClick={() => onPick(iso)}
              aria-label={iso}
              aria-pressed={isSel}
              className={`${cell} h-8 ${
                isSel
                  ? "bg-emerald font-semibold text-white"
                  : isToday
                    ? "font-semibold text-emerald ring-1 ring-inset ring-emerald/50 hover:bg-mint/60"
                    : inMonth
                      ? "text-ink hover:bg-mint/60"
                      : "text-ink/30 hover:bg-mint/40"
              }`}
            >
              {day}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-pine/10 pt-2">
        <button
          type="button"
          onClick={() => onPick("")}
          className="rounded-md px-2 py-1 text-xs font-semibold text-ink/60 hover:bg-mint/60 hover:text-ink"
        >
          Clear
        </button>
        <button
          type="button"
          disabled={outOfRange(today)}
          onClick={() => onPick(today)}
          className="rounded-md px-2 py-1 text-xs font-semibold text-emerald hover:bg-mint/60 disabled:opacity-30"
        >
          Today
        </button>
      </div>
    </div>
  );
}
