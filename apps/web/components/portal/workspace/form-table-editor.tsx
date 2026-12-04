"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Circle,
  FileSearch,
  Pencil,
  Plus,
  Rows3,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmModal } from "@/components/portal/confirm-modal";
import { RowMenu, type MenuItem } from "@/components/portal/row-menu";
import {
  formatPdfRef,
  newId,
  parsePdfRef,
  type Column,
  type Row,
  type Section,
} from "@/lib/types/deliverable";
import { CalendarButton } from "@/components/ui/date-picker";
import { Button } from "@/components/portal/button";

// Table sections as "form + table", like the Indexing step: a card with one
// labelled field per column on top, the rows as a read-only table below.
// Click a row to load it into the card (changes apply to that row at once,
// so Save and autosave keep working); "Done & next" walks the rows that
// still have blanks — e.g. the ones "Fill from index" created.

type TableSection = Extract<Section, { kind: "table" }>;

const BIG = "portal-textarea";

/** Text box that starts one line tall like the other fields and grows with its text. */
function GrowText({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={`${BIG} resize-none overflow-y-auto`}
    />
  );
}

/** "2024-04-10" -> "04/10/2024", and back. */
const isoToUs = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : "";
};
const usToIso = (us: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(us.trim());
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
};

/** MM/DD/YYYY box (ranges can still be typed) with a calendar picker inside it. */
function DateField({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative">
      <input
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder="MM/DD/YYYY"
        className={`${BIG} pr-10`}
      />
      <CalendarButton
        value={usToIso(value)}
        disabled={disabled}
        onPick={(iso) => onChange(isoToUs(iso))}
        className="absolute inset-y-0 right-1.5 items-center"
      />
    </div>
  );
}

const blankRow = (): Row => ({ id: newId("r"), cells: {}, pageRefs: [] });

function move<T>(list: T[], i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Row still has an empty column (or no PDF REF where one is expected). */
function hasBlanks(s: TableSection, r: Row) {
  if (r.banner !== undefined) return false;
  return (
    s.columns.some((c) => !c.humanInput && !(r.cells[c.key] ?? "").trim()) ||
    (!!s.pdfRefHeader && r.pageRefs.length === 0)
  );
}

function PdfRefField({
  pages,
  disabled,
  onChange,
  onOpenPage,
}: {
  pages: number[];
  disabled: boolean;
  onChange: (p: number[]) => void;
  onOpenPage: (p: number) => void;
}) {
  const [text, setText] = useState(formatPdfRef(pages));
  // Follow the row when another row is loaded into the card.
  useEffect(() => setText(formatPdfRef(pages)), [pages]);
  return (
    <div className="flex gap-2">
      <input
        value={text}
        disabled={disabled}
        placeholder="e.g. 4-6, 18"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const p = parsePdfRef(text);
          setText(formatPdfRef(p));
          onChange(p);
        }}
        className={`${BIG} text-[#000099]`}
      />
      {pages.length > 0 && (
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => onOpenPage(pages[0])}
          title={`Open page ${pages[0]} of the merged records`}
        >
          <FileSearch size={15} /> View
        </Button>
      )}
    </div>
  );
}

