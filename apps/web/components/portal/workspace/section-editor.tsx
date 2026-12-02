"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  FileSearch,
  MessageSquareWarning,
  Plus,
  Rows3,
  Trash2,
} from "lucide-react";
import {
  formatPdfRef,
  newId,
  parsePdfRef,
  type Field,
  type Para,
  type Row,
  type Section,
} from "@/lib/types/deliverable";
import { EventsEditor } from "@/components/portal/workspace/events-editor";
import { GuidelineBox } from "@/components/portal/workspace/chronology-header";

// Editors for each section kind of a deliverable. Structure (columns, fixed
// rows, template text) is locked; staff fill values, PDF REFs, comments, and
// tick rows as verified against the source page.

export interface EditorProps<S extends Section = Section> {
  /** Chronology only: General Instructions shown inside the guideline box. */
  guideline?: { generalLines: string[]; emphasis: { text: string; underline?: boolean }[] };
  section: S;
  editable: boolean;
  onChange: (next: S) => void;
  onOpenPage: (page: number) => void;
}

const INPUT =
  "w-full rounded-md border border-pine/20 bg-white px-2 py-1.5 text-sm text-ink outline-none focus:border-emerald focus:ring-2 focus:ring-emerald/10 disabled:bg-transparent disabled:border-transparent";

function move<T>(list: T[], i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Textarea that grows with its content (spreadsheet cells, prose). */
function AutoText({
  value,
  onChange,
  disabled,
  placeholder,
  className = "",
  minRows = 1,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  minRows?: number;
}) {
  const rows = Math.max(
    minRows,
    Math.min(18, value.split("\n").length + Math.floor(value.length / 90)),
  );
  return (
    <textarea
      rows={rows}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${INPUT} resize-y leading-snug ${className}`}
    />
  );
}

/** PDF REF input: type "4-6, 18"; normalised on blur; click to view source. */
function PdfRefInput({
  pages,
  onChange,
  disabled,
  onOpenPage,
}: {
  pages: number[];
  onChange: (pages: number[]) => void;
  disabled?: boolean;
  onOpenPage: (page: number) => void;
}) {
  const [text, setText] = useState(formatPdfRef(pages));
  useEffect(() => setText(formatPdfRef(pages)), [pages]);
  return (
    <div className="flex items-center gap-1">
      <input
        value={text}
        disabled={disabled}
        placeholder="4-6, 18"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const parsed = parsePdfRef(text);
          setText(formatPdfRef(parsed));
          if (formatPdfRef(parsed) !== formatPdfRef(pages)) onChange(parsed);
        }}
        className={`${INPUT} w-24 text-[#000099]`}
      />
      {pages.length > 0 && (
        <button
          type="button"
          title={`Open page ${pages[0]} of the merged records`}
          onClick={() => onOpenPage(pages[0])}
          className="rounded p-1 text-emerald hover:bg-mint"
        >
          <FileSearch size={14} />
        </button>
      )}
    </div>
  );
}

function RowTools({
  verified,
  hasComment,
  editable,
  onVerify,
  onComment,
  onUp,
  onDown,
  onDelete,
}: {
  verified?: boolean;
  hasComment: boolean;
  editable: boolean;
  onVerify: () => void;
  onComment: () => void;
  onUp?: () => void;
  onDown?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        disabled={!editable}
        title={verified ? "Verified against source" : "Mark verified against source"}
        onClick={onVerify}
        className={`rounded p-1 ${verified ? "text-emerald" : "text-ink/30 hover:text-emerald"}`}
      >
        {verified ? <CheckCircle2 size={15} /> : <Circle size={15} />}
      </button>
      {editable && (
        <>
          <button
            type="button"
            title="Add / edit red-italic comment"
            onClick={onComment}
            className={`rounded p-1 ${hasComment ? "text-red-600" : "text-ink/30 hover:text-red-600"}`}
          >
            <MessageSquareWarning size={15} />
          </button>
          {onUp && (
            <button
              type="button"
              title="Move up"
              onClick={onUp}
              className="rounded p-1 text-ink/30 hover:text-pine"
            >
              <ArrowUp size={14} />
            </button>
          )}
          {onDown && (
            <button
              type="button"
              title="Move down"
              onClick={onDown}
              className="rounded p-1 text-ink/30 hover:text-pine"
            >
              <ArrowDown size={14} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              title="Delete"
              onClick={onDelete}
              className="rounded p-1 text-ink/30 hover:text-red-600"
            >
              <Trash2 size={14} />
            </button>
          )}
        </>
      )}
    </div>
  );
}

function CommentBox({
  value,
  editable,
  onChange,
}: {
  value?: string;
  editable: boolean;
  onChange: (v: string | undefined) => void;
}) {
  if (value === undefined) return null;
  return (
    <div className="mt-1 flex items-start gap-1">
      <span className="pt-1.5 text-xs font-semibold italic text-red-600">*Comments:</span>
      <AutoText
        value={value}
        disabled={!editable}
        onChange={(v) => onChange(v)}
        className="italic text-red-600"
        placeholder="Contradiction, discrepancy, missing record, clarification…"
      />
    </div>
  );
}

// ------------------------------------------------------------------ kinds

function StaticEditor({ section, guideline }: EditorProps<Extract<Section, { kind: "static" }>>) {
  if (section.id === "guideline") {
    return (
      <GuidelineBox
        title={section.title}
        text={section.text}
        generalLines={guideline?.generalLines}
        emphasis={guideline?.emphasis}
      />
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-pine/25 bg-mint/20 p-4">
      {section.title && <h4 className="mb-2 text-sm font-bold text-pine">{section.title}</h4>}
      <p className="whitespace-pre-wrap text-xs leading-relaxed text-ink/70">{section.text}</p>
      <p className="mt-2 text-[10px] uppercase tracking-wide text-ink/40">Standard template text</p>
    </div>
  );
}

function FieldsEditor({
  section,
  editable,
  onChange,
}: EditorProps<Extract<Section, { kind: "fields" }>>) {
  const set = (i: number, patch: Partial<Field>) =>
    onChange({
      ...section,
      fields: section.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)),
    });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {section.fields.map((f, i) => (
        <label key={f.key} className={f.multiline ? "sm:col-span-2" : ""}>
          <span className="mb-1 flex items-center gap-2 text-xs font-semibold text-ink/70">
            {f.label}
            {f.humanInput && (
              <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-gold">
                Human input — never AI
              </span>
            )}
          </span>
          {f.multiline ? (
            <AutoText
              value={f.value}
              disabled={!editable}
              minRows={2}
              onChange={(v) => set(i, { value: v })}
            />
          ) : (
            <input
              value={f.value}
              disabled={!editable}
              onChange={(e) => set(i, { value: e.target.value })}
              className={INPUT}
            />
          )}
          {f.humanInput && editable && !f.value.trim() && (
            <span className="mt-1 flex items-center gap-1.5 text-[11px] text-ink/60">
              <input
                type="checkbox"
                checked={!!f.blankOk}
                onChange={(e) => set(i, { blankOk: e.target.checked })}
                className="accent-emerald"
              />
              Leave blank deliberately
            </span>
          )}
        </label>
      ))}
    </div>
  );
}

