"use client";

import { useEffect, useState } from "react";

/** True below Tailwind's `sm` breakpoint (phones). */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return phone;
}

interface Bar {
  label: string;
  value: number;
  color: string;
}

/** Round the axis maximum up to a clean number (1, 2, 5 × 10ⁿ steps). */
function niceAxis(max: number, integer: boolean, ticks = 4) {
  if (max <= 0) return { top: ticks, step: 1 };
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  // Counts never get fractional ticks (no "0.5 cases").
  if (integer) step = Math.max(1, step);
  return { top: Math.ceil(max / step) * step, step };
}

/**
 * Column chart in an analytics style: light horizontal gridlines with a
 * y-axis scale, a baseline, slim square-topped columns, and a tooltip-style
 * value on hover. No background "tracks".
 */
export function BarChart({
  bars,
  height = 220,
  multicolor = false,
  integer = false,
  format = String,
  valueLabels = true,
  legendOnPhone = false,
}: {
  bars: Bar[];
  height?: number;
  /** Colour each column by its own `color`; default is one calm brand tone. */
  multicolor?: boolean;
  /** Whole-number axis ticks (for counts). */
  integer?: boolean;
  /** Formats axis ticks, value labels and the tooltip (e.g. currency). */
  format?: (v: number) => string;
  /** Print each value above its column; turn off for dense series (hover still shows it). */
  valueLabels?: boolean;
  /**
   * Phones: colour each column, drop the squeezed x-axis labels and list
   * colour → label → value underneath instead (for categorical series).
   */
  legendOnPhone?: boolean;
}) {
  const legend = usePhone() && legendOnPhone;
  if (legend) {
    multicolor = true;
    height = Math.min(height, 150);
  }
  const max = Math.max(0, ...bars.map((b) => b.value));
  const { top, step } = niceAxis(max, integer);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => top - i * step);

  // Each column keeps ~44px so labels stay readable; narrow screens scroll.
  // With the colour key there are no labels to protect, so columns share the width.
  const minWidth = legend ? 0 : 32 + bars.length * 44;
  return (
    <div className="no-scrollbar -mx-1 w-full overflow-x-auto px-1">
      <div className="pt-6" style={{ minWidth }}>
        <div className="flex" style={{ height }}>
          {/* y-axis */}
          <div className="relative w-8 shrink-0">
            {ticks.map((t) => (
              <span
                key={t}
                className="absolute right-2 -translate-y-1/2 text-2xs tabular-nums text-ink/40"
                style={{ top: `${((top - t) / top) * 100}%` }}
              >
                {format(t)}
              </span>
            ))}
          </div>
          {/* plot */}
          <div className="relative flex-1 border-b border-pine/20">
            {ticks.map((t) => (
              <div
                key={t}
                className="absolute inset-x-0 border-t border-dashed border-pine/10"
                style={{ top: `${((top - t) / top) * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex items-end gap-1 px-1 sm:gap-2">
              {bars.map((b) => {
                const pct = top ? (b.value / top) * 100 : 0;
                return (
                  <div
                    key={b.label}
                    className="group relative flex h-full flex-1 items-end justify-center"
                  >
                    <div
                      className="relative w-full max-w-[26px] rounded-t-[3px] transition-[height,opacity] duration-slow group-hover:opacity-80"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: multicolor ? b.color : "#2F7A69",
                        minHeight: b.value > 0 ? 3 : 0,
                      }}
                    >
                      {valueLabels && b.value > 0 && (
                        <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-2xs font-medium tabular-nums text-ink/60">
                          {format(b.value)}
                        </span>
                      )}
                    </div>
                    <span className="pointer-events-none absolute bottom-full z-10 mb-6 hidden whitespace-nowrap rounded-md bg-ink px-2 py-1 text-2xs text-white group-hover:block">
                      {b.label}: {format(b.value)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        {/* x-axis labels */}
        {legend ? (
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2">
            {bars.map((b) => (
              <li key={b.label} className="flex min-w-0 items-center gap-2 text-xs">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: b.color }}
                />
                <span className="min-w-0 flex-1 truncate text-ink/65">{b.label}</span>
                <span className="font-semibold tabular-nums text-ink">{format(b.value)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="ml-8 mt-2 flex gap-1 px-1 sm:gap-2">
            {bars.map((b) => (
              <span
                key={b.label}
                className="line-clamp-2 flex-1 break-words text-center text-2xs leading-tight text-ink/50"
                title={b.label}
              >
                {b.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
