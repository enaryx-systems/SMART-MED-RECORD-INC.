"use client";

import { useRef } from "react";
import { usePopover } from "@/components/ui/use-popover";
import { Search, SlidersHorizontal, X } from "lucide-react";

export interface FilterColumnOption {
  value: string;
  label: string;
}

export interface FilterColumn {
  key: string;
  label: string;
  dotColor: string;
  /** "" means no filter (the "All" option). */
  value: string;
  onChange: (value: string) => void;
  options: FilterColumnOption[];
}

const PANEL_COLS: Record<number, string> = {
  1: "w-[min(92vw,260px)] sm:grid-cols-1",
  2: "w-[min(92vw,480px)] sm:grid-cols-2",
  3: "w-[min(92vw,660px)] sm:grid-cols-3",
  4: "w-[min(96vw,840px)] sm:grid-cols-4",
};

/** One filter group: single choice, shown as radio rows. */
function FilterGroup({ column }: { column: FilterColumn }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 flex w-full items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: column.dotColor }} />
          <span className="portal-label text-ink/55">{column.label}</span>
        </span>
        {column.value && (
          <button
            type="button"
            onClick={() => column.onChange("")}
            className="text-xs font-medium text-emerald hover:underline"
          >
            Clear
          </button>
        )}
      </legend>
      <ul className="space-y-0.5">
        {column.options.map((option) => {
          const checked = column.value === option.value;
          return (
            <li key={option.value || "__all"}>
              <label
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors duration-fast ${
                  checked ? "bg-mint/50 font-medium text-pine" : "text-ink/75 hover:bg-mint/30"
                }`}
              >
                <input
                  type="radio"
                  name={`filter-${column.key}`}
                  checked={checked}
                  onChange={() => column.onChange(option.value)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-fast peer-focus-visible:ring-2 peer-focus-visible:ring-emerald/30 ${
                    checked ? "border-emerald" : "border-pine/35"
                  }`}
                >
                  {checked && <span className="h-2 w-2 rounded-full bg-emerald" />}
                </span>
                <span className="truncate">{option.label}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/**
 * Search box + filter panel used by every table. Search text has its own
 * clear (×); the panel has a "Clear all" plus a per-group "Clear".
 */
export function SearchFilterBar({
  search,
  onSearchChange,
  placeholder = "Search…",
  columns = [],
  className = "",
}: {
  search: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
  columns?: FilterColumn[];
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Fixed-position panel: never clipped by the table card's overflow.
  const { open, setOpen, panelRef, style } = usePopover(ref, {
    panelHeight: 420,
    matchWidth: false,
    align: "end",
  });

  const activeCount = columns.filter((c) => c.value).length;
  const panelCols = PANEL_COLS[Math.min(columns.length, 4)] ?? PANEL_COLS[4];
  const clearAll = () => columns.forEach((c) => c.value && c.onChange(""));

  return (
    <div
      className={`relative flex h-9 min-w-[260px] items-center gap-1 rounded-lg border border-pine/20 bg-white pl-3 pr-1 focus-within:border-emerald focus-within:ring-2 focus-within:ring-emerald/15 ${className}`}
      ref={ref}
    >
      <Search size={16} className="shrink-0" />
      <input
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink/40"
      />
      {search && (
        <button
          type="button"
          onClick={() => onSearchChange("")}
          aria-label="Clear search"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink/40 transition-colors duration-fast hover:bg-mint/50 hover:text-ink"
        >
          <X size={14} />
        </button>
      )}
      {columns.length > 0 && (
        <>
          <span className="mx-0.5 h-5 w-px shrink-0 bg-pine/10" aria-hidden />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={activeCount ? `Filters (${activeCount} active)` : "Filters"}
            className={`relative flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors duration-fast ${
              open || activeCount > 0
                ? "bg-mint/70 text-pine"
                : "text-ink/55 hover:bg-mint/40 hover:text-ink"
            }`}
          >
            <SlidersHorizontal size={15} />
            <span className="hidden sm:inline">Filters</span>
            {activeCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-pine px-1 text-2xs font-bold text-white">
                {activeCount}
              </span>
            )}
          </button>
        </>
      )}

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Filters"
          style={style}
          className={`portal-popover z-popover flex flex-col overflow-hidden ${panelCols.split(" ")[0]}`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-pine/10 px-4 py-2.5">
            <span className="text-sm font-semibold text-ink">
              Filters
              {activeCount > 0 && (
                <span className="ml-1.5 font-normal text-ink/50">· {activeCount} active</span>
              )}
            </span>
            <button
              type="button"
              onClick={clearAll}
              disabled={activeCount === 0}
              className="rounded-md px-2 py-1 text-xs font-semibold text-emerald transition-colors duration-fast hover:bg-mint/50 disabled:cursor-default disabled:text-ink/30 disabled:hover:bg-transparent"
            >
              Clear all
            </button>
          </div>
          <div
            className={`grid flex-1 grid-cols-1 gap-x-6 gap-y-4 overflow-y-auto p-4 ${panelCols.split(" ").slice(1).join(" ")}`}
          >
            {columns.map((column) => (
              <FilterGroup key={column.key} column={column} />
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-pine/10 bg-mint/15 px-4 py-2.5">
            <button
              type="button"
              onClick={clearAll}
              disabled={activeCount === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-pine/15 bg-white px-3 text-xs font-semibold text-ink/70 transition-colors duration-fast hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-pine/15 disabled:hover:bg-white disabled:hover:text-ink/70"
            >
              <X size={13} /> Clear filters
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex h-8 items-center rounded-lg bg-pine px-3 text-xs font-semibold text-white transition-colors duration-fast hover:bg-pine/90"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