function ParagraphsEditor({
  section,
  editable,
  onChange,
  onOpenPage,
}: EditorProps<Extract<Section, { kind: "paragraphs" | "list" }>>) {
  const items = section.items;
  const set = (next: Para[]) => onChange({ ...section, items: next } as typeof section);
  const patch = (i: number, p: Partial<Para>) =>
    set(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const isList = section.kind === "list";
  return (
    <div className="space-y-3">
      {items.length === 0 && <p className="text-sm italic text-ink/40">Nothing here yet.</p>}
      {items.map((p, i) => (
        <div
          key={p.id}
          className={`rounded-xl border p-3 ${p.verified ? "border-emerald/40 bg-emerald/5" : "border-pine/15 bg-white"}`}
        >
          <div className="flex items-start gap-2">
            {isList && <span className="pt-2 text-pine">•</span>}
            <div className="flex-1">
              <AutoText
                value={p.text}
                disabled={!editable}
                minRows={isList ? 1 : 3}
                onChange={(v) => patch(i, { text: v })}
                placeholder={
                  isList
                    ? "Item"
                    : "On <Month D, YYYY>, Mr./Ms. <Surname> presented to <provider>, at <facility>…"
                }
              />
              <CommentBox
                value={p.comment}
                editable={editable}
                onChange={(v) => patch(i, { comment: v })}
              />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] text-ink/50">
              <span>
                {section.kind === "paragraphs" ? (section.refLabel ?? "PDF REF") : "PDF REF"}
              </span>
              <PdfRefInput
                pages={p.pageRefs}
                disabled={!editable}
                onOpenPage={onOpenPage}
                onChange={(pages) => patch(i, { pageRefs: pages })}
              />
            </div>
            <RowTools
              verified={p.verified}
              hasComment={p.comment !== undefined}
              editable={editable}
              onVerify={() => patch(i, { verified: !p.verified })}
              onComment={() => patch(i, { comment: p.comment === undefined ? "" : undefined })}
              onUp={i > 0 ? () => set(move(items, i, -1)) : undefined}
              onDown={i < items.length - 1 ? () => set(move(items, i, 1)) : undefined}
              onDelete={() => set(items.filter((_, j) => j !== i))}
            />
          </div>
        </div>
      ))}
      {editable && (
        <button
          type="button"
          onClick={() => set([...items, { id: newId("p"), text: "", pageRefs: [] }])}
          className="inline-flex items-center gap-1 rounded-lg border-2 border-dashed border-pine/25 px-3 py-1.5 text-xs font-semibold text-pine hover:bg-mint/40"
        >
          <Plus size={13} /> {isList ? "Add item" : "Add paragraph"}
        </button>
      )}
    </div>
  );
}