function CellInput({
  col,
  value,
  disabled,
  onChange,
}: {
  col: Column;
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  if (col.type === "multiline")
    return <GrowText value={value} disabled={disabled} onChange={onChange} />;
  if (col.type === "date")
    return <DateField value={value} disabled={disabled} onChange={onChange} />;
  return (
    <input
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      placeholder={col.type === "money" ? "$0.00" : ""}
      className={`${BIG} ${col.type === "money" ? "text-right" : ""}`}
    />
  );
}

/** One alignment per column type, shared by the header and its cells. */
const alignOf = (type?: string) =>
  type === "money" ? "text-right tabular-nums" : type === "date" ? "text-center" : "text-left";

export function FormTableEditor({
  section,
  editable,
  onChange,
  onOpenPage,
}: {
  section: TableSection;
  editable: boolean;
  onChange: (next: TableSection) => void;
  onOpenPage: (page: number) => void;
}) {
  const rows = section.rows;
  const [draft, setDraft] = useState<Row>(blankRow);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const set = (next: Row[]) => onChange({ ...section, rows: next });

  const editIndex = rows.findIndex((r) => r.id === editingId);
  const editing = editIndex >= 0 ? rows[editIndex] : null;
  const current = editing ?? draft;
  const isBanner = current.banner !== undefined;

  /** Update the row in the card: live for an existing row, local for a new one. */
  const patch = (p: Partial<Row>) => {
    if (editing) set(rows.map((r) => (r.id === editing.id ? { ...r, ...p } : r)));
    else setDraft((d) => ({ ...d, ...p }));
  };
  const setCell = (key: string, v: string) => patch({ cells: { ...current.cells, [key]: v } });

  const startEdit = (r: Row) => {
    setEditingId(r.id);
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const newEntry = (banner = false) => {
    setEditingId(null);
    setDraft(banner ? { ...blankRow(), banner: "" } : blankRow());
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const nextBlank = rows.findIndex((r, i) => i > editIndex && hasBlanks(section, r));
  const firstBlank = rows.findIndex((r) => hasBlanks(section, r));

  const add = () => {
    const empty =
      draft.banner !== undefined
        ? !draft.banner.trim()
        : section.columns.every((c) => !(draft.cells[c.key] ?? "").trim()) &&
          draft.pageRefs.length === 0;
    if (empty) return;
    set([...rows, draft]);
    setDraft(blankRow());
  };

  let serial = 0;
  const serialOf = new Map<string, number>();
  rows.forEach((r) => {
    if (r.banner === undefined) serialOf.set(r.id, ++serial);
  });

  /** Row actions, shared by the phone cards and the desktop table. */
  const rowMenuItems = (r: (typeof rows)[number], i: number): MenuItem[] => [
    { label: "Edit", icon: Pencil, onClick: () => startEdit(r) },
    ...(r.banner === undefined
      ? [
          {
            label: r.verified ? "Mark not verified" : "Mark verified",
            icon: r.verified ? Circle : CheckCircle2,
            onClick: () =>
              set(rows.map((x) => (x.id === r.id ? { ...x, verified: !x.verified } : x))),
          },
        ]
      : []),
    { label: "Move up", icon: ArrowUp, disabled: i === 0, onClick: () => set(move(rows, i, -1)) },
    {
      label: "Move down",
      icon: ArrowDown,
      disabled: i === rows.length - 1,
      onClick: () => set(move(rows, i, 1)),
    },
    { label: "Delete", icon: Trash2, danger: true, onClick: () => setDeleting(r) },
  ];

  return (
    <div className="space-y-4">
      {/* ---------------- the form card */}
      {editable && (
        <div
          ref={cardRef}
          className={`portal-card portal-card-pad scroll-mt-28 ${editing ? "!border-emerald/50 ring-2 ring-emerald/10" : ""}`}
        >
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-pine">
              {editing
                ? isBanner
                  ? "Editing banner row"
                  : `Editing entry ${serialOf.get(editing.id)}${editing.cells.date ? ` · ${editing.cells.date}` : ""}`
                : isBanner
                  ? "New banner row"
                  : "Add an entry"}
            </h4>
            {editing && hasBlanks(section, editing) && (
              <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-semibold text-gold">
                Needs details
              </span>
            )}
            {editing && (
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => newEntry()}>
                <X size={13} /> Close
              </Button>
            )}
          </div>

          {isBanner ? (
            <label className="block max-w-2xl">
              <span className="portal-field-label">Banner text</span>
              <input
                value={current.banner ?? ""}
                onChange={(e) => patch({ banner: e.target.value })}
                placeholder="e.g. Examination by Mr. Smith"
                className={`${BIG} font-semibold`}
              />
            </label>
          ) : (
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
              {section.columns.map((c) => (
                <label key={c.key} className="block">
                  <span className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-pine">
                    {c.header.charAt(0) + c.header.slice(1).toLowerCase()}
                    {c.humanInput && (
                      <span className="rounded bg-gold/15 px-1.5 py-0.5 text-2xs font-bold text-gold">
                        Human input
                      </span>
                    )}
                  </span>
                  <CellInput
                    col={c}
                    value={current.cells[c.key] ?? ""}
                    disabled={!editable}
                    onChange={(v) => setCell(c.key, v)}
                  />
                </label>
              ))}
              {section.pdfRefHeader && (
                <label className="block">
                  <span className="portal-field-label">{section.pdfRefHeader}</span>
                  <PdfRefField
                    pages={current.pageRefs}
                    disabled={!editable}
                    onChange={(p) => patch({ pageRefs: p })}
                    onOpenPage={onOpenPage}
                  />
                </label>
              )}
              <label className="block sm:col-span-2 xl:col-span-3">
                <span className="portal-field-label">
                  Comment{" "}
                  <span className="font-normal text-ink/50">
                    (optional — exported in red italics as “*Comments”)
                  </span>
                </span>
                <input
                  value={current.comment ?? ""}
                  onChange={(e) => patch({ comment: e.target.value || undefined })}
                  placeholder="Contradiction, discrepancy, missing record, clarification…"
                  className={`${BIG} italic text-red-600 placeholder:not-italic placeholder:text-ink/40`}
                />
              </label>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-pine/10 pt-4">
            {editing ? (
              <>
                <Button variant="secondary" size="md" onClick={() => newEntry()}>
                  <Plus size={15} /> New entry
                </Button>
                <span className="text-xs text-ink/50">Changes apply to the row as you type.</span>
                <Button
                  className="ml-auto"
                  onClick={() => (nextBlank >= 0 ? startEdit(rows[nextBlank]) : newEntry())}
                >
                  {nextBlank >= 0 ? (
                    <>
                      Done &amp; next <ArrowRight size={15} />
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={15} /> Done
                    </>
                  )}
                </Button>
              </>
            ) : (
              <>
                {!isBanner && firstBlank >= 0 && (
                  <Button
                    variant="secondary"
                    size="md"
                    className="!border-gold/40 !text-gold"
                    onClick={() => startEdit(rows[firstBlank])}
                  >
                    <Pencil size={14} /> Fill next row needing details
                  </Button>
                )}
                {isBanner && (
                  <Button variant="ghost" size="sm" onClick={() => newEntry()}>
                    Cancel
                  </Button>
                )}
                <Button className="ml-auto" onClick={add}>
                  <Plus size={15} /> Add to table
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------------- the rows: phones get one card per row */}
      <ul className="space-y-2.5 md:hidden">
        {rows.length === 0 && (
          <li className="rounded-xl border border-pine/20 px-3 py-8 text-center text-sm italic text-ink/40">
            No entries yet — add one above{editable ? " or use “Fill from index”" : ""}.
          </li>
        )}
        {rows.map((r, i) => {
          const active = r.id === editingId;
          const menu = editable && (
            <span onClick={(e) => e.stopPropagation()}>
              <RowMenu
                label={r.banner !== undefined ? "Banner row" : `Entry ${serialOf.get(r.id)}`}
                items={rowMenuItems(r, i)}
              />
            </span>
          );
          if (r.banner !== undefined)
            return (
              <li
                key={r.id}
                onClick={editable ? () => startEdit(r) : undefined}
                className={`flex items-center justify-between gap-2 rounded-xl bg-[#DEEAF6] px-3 py-2.5 text-sm font-bold ${active ? "outline outline-2 outline-emerald" : ""}`}
              >
                <span className="min-w-0 flex-1 text-center">
                  {r.banner || <span className="font-normal italic text-ink/40">Empty banner</span>}
                </span>
                {menu}
              </li>
            );
          const blanks = hasBlanks(section, r);
          return (
            <li
              key={r.id}
              onClick={editable ? () => startEdit(r) : undefined}
              className={`rounded-xl border border-pine/15 p-3 shadow-panel ${
                active ? "bg-emerald/10" : r.verified ? "bg-emerald/5" : "bg-white"
              } ${editable ? "cursor-pointer" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs text-ink/50">
                  {section.serial && <span>#{serialOf.get(r.id)}</span>}
                  {blanks && (
                    <span className="rounded-full bg-gold/15 px-1.5 text-2xs font-semibold text-gold">
                      needs details
                    </span>
                  )}
                </span>
                {menu}
              </div>
              <dl className="mt-1.5 grid grid-cols-[minmax(0,35%)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                {section.columns.map((c) => {
                  const v = (r.cells[c.key] ?? "").trim();
                  return (
                    <div key={c.key} className="contents">
                      <dt className="text-xs font-medium text-ink/50">{c.header}</dt>
                      <dd className="min-w-0 break-words">
                        {v ? (
                          <span className="line-clamp-6 whitespace-pre-wrap">{v}</span>
                        ) : (
                          <span className="text-ink/25">—</span>
                        )}
                      </dd>
                    </div>
                  );
                })}
                {section.pdfRefHeader && (
                  <>
                    <dt className="text-xs font-medium text-ink/50">{section.pdfRefHeader}</dt>
                    <dd className="text-[#000099]">
                      {formatPdfRef(r.pageRefs) || <span className="text-ink/25">—</span>}
                    </dd>
                  </>
                )}
              </dl>
              {r.comment?.trim() && (
                <p className="mt-2 text-xs italic text-red-600">*Comments: {r.comment}</p>
              )}
            </li>
          );
        })}
      </ul>

      {/* ---------------- tablet & desktop: the template table */}
      <div className="hidden overflow-x-auto rounded-xl border border-pine/20 md:block">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="bg-[#BDD6EE] text-left text-xs font-bold uppercase tracking-wide text-ink">
              {section.serial && <th className="w-14 px-4 py-3 text-center">S.No</th>}
              {section.columns.map((c) => (
                <th key={c.key} className={`px-4 py-3 ${alignOf(c.type)}`}>
                  {c.header}
                </th>
              ))}
              {section.pdfRefHeader && (
                <th className="w-28 px-4 py-3 text-center">{section.pdfRefHeader}</th>
              )}
              {editable && <th className="w-24 px-4 py-3 text-center">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={section.columns.length + 3}
                  className="px-3 py-8 text-center text-sm italic text-ink/40"
                >
                  No entries yet — add one above{editable ? " or use “Fill from index”" : ""}.
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const active = r.id === editingId;
              const span =
                section.columns.length + (section.serial ? 1 : 0) + (section.pdfRefHeader ? 1 : 0);
              const tools = editable && (
                <td
                  className="px-4 py-1.5 text-center align-middle"
                  onClick={(e) => e.stopPropagation()}
                >
                  <RowMenu
                    label={r.banner !== undefined ? "Banner row" : `Entry ${serialOf.get(r.id)}`}
                    items={rowMenuItems(r, i)}
                  />
                </td>
              );
              if (r.banner !== undefined)
                return (
                  <tr
                    key={r.id}
                    onClick={editable ? () => startEdit(r) : undefined}
                    className={`bg-[#DEEAF6] ${editable ? "cursor-pointer" : ""} ${active ? "outline outline-2 -outline-offset-2 outline-emerald" : ""}`}
                  >
                    <td colSpan={span} className="px-4 py-3 text-center font-bold">
                      {r.banner || (
                        <span className="font-normal italic text-ink/40">Empty banner</span>
                      )}
                    </td>
                    {tools}
                  </tr>
                );
              const blanks = hasBlanks(section, r);
              return (
                <tr
                  key={r.id}
                  onClick={editable ? () => startEdit(r) : undefined}
                  className={`border-t border-pine/10 align-middle ${editable ? "cursor-pointer hover:bg-mint/30" : ""} ${
                    active ? "bg-emerald/10" : r.verified ? "bg-emerald/5" : ""
                  }`}
                >
                  {section.serial && (
                    <td className="px-4 py-3 text-center text-xs text-ink/50">
                      {serialOf.get(r.id)}
                    </td>
                  )}
                  {section.columns.map((c, ci) => {
                    const v = (r.cells[c.key] ?? "").trim();
                    return (
                      <td key={c.key} className={`px-4 py-3 ${alignOf(c.type)}`}>
                        {v ? (
                          <span className="line-clamp-4 whitespace-pre-wrap">{v}</span>
                        ) : (
                          <span className="text-ink/25">—</span>
                        )}
                        {ci === 0 && blanks && (
                          <span className="mt-1 block w-fit rounded-full [td.text-center_&]:mx-auto [td.text-right_&]:ml-auto bg-gold/15 px-1.5 text-2xs font-semibold text-gold">
                            needs details
                          </span>
                        )}
                        {ci === section.columns.length - 1 && r.comment?.trim() && (
                          <span className="mt-1 block text-xs italic text-red-600">
                            *Comments: {r.comment}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  {section.pdfRefHeader && (
                    <td className="px-4 py-3 text-center text-[#000099]">
                      {formatPdfRef(r.pageRefs) || <span className="text-ink/25">—</span>}
                    </td>
                  )}
                  {tools}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={!!deleting}
        title="Delete this row?"
        description={
          deleting?.banner !== undefined
            ? `Are you sure you want to delete the banner row “${deleting?.banner || "empty"}”?`
            : `Are you sure you want to delete entry ${deleting ? serialOf.get(deleting.id) : ""}${deleting?.cells.date ? ` (${deleting.cells.date})` : ""}? This can't be undone once saved.`
        }
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          if (!deleting) return;
          if (deleting.id === editingId) newEntry();
          set(rows.filter((x) => x.id !== deleting.id));
          setDeleting(null);
        }}
        onClose={() => setDeleting(null)}
      />

      {editable && (
        <Button variant="dashed" size="sm" onClick={() => newEntry(true)}>
          <Rows3 size={13} /> Add banner row
        </Button>
      )}
    </div>
  );
}
