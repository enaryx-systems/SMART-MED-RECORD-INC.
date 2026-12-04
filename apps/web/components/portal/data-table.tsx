"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ChevronUp,
  ChevronDown as ChevronDownIcon,
} from "lucide-react";
import type { SortDir } from "@/lib/types/portal";
import { IconButton } from "@/components/portal/button";
import { CardHeader } from "@/components/portal/card";
import { Dropdown } from "@/components/ui/dropdown";
import { SearchFilterBar, type FilterColumn } from "@/components/portal/search-filter-bar";
import { DownloadMenu, type DownloadFormat } from "@/components/portal/download-menu";
import { exportTable } from "@/lib/utils/table-export";
import type { ExcelColumn } from "@/lib/utils/excel";
import { nodeText } from "@/lib/utils/export-text";

/**
 * The portal's one table. Every list of records renders through this, so all
 * tables share the same card, header row, cell padding, search box, filter
 * panel, sort arrows and pagination.
 *
 * Each concern is either driven by the parent (server-side) or handled here
 * (client-side), independently:
 *   - sort:   server when `onSortChange` is passed, otherwise client-side on `column.value`
 *   - paging: server when `onPageChange` is passed, otherwise client-side (`pageSize`, default 15)
 *   - search/filter: the parent's own `toolbar` when passed, otherwise a built-in
 *     search over every column's `value`, plus a filter panel built from the
 *     distinct values of columns marked `filter: true` (and any extra `filters`).
 */
export interface DataTableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** Plain value used for client-side sort, search and filter options. */
  value?: (row: T) => string | number | boolean | null | undefined;
  /** Server mode: opt in. Client mode: defaults to true when `value` is set. */
  sortable?: boolean;
  /** Offer this column's distinct values in the filter panel (client-side). */
  filter?: boolean;
  /** Include in the built-in search (default true when `value` is set). */
  searchable?: boolean;
  align?: "left" | "right" | "center";
  className?: string;
  /** Text written to downloads; defaults to `value`, then the rendered cell's text. */
  exportValue?: (row: T) => string | number | null | undefined;
  /** Leave this column out of downloads (e.g. an input-only column). */
  export?: boolean;
}

/** Guess a download column type from the header / alignment. */
function exportType(c: { header: string; align?: string }): ExcelColumn["type"] {
  if (c.align === "right") return "number";
  if (/\b(date|due|edd|created|received|delivered|paid|sent|on)\b/i.test(c.header)) return "date";
  return "text";
}

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" } as const;
const FILTER_DOTS = ["#00453A", "#00856F", "#b78a3d", "#384633"];

function HeaderCheckbox({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      className="portal-checkbox"
    />
  );
}

function toText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