function TableEditor({
  section,
  editable,
  onChange,
  onOpenPage,
}: EditorProps<Extract<Section, { kind: "table" }>>) {
  const rows = section.rows;
  const set = (next: Row[]) => onChange({ ...section, rows: next });
  const patch = (i: number, p: Partial<Row>) =>
    set(rows.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const cell = (i: number, key: string, value: string) =>
    patch(i, { cells: { ...rows[i].cells, [key]: value } });
  const fixed = !!section.fixedRows;
  const labelKey = section.columns[0].key;
  const hasBanners =
    rows.some((r) => r.banner) || ["detailed", "segments", "timeline"].includes(section.id);
  let serial = 0;

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-pine/20">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#BDD6EE] text-left text-[11px] font-bold uppercase tracking-wide text-ink">
              {section.serial && <th className="w-10 border-b border-pine/20 px-2 py-2">S.NO</th>}
              {section.columns.map((c) => (
                <th
                  key={c.key}
                  className="border-b border-pine/20 px-2 py-2"
                  style={{ minWidth: `${Math.max(6, (c.width ?? 20) * 0.55)}rem` }}
                >
                  {c.header}
                  {c.humanInput && (
                    <span className="ml-1 rounded bg-gold/20 px-1 text-[9px] text-gold">HUMAN</span>
                  )}
                </th>
              ))}
              {section.pdfRefHeader && (
                <th className="w-36 border-b border-pine/20 px-2 py-2">{section.pdfRefHeader}</th>
              )}
              <th className="w-32 border-b border-pine/20 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              if (r.banner !== undefined) {
                return (
                  <tr key={r.id} className="bg-[#DEEAF6]">
                    <td
                      colSpan={
                        section.columns.length +
                        (section.serial ? 1 : 0) +
                        (section.pdfRefHeader ? 1 : 0)
                      }
                      className="px-2 py-1.5"
                    >
                      <AutoText
                        value={r.banner}
                        disabled={!editable}
                        onChange={(v) => patch(i, { banner: v })}
                        className="text-center font-bold italic"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <RowTools
                        hasComment={false}
                        editable={editable}
                        onVerify={() => undefined}
                        onComment={() => undefined}
                        onUp={i > 0 ? () => set(move(rows, i, -1)) : undefined}
                        onDown={i < rows.length - 1 ? () => set(move(rows, i, 1)) : undefined}
                        onDelete={() => set(rows.filter((_, j) => j !== i))}
                      />
                    </td>
                  </tr>
                );
              }
              serial++;
              return (
                <tr
                  key={r.id}
                  className={`align-top ${r.verified ? "bg-emerald/5" : i % 2 ? "bg-mint/10" : "bg-white"}`}
                >
                  {section.serial && <td className="px-2 py-2 text-xs text-ink/50">{serial}</td>}
                  {section.columns.map((c, ci) => (
                    <td key={c.key} className="px-1 py-1">
                      {fixed && c.key === labelKey ? (
                        <span className="block px-1 py-1.5 text-sm font-semibold text-ink">
                          {r.cells[c.key]}
                        </span>
                      ) : c.key === "events" && section.id === "detailed" ? (
                        <EventsEditor
                          value={r.cells[c.key] ?? ""}
                          disabled={!editable}
                          onChange={(v) => cell(i, c.key, v)}
                        />
                      ) : c.type === "multiline" ? (
                        <AutoText
                          value={r.cells[c.key] ?? ""}
                          disabled={!editable}
                          minRows={2}
                          onChange={(v) => cell(i, c.key, v)}
                        />
                      ) : (
                        <input
                          value={r.cells[c.key] ?? ""}
                          disabled={!editable}
                          placeholder={
                            c.type === "date" ? "MM/DD/YYYY" : c.type === "money" ? "$0.00" : ""
                          }
                          onChange={(e) => cell(i, c.key, e.target.value)}
                          className={`${INPUT} ${c.type === "money" ? "text-right" : ""}`}
                        />
                      )}
                      {ci === section.columns.length - 1 && (
                        <CommentBox
                          value={r.comment}
                          editable={editable}
                          onChange={(v) => patch(i, { comment: v })}
                        />
                      )}
                    </td>
                  ))}
                  {section.pdfRefHeader && (
                    <td className="px-1 py-1">
                      <PdfRefInput
                        pages={r.pageRefs}
                        disabled={!editable}
                        onOpenPage={onOpenPage}
                        onChange={(pages) => patch(i, { pageRefs: pages })}
                      />
                    </td>
                  )}
                  <td className="px-1 py-1">
                    <RowTools
                      verified={r.verified}
                      hasComment={r.comment !== undefined}
                      editable={editable}
                      onVerify={() => patch(i, { verified: !r.verified })}
                      onComment={() =>
                        patch(i, { comment: r.comment === undefined ? "" : undefined })
                      }
                      onUp={!fixed && i > 0 ? () => set(move(rows, i, -1)) : undefined}
                      onDown={
                        !fixed && i < rows.length - 1 ? () => set(move(rows, i, 1)) : undefined
                      }
                      onDelete={!fixed ? () => set(rows.filter((_, j) => j !== i)) : undefined}
                    />
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={section.columns.length + 3}
                  className="px-3 py-6 text-center text-sm italic text-ink/40"
                >
                  No rows yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {editable && !fixed && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => set([...rows, { id: newId("r"), cells: {}, pageRefs: [] }])}
            className="inline-flex items-center gap-1 rounded-lg border-2 border-dashed border-pine/25 px-3 py-1.5 text-xs font-semibold text-pine hover:bg-mint/40"
          >
            <Plus size={13} /> Add row
          </button>
          {hasBanners && (
            <button
              type="button"
              onClick={() =>
                set([...rows, { id: newId("b"), cells: {}, pageRefs: [], banner: "" }])
              }
              className="inline-flex items-center gap-1 rounded-lg border-2 border-dashed border-pine/25 px-3 py-1.5 text-xs font-semibold text-pine hover:bg-mint/40"
            >
              <Rows3 size={13} /> Add banner row
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SectionEditor(props: EditorProps) {
  const { section } = props;
  const title = "title" in section ? section.title : undefined;
  let body: React.ReactNode;
  switch (section.kind) {
    case "static":
      body = <StaticEditor {...(props as EditorProps<typeof section>)} />;
      break;
    case "fields":
      body = <FieldsEditor {...(props as EditorProps<typeof section>)} />;
      break;
    case "paragraphs":
    case "list":
      body = <ParagraphsEditor {...(props as EditorProps<typeof section>)} />;
      break;
    case "table":
      body = <TableEditor {...(props as EditorProps<typeof section>)} />;
      break;
  }
  return (
    <section id={`sec-${section.id}`} className="scroll-mt-24">
      {title && section.kind !== "static" && (
        <h3 className="mb-3 text-base font-bold text-pine">{title}</h3>
      )}
      {body}
    </section>
  );
}

/** Count of rows/paragraphs and how many are verified, for the progress bar. */
export function verificationProgress(sections: Section[]) {
  let total = 0;
  let verified = 0;
  for (const s of sections) {
    const items =
      s.kind === "table"
        ? s.rows.filter((r) => r.banner === undefined)
        : s.kind === "paragraphs" || s.kind === "list"
          ? s.items
          : [];
    total += items.length;
    verified += items.filter((x) => x.verified).length;
  }
  return { total, verified };
}