function compare(a: unknown, b: unknown): number {
  const empty = (v: unknown) => v === null || v === undefined || v === "";
  if (empty(a) && empty(b)) return 0;
  if (empty(a)) return 1; // blanks always last
  if (empty(b)) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  title,
  description,
  actions,
  toolbar,
  filters = [],
  searchPlaceholder = "Search…",
  embedded = false,
  page: serverPage,
  pageSize: pageSizeProp,
  total: serverTotal,
  onPageChange,
  sortBy: serverSortBy,
  sortDir: serverSortDir,
  onSortChange,
  defaultSort,
  onRowClick,
  renderActions,
  footerRow,
  mobileFooter,
  isLoading = false,
  emptyLabel = "Nothing to show yet.",
  selectedIds,
  onToggleRow,
  onToggleAll,
  exportable = true,
  exportTitle,
  fetchAllRows,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  title?: ReactNode;
  description?: ReactNode;
  /** Buttons shown at the right of the table header. */
  actions?: ReactNode;
  /** Replaces the built-in search/filter (for pages that filter server-side). */
  toolbar?: ReactNode;
  /** Extra controlled filters added to the built-in filter panel. */
  filters?: FilterColumn[];
  searchPlaceholder?: string;
  /** Render without the outer card (when the table already sits inside a Card). */
  embedded?: boolean;
  page?: number;
  /** Rows per page (server: the API page size; client: default 15). */
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  sortBy?: string;
  sortDir?: SortDir;
  onSortChange?: (column: string) => void;
  defaultSort?: { key: string; dir: SortDir };
  onRowClick?: (row: T) => void;
  renderActions?: (row: T) => ReactNode;
  /** Optional totals row rendered in <tfoot>. */
  footerRow?: ReactNode;
  /** Phone version of `footerRow` (e.g. a stacked, labelled add form); falls back to footerRow. */
  mobileFooter?: ReactNode;
  isLoading?: boolean;
  emptyLabel?: string;
  selectedIds?: Set<string>;
  onToggleRow?: (id: string) => void;
  onToggleAll?: () => void;
  /**
   * Row checkboxes + a Download menu (CSV / Excel / PDF) in the header —
   * on by default. Downloads the ticked rows, or every row of the current
   * view when none are ticked. Turn off for editing grids.
   */
  exportable?: boolean;
  /** Title / file name for downloads (defaults to the table title). */
  exportTitle?: string;
  /** Server-paged tables: load every row of the current view for "download all". */
  fetchAllRows?: () => Promise<T[]>;
}) {
  const serverPaging = !!onPageChange;
  const serverSort = !!onSortChange;

  // ---- client-side state -------------------------------------------------
  const [search, setSearch] = useState("");
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [localSort, setLocalSort] = useState<{ key: string; dir: SortDir } | null>(
    defaultSort ?? null,
  );
  const [localPage, setLocalPage] = useState(1);

  const filterable = columns.filter((c) => c.filter && c.value);
  const searchable = columns.filter((c) => c.value && c.searchable !== false);

  const autoFilters: FilterColumn[] = filterable.map((c, i) => {
    const values = Array.from(new Set(rows.map((r) => toText(c.value!(r))).filter(Boolean))).sort(
      (a, b) => compare(a, b),
    );
    return {
      key: c.key,
      label: c.header,
      dotColor: FILTER_DOTS[i % FILTER_DOTS.length],
      value: colFilters[c.key] ?? "",
      onChange: (v: string) => {
        setColFilters((f) => ({ ...f, [c.key]: v }));
        setLocalPage(1);
      },
      options: [{ value: "", label: "All" }, ...values.map((v) => ({ value: v, label: v }))],
    };
  });

  const processed = useMemo(() => {
    let out = rows;
    const q = toolbar ? "" : search.trim().toLowerCase();
    if (q && searchable.length) {
      out = out.filter((r) =>
        searchable.some((c) => toText(c.value!(r)).toLowerCase().includes(q)),
      );
    }
    for (const c of filterable) {
      const want = colFilters[c.key];
      if (want) out = out.filter((r) => toText(c.value!(r)) === want);
    }
    if (!serverSort && localSort) {
      const col = columns.find((c) => c.key === localSort.key);
      if (col?.value) {
        const dir = localSort.dir === "asc" ? 1 : -1;
        out = [...out].sort((a, b) => dir * compare(col.value!(a), col.value!(b)));
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, search, colFilters, localSort, columns, serverSort, toolbar]);

  const pageSize = pageSizeProp ?? (serverPaging ? 20 : 15);
  const total = serverPaging ? (serverTotal ?? rows.length) : processed.length;
  const page = serverPaging ? (serverPage ?? 1) : localPage;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const visible = serverPaging
    ? processed
    : processed.slice((page - 1) * pageSize, page * pageSize);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = serverPaging
    ? Math.min(total, (page - 1) * pageSize + rows.length)
    : Math.min(total, page * pageSize);

  useEffect(() => {
    if (!serverPaging && localPage > totalPages) setLocalPage(totalPages);
  }, [serverPaging, localPage, totalPages]);

  function goTo(p: number) {
    if (serverPaging) onPageChange!(p);
    else setLocalPage(p);
  }

  const sortKey = serverSort ? serverSortBy : localSort?.key;
  const sortDir = serverSort ? serverSortDir : localSort?.dir;
  const isSortable = (c: DataTableColumn<T>) =>
    serverSort ? !!c.sortable : c.sortable !== false && !!c.value;
  const sortableCols = columns.filter(isSortable);
  function onHeaderClick(key: string) {
    if (serverSort) return onSortChange!(key);
    setLocalSort((s) =>
      s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" },
    );
    setLocalPage(1);
  }

  // ---- selection: the parent's own, or built in (for downloads) ----------
  const ownSelection = !!selectedIds && !!onToggleRow && !!onToggleAll;
  const builtInSelect = !ownSelection && exportable;
  const selectable = ownSelection || builtInSelect;
  const [picked, setPicked] = useState<Map<string, T>>(new Map());
  const isSel = (r: T) => (ownSelection ? selectedIds!.has(rowKey(r)) : picked.has(rowKey(r)));
  const toggleRow = (r: T) => {
    if (ownSelection) return onToggleRow!(rowKey(r));
    setPicked((m) => {
      const n = new Map(m);
      const k = rowKey(r);
      if (n.has(k)) n.delete(k);
      else n.set(k, r);
      return n;
    });
  };
  const selectedOnPage = selectable ? visible.filter(isSel).length : 0;
  const toggleAll = () => {
    if (ownSelection) return onToggleAll!();
    setPicked((m) => {
      const n = new Map(m);
      const allOn = visible.length > 0 && visible.every((r) => n.has(rowKey(r)));
      for (const r of visible) {
        if (allOn) n.delete(rowKey(r));
        else n.set(rowKey(r), r);
      }
      return n;
    });
  };

  // ---- downloads ---------------------------------------------------------
  const [exporting, setExporting] = useState(false);
  const exportCols = columns.filter((c) => c.export !== false);
  const cellText = (c: DataTableColumn<T>, r: T) => {
    if (c.exportValue) return c.exportValue(r) ?? null;
    if (c.value) {
      const v = c.value(r);
      return typeof v === "boolean" ? (v ? "Yes" : "No") : (v ?? null);
    }
    return nodeText(c.render(r)) || null;
  };
  async function runExport(format: DownloadFormat) {
    setExporting(true);
    try {
      const data = picked.size
        ? [...picked.values()]
        : !serverPaging
          ? processed
          : fetchAllRows
            ? await fetchAllRows()
            : rows;
      const name = exportTitle ?? (typeof title === "string" ? title : "Export");
      await exportTable(format, {
        title: name,
        fileName: `${name} ${new Date().toISOString().slice(0, 10)}`,
        meta: [
          `${data.length} row${data.length === 1 ? "" : "s"}${picked.size ? " (selected)" : ""}`,
        ],
        columns: exportCols.map((c) => ({ header: c.header, type: exportType(c) })),
        rows: data.map((r) => exportCols.map((c) => cellText(c, r))),
      });
    } finally {
      setExporting(false);
    }
  }
  const downloadControl = builtInSelect && (
    <span className="flex items-center gap-2">
      {picked.size > 0 && (
        <button
          type="button"
          onClick={() => setPicked(new Map())}
          className="text-xs font-semibold text-ink/55 hover:text-ink"
        >
          Clear
        </button>
      )}
      <DownloadMenu
        label={exporting ? "Preparing…" : picked.size ? `Download (${picked.size})` : "Download"}
        disabled={exporting || total === 0}
        onSelect={(f) => void runExport(f)}
      />
    </span>
  );
  const colCount = columns.length + (selectable ? 1 : 0) + (renderActions ? 1 : 0);

  const showBuiltInSearch =
    !toolbar && (searchable.length > 0 || autoFilters.length + filters.length > 0);
  const tools =
    toolbar ??
    (showBuiltInSearch && (
      <SearchFilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setLocalPage(1);
        }}
        placeholder={searchPlaceholder}
        columns={[...filters, ...autoFilters]}
        className="w-full sm:w-72 sm:min-w-0"
      />
    ));
  const hasHeader = title || description || actions || tools || downloadControl;

  return (
    <div
      className={
        embedded
          ? "overflow-hidden rounded-xl border border-pine/15"
          : "portal-card overflow-hidden"
      }
    >
      {hasHeader && (
        <CardHeader
          title={title}
          description={
            description ??
            (!title && !isLoading ? (
              <span className="inline-flex items-center gap-2 text-sm">
                <span className="rounded-full bg-mint/70 px-2 py-0.5 text-xs font-semibold tabular-nums text-pine">
                  {total}
                </span>
                <span className="text-ink/55">{total === 1 ? "result" : "results"}</span>
              </span>
            ) : undefined)
          }
          className={`items-center border-b border-pine/10 ${embedded ? "px-3 py-2.5" : "px-5 py-3.5"}`}
          actions={
            (tools || actions || downloadControl) && (
              <>
                {tools}
                {actions}
                {downloadControl}
              </>
            )
          }
        />
      )}
      {/* ---- phones: each row is a card of "Column: value" pairs ---- */}
      <div className="md:hidden">
        {sortableCols.length > 0 && visible.length > 1 && (
          <div className="flex items-center gap-2 border-b border-pine/10 px-3 py-2">
            <span className="text-xs text-ink/50">Sort by</span>
            <Dropdown
              size="sm"
              className="min-w-0 flex-1"
              aria-label="Sort by"
              value={sortKey ?? ""}
              placeholder="Default order"
              options={sortableCols.map((c) => ({ value: c.key, label: c.header }))}
              onChange={(k) => {
                if (serverSort) onSortChange!(k);
                else {
                  setLocalSort({ key: k, dir: localSort?.key === k ? localSort.dir : "asc" });
                  setLocalPage(1);
                }
              }}
            />
            {sortKey && (
              <IconButton
                label={sortDir === "asc" ? "Ascending" : "Descending"}
                bordered
                onClick={() => onHeaderClick(sortKey)}
                className="!h-[30px] !w-[30px]"
              >
                {sortDir === "asc" ? <ChevronUp size={14} /> : <ChevronDownIcon size={14} />}
              </IconButton>
            )}
          </div>
        )}
        {isLoading ? (
          <p className="px-4 py-6 text-sm text-ink/50">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="px-4 py-6 text-sm text-ink/50">
            {rows.length > 0 ? "No rows match your search or filters." : emptyLabel}
          </p>
        ) : (
          <ul className="space-y-2.5 bg-white p-3">
            {visible.map((row) => (
              <li
                key={rowKey(row)}
                onClick={() => onRowClick?.(row)}
                className={`rounded-xl border border-pine/10 bg-white p-3.5 shadow-panel ${
                  onRowClick ? "cursor-pointer active:bg-mint/20" : ""
                }`}
              >
                {selectable && (
                  <div className="mb-2" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label="Select row"
                      checked={isSel(row)}
                      onChange={() => toggleRow(row)}
                      className="portal-checkbox"
                    />
                  </div>
                )}
                <dl className="grid grid-cols-[minmax(0,38%)_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                  {columns.map((col) => (
                    <div key={col.key} className="contents">
                      <dt className="pt-0.5 text-xs font-medium text-ink/50">{col.header}</dt>
                      <dd className="min-w-0 break-words text-ink/80">{col.render(row)}</dd>
                    </div>
                  ))}
                </dl>
                {renderActions && (
                  <div
                    className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-pine/10 pt-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderActions(row)}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {mobileFooter ? (
          <div className="border-t border-pine/10">{mobileFooter}</div>
        ) : (
          footerRow && (
            <div className="overflow-x-auto border-t border-pine/10">
              <table className="w-full text-sm">
                <tfoot>{footerRow}</tfoot>
              </table>
            </div>
          )
        )}
      </div>

      {/* ---- tablet & desktop: the table ---- */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-pine/15 bg-white">
              {selectable && (
                <th className="portal-th w-10">
                  <HeaderCheckbox
                    checked={visible.length > 0 && selectedOnPage === visible.length}
                    indeterminate={selectedOnPage > 0 && selectedOnPage < visible.length}
                    onChange={toggleAll}
                  />
                </th>
              )}
              {columns.map((col) => {
                const align = ALIGN[col.align ?? "left"];
                return (
                  <th
                    key={col.key}
                    className={`portal-th ${align} ${col.className ?? ""}`}
                    aria-sort={
                      sortKey === col.key
                        ? sortDir === "asc"
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                  >
                    {isSortable(col) ? (
                      <button
                        type="button"
                        onClick={() => onHeaderClick(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-emerald ${sortKey === col.key ? "text-pine" : ""}`}
                      >
                        {col.header}
                        {sortKey === col.key ? (
                          sortDir === "asc" ? (
                            <ChevronUp size={13} />
                          ) : (
                            <ChevronDownIcon size={13} />
                          )
                        ) : (
                          <ChevronsUpDown size={13} />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
              {renderActions && <th className="portal-th">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="portal-td py-6 text-ink/50" colSpan={colCount}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && visible.length === 0 && (
              <tr>
                <td className="portal-td py-6 text-ink/50" colSpan={colCount}>
                  {rows.length > 0 ? "No rows match your search or filters." : emptyLabel}
                </td>
              </tr>
            )}
            {!isLoading &&
              visible.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={() => onRowClick?.(row)}
                  className={`border-b border-pine/10 last:border-b-0 ${
                    onRowClick
                      ? "cursor-pointer transition-colors duration-fast hover:bg-mint/30"
                      : "hover:bg-mint/15"
                  }`}
                >
                  {selectable && (
                    <td className="portal-td" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSel(row)}
                        onChange={() => toggleRow(row)}
                        className="portal-checkbox"
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`portal-td ${ALIGN[col.align ?? "left"]} ${col.className ?? ""}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                  {renderActions && (
                    <td className="portal-td" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-1.5">{renderActions(row)}</div>
                    </td>
                  )}
                </tr>
              ))}
          </tbody>
          {footerRow && <tfoot className="border-t border-pine/15 bg-white">{footerRow}</tfoot>}
        </table>
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-t border-pine/10 text-xs text-ink/60 ${embedded ? "px-3 py-2" : "px-5 py-3"}`}
      >
        <span>{total === 0 ? "No results" : `Showing ${from}–${to} of ${total}`}</span>
        <div className="flex items-center gap-2">
          <IconButton
            label="Previous page"
            bordered
            disabled={page <= 1}
            onClick={() => goTo(page - 1)}
            className="!h-7 !w-7"
          >
            <ChevronLeft size={14} />
          </IconButton>
          <span className="font-medium text-ink">
            Page {page} of {totalPages}
          </span>
          <IconButton
            label="Next page"
            bordered
            disabled={page >= totalPages}
            onClick={() => goTo(page + 1)}
            className="!h-7 !w-7"
          >
            <ChevronRight size={14} />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
