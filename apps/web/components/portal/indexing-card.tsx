"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSearch, ListOrdered, Pencil, Plus, Trash2, X } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  addIndexEntry,
  deleteIndexEntry,
  downloadIndexWorkbook,
  fetchCaseIndex,
  updateIndexEntry,
  type IndexEntry,
  type IndexEntryInput,
} from "@/lib/api/indexing";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { formatPdfRef, localToday, parsePdfRef, usDate } from "@/lib/types/deliverable";
import { useMmrSplit } from "@/components/portal/mmr-split";
import { Button, IconButton, SegmentedControl } from "@/components/portal/button";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/ui/combobox";

// Indexing sheet as a form: the template's columns are labelled fields in
// one card (Occurrence is a dropdown of the fixed document-type list); each
// added document becomes one row of the index table below. F/NF is required
// — yellow in the firm's template. Page Count is calculated from the PDF REF.

const card = "portal-card portal-card-pad";
const HEAD =
  "border border-white/30 bg-[#0066CC] px-2 py-2 text-center text-xs font-bold leading-tight text-white";

const COLUMNS = [
  { key: "date", label: "Date", required: true, width: "w-[9.5rem]" },
  { key: "provider", label: "Provider", required: true, width: "w-48" },
  { key: "occurrence", label: "Occurrence", required: true, width: "w-56" },
  { key: "refs", label: "PDF REF", required: true, width: "w-24" },
  { key: "count", label: "Page Count", width: "w-16" },
  { key: "focus", label: "F/NF", required: true, width: "w-20" },
  { key: "hw", label: "Comments (HW)", width: "w-32" },
  { key: "dup", label: "Comments (Duplicate)", width: "w-28" },
  { key: "general", label: "General Comments", width: "w-44" },
  { key: "coder", label: "Coded By", width: "w-32" },
] as const;

const BIG = "portal-input";

/** A labelled form field: label above, required marked with a red asterisk. */
function Field({
  label,
  required,
  className = "",
  children,
}: {
  label: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <span className="portal-field-label">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </span>
      {children}
    </div>
  );
}

const hhmm = (h: number) => {
  const mins = Math.round(h * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};

interface FormState {
  date: string;
  dateUnknown: boolean;
  provider: string;
  occurrence: string;
  occurrenceDetail: string;
  refs: string;
  focus: "" | "F" | "NF";
  handwritten: string;
  duplicateOf: string;
  generalComment: string;
  codedById: string;
}

const EMPTY: FormState = {
  date: "",
  dateUnknown: false,
  provider: "",
  occurrence: "",
  occurrenceDetail: "",
  refs: "",
  focus: "F",
  handwritten: "",
  duplicateOf: "",
  generalComment: "",
  codedById: "",
};

const fromEntry = (e: IndexEntry): FormState => ({
  date: e.date ? e.date.slice(0, 10) : "",
  dateUnknown: e.dateUnknown,
  provider: e.provider,
  occurrence: e.occurrence,
  occurrenceDetail: e.occurrenceDetail ?? "",
  refs: formatPdfRef(e.pageRefs),
  focus: e.focus ? "F" : "NF",
  handwritten: e.handwritten ?? "",
  duplicateOf: e.duplicateOf ?? "",
  generalComment: e.generalComment ?? "",
  codedById: e.codedById ?? "",
});

export function IndexingCard({ caseId, editable }: { caseId: string; editable: boolean }) {
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const split = useMmrSplit();
  const { data, isLoading } = useQuery({
    queryKey: ["case-index", caseId],
    queryFn: () => fetchCaseIndex(caseId),
  });
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [order, setOrder] = useState<"mmr" | "date">("mmr");
  const [showMissing, setShowMissing] = useState(false);
  const refsRef = useRef<HTMLInputElement>(null);
  const coderName = useMemo(
    () => new Map((data?.coders ?? []).map((c) => [c.id, c.name])),
    [data?.coders],
  );
  const set = (patch: Partial<FormState>) => {
    setError("");
    setShowMissing(false);
    setForm((f) => ({ ...f, ...patch }));
  };
  const pages = parsePdfRef(form.refs);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["case-index", caseId] });

  const toInput = (): IndexEntryInput => ({
    date: form.dateUnknown ? null : form.date || null,
    dateUnknown: form.dateUnknown,
    provider: form.provider.trim(),
    occurrence: form.occurrence,
    occurrenceDetail: form.occurrenceDetail.trim() || null,
    pageRefs: pages,
    focus: form.focus === "F",
    handwritten: form.handwritten || null,
    duplicateOf: form.duplicateOf.trim() || null,
    generalComment: form.generalComment.trim() || null,
    codedById: form.codedById || user?.id || null,
  });

  const save = useMutation({
    mutationFn: () =>
      editingId ? updateIndexEntry(editingId, toInput()) : addIndexEntry(caseId, toInput()),
    onSuccess: () => {
      // Ready for the next document: keep date, provider and coder (often the
      // same visit), pre-fill the next page not yet indexed, focus Occurrence.
      const justSaved = new Set(pages);
      const taken = new Set([
        ...(data?.entries ?? []).filter((e) => e.id !== editingId).flatMap((e) => e.pageRefs),
        ...justSaved,
      ]);
      let next = 1;
      const max = data?.mmrPageCount ?? 0;
      while (next <= max && taken.has(next)) next++;
      setForm((f) => ({
        ...EMPTY,
        date: f.date,
        dateUnknown: f.dateUnknown,
        provider: f.provider,
        codedById: f.codedById,
        refs: next <= max ? String(next) : "",
      }));
      setEditingId(null);
      setError("");
      setShowMissing(false);
      invalidate();
      setTimeout(() => refsRef.current?.focus(), 0);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not save."),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteIndexEntry(id),
    onSuccess: invalidate,
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not delete."),
  });
  const download = useMutation({
    mutationFn: () => downloadIndexWorkbook(caseId),
    onError: (err) => setError(err instanceof ApiError ? err.message : "Download failed."),
  });

  if (isLoading || !data) return <div className={card}>Loading index…</div>;
  const s = data.summary;

  const missing = [
    !form.dateUnknown && !form.date && "Date",
    !form.provider.trim() && "Provider",
    !form.occurrence && "Occurrence",
    pages.length === 0 && "PDF REF",
    !form.focus && "F/NF",
  ].filter(Boolean) as string[];

  const need = (field: string) =>
    showMissing && missing.includes(field) ? " !border-red-500 ring-2 ring-red-200" : "";

  const nextFree = () => {
    const taken = new Set(
      data.entries.filter((e) => e.id !== editingId).flatMap((e) => e.pageRefs),
    );
    let p = 1;
    while (p <= data.mmrPageCount && taken.has(p)) p++;
    return p <= data.mmrPageCount ? String(p) : "";
  };

  const rows = [...data.entries].sort((a, b) =>
    order === "mmr"
      ? (a.pageRefs[0] ?? 0) - (b.pageRefs[0] ?? 0)
      : (a.date ?? "9999").localeCompare(b.date ?? "9999") ||
        (a.pageRefs[0] ?? 0) - (b.pageRefs[0] ?? 0),
  );
  const totals = s.phaseIV.reduce(
    (t, r) => ({ pages: t.pages + r.pages, f: t.f + r.focusHours, nf: t.nf + r.nonFocusHours }),
    { pages: 0, f: 0, nf: 0 },
  );

  return (
    <div className={card}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ListOrdered size={18} />
        <h3 className="portal-section-title text-pine">Indexing</h3>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            data.mmrPageCount && s.unindexedCount === 0
              ? "bg-emerald/15 text-emerald"
              : "bg-gold/15 text-gold"
          }`}
        >
          {s.indexedPages} / {data.mmrPageCount || "?"} pages indexed
        </span>
        {s.unindexedCount > 0 && data.mmrPageCount > 0 && (
          <span className="text-xs text-ink/60">Not indexed yet: pages {s.unindexed}</span>
        )}
        <Button
          className="ml-auto"
          variant="secondary"
          size="md"
          onClick={() => download.mutate()}
          disabled={download.isPending || data.entries.length === 0}
        >
          <Download size={14} /> Indexing workbook (XLSX)
        </Button>
      </div>

      {/* Phase I & III of the Estimate Calculator, calculated from the index */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Phase I · Case type", data.caseType],
          [
            "Phase I · Total pages",
            `${s.totalPages}${s.duplicatePages ? ` (+${s.duplicatePages} dup.)` : ""}`,
          ],
          ["Focus / non-focus", `${s.focusPages} / ${s.nonFocusPages}`],
          ["Phase III · Handwritten", `${s.handwrittenPages} pages · ${s.handwrittenPct}%`],
          ["Phase III · Image quality", `${s.poorQualityPages} pages · ${s.poorQualityPct}%`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-mint/40 px-4 py-3">
            <div className="text-2xs font-bold uppercase tracking-wide text-emerald">{k}</div>
            <div className="mt-1 text-sm font-semibold text-pine">{v}</div>
          </div>
        ))}
      </div>

      {/* Entry form — the sheet's header row with one line of fields under it */}
      {editable && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="portal-card-title text-pine">
              {editingId ? "Edit index row" : "Add a document"}
            </h4>
            {editingId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY);
                  setError("");
                }}
              >
                <X size={13} /> Cancel edit
              </Button>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (missing.length > 0) {
                setShowMissing(true);
                return;
              }
              save.mutate();
            }}
            className={`rounded-xl p-4 sm:p-5 ${editingId ? "bg-gold/10" : "bg-mint/25"}`}
          >
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
              <Field label="PDF REF" required>
                <div className="flex gap-2">
                  <input
                    ref={refsRef}
                    value={form.refs}
                    onChange={(e) => set({ refs: e.target.value })}
                    onBlur={() => form.refs && set({ refs: formatPdfRef(parsePdfRef(form.refs)) })}
                    placeholder="e.g. 4-6, 9"
                    className={`${BIG} text-[#000099]${need("PDF REF")}`}
                  />
                  {pages.length > 0 && data.mmrPageCount > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="shrink-0"
                      title="View this page beside the form"
                      onClick={() =>
                        split.open({ caseId, pageCount: data.mmrPageCount, page: pages[0] })
                      }
                    >
                      <FileSearch size={15} /> View
                    </Button>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  {data.mmrPageCount > 0 && (
                    <Button variant="secondary" size="md" onClick={() => set({ refs: nextFree() })}>
                      Next page not indexed
                    </Button>
                  )}
                  <span className="text-ink/60">
                    Page count: <b className="text-pine">{pages.length || "—"}</b>
                  </span>
                </div>
              </Field>

              <Field label="Date" required>
                <DatePicker
                  value={form.date}
                  disabled={form.dateUnknown}
                  max={localToday()}
                  onChange={(date) => set({ date })}
                  invalid={!!need("Date")}
                  aria-label="Date"
                />
                <label className="mt-1.5 flex items-center gap-1.5 text-xs text-ink/60">
                  <input
                    type="checkbox"
                    checked={form.dateUnknown}
                    onChange={(e) => set({ dateUnknown: e.target.checked, date: "" })}
                    className="portal-checkbox"
                  />
                  Unknown or illegible (00/00/0000)
                </label>
              </Field>

              <Field label="Provider" required>
                <Combobox
                  value={form.provider}
                  onChange={(provider) => set({ provider })}
                  suggestions={[...data.providers.case, ...data.providers.other]}
                  placeholder="Select or type provider / facility"
                  invalid={!!need("Provider")}
                  aria-label="Provider"
                />
              </Field>

              <Field label="Document type (Occurrence)" required>
                <Dropdown
                  value={form.occurrence}
                  onChange={(occurrence) => set({ occurrence })}
                  options={data.documentTypes.map((t) => ({ value: t, label: t }))}
                  placeholder="Choose document type…"
                  invalid={!!need("Occurrence")}
                  aria-label="Document type"
                />
              </Field>

              <Field label="Detail">
                <input
                  value={form.occurrenceDetail}
                  onChange={(e) => set({ occurrenceDetail: e.target.value })}
                  placeholder="Optional, e.g. MRI Lumbar Spine"
                  className={BIG}
                />
              </Field>

              <Field label="F/NF" required>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["F", "Focus"],
                      ["NF", "Non-focus"],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => set({ focus: v })}
                      aria-pressed={form.focus === v}
                      className={`rounded-lg border-2 px-3 py-2 text-sm font-semibold transition-colors ${
                        form.focus === v
                          ? "border-yellow-500 bg-yellow-200 text-pine"
                          : `border-pine/15 bg-white text-ink/70 hover:bg-yellow-50${need("F/NF")}`
                      }`}
                    >
                      {v} <span className="text-xs font-normal">· {label}</span>
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Comments (HW)">
                <Dropdown
                  value={form.handwritten}
                  onChange={(handwritten) => set({ handwritten })}
                  options={[
                    { value: "", label: "None" },
                    ...data.handwritingOptions.map((o) => ({ value: o, label: o })),
                  ]}
                  placeholder="None"
                  aria-label="Comments (HW)"
                />
              </Field>

              <Field label="Comments (Duplicate)">
                <input
                  value={form.duplicateOf}
                  onChange={(e) => set({ duplicateOf: e.target.value })}
                  placeholder="Duplicate of PDF REF"
                  className={BIG}
                />
              </Field>

              <Field label="Coded by">
                <Dropdown
                  value={form.codedById || user?.id || ""}
                  onChange={(codedById) => set({ codedById })}
                  options={data.coders.map((c) => ({ value: c.id, label: c.name }))}
                  aria-label="Coded by"
                />
              </Field>

              <Field label="General comments" className="sm:col-span-2 xl:col-span-3">
                <input
                  value={form.generalComment}
                  onChange={(e) => set({ generalComment: e.target.value })}
                  placeholder="Optional"
                  className={BIG}
                />
              </Field>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-pine/10 pt-4">
              {missing.length > 0 && (
                <span
                  className={`mr-auto text-xs ${showMissing ? "font-semibold text-red-600" : "text-ink/50"}`}
                >
                  Still needed: {missing.join(", ")}
                </span>
              )}
              {error && <span className="text-xs text-red-600">{error}</span>}
              <Button type="submit" size="md" disabled={save.isPending}>
                <Plus size={14} />{" "}
                {save.isPending ? "Saving…" : editingId ? "Save row" : "Add to index"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Index rows (Indexing / Sorted sheet) */}
      <div className="mt-5 flex items-center justify-between">
        <h4 className="portal-card-title text-pine">Index ({data.entries.length} documents)</h4>
        <SegmentedControl
          aria-label="Order"
          value={order}
          onChange={setOrder}
          options={[
            { value: "mmr", label: "MMR order" },
            { value: "date", label: "Sorted by date" },
          ]}
        />
      </div>
      {/* Phones: one card per indexed document. */}
      <ul className="mt-2 space-y-2.5 md:hidden">
        {rows.length === 0 && (
          <li className="rounded-xl border border-pine/15 bg-white px-3 py-6 text-center text-sm text-ink/50">
            No documents indexed yet.
          </li>
        )}
        {rows.map((e) => {
          const coder = (e.codedById && coderName.get(e.codedById)) || "";
          const details: [string, React.ReactNode][] = [
            ["Provider", e.provider],
            [
              "Document",
              <>
                {e.occurrence}
                {e.occurrenceDetail && <div className="text-ink/50">{e.occurrenceDetail}</div>}
              </>,
            ],
            ["Pages", e.pageCount],
            ["Handwritten", e.handwritten],
            ["Duplicate of", e.duplicateOf],
            ["Comment", e.generalComment],
            ["Coded by", coder],
          ];
          return (
            <li
              key={e.id}
              className={`rounded-xl border border-pine/15 p-3 shadow-panel ${
                editingId === e.id
                  ? "bg-gold/10"
                  : e.duplicateOf
                    ? "bg-ink/5 text-ink/50"
                    : "bg-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold tabular-nums text-ink">
                  {e.dateUnknown || !e.date ? "00/00/0000" : usDate(e.date)}
                </span>
                <span className="rounded bg-yellow-100 px-1.5 py-0.5 text-xs font-semibold">
                  {e.focus ? "F" : "NF"}
                </span>
              </div>
              <dl className="mt-2 grid grid-cols-[minmax(0,35%)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-xs font-medium text-ink/50">PDF ref</dt>
                <dd className="min-w-0 break-words">
                  {data.mmrPageCount > 0 ? (
                    <Button
                      variant="link"
                      size="sm"
                      className="!text-[#000099]"
                      onClick={() =>
                        split.open({ caseId, pageCount: data.mmrPageCount, page: e.pageRefs[0] })
                      }
                    >
                      {formatPdfRef(e.pageRefs)}
                    </Button>
                  ) : (
                    formatPdfRef(e.pageRefs)
                  )}
                </dd>
                {details
                  .filter(([, v]) => v !== null && v !== undefined && v !== "")
                  .map(([label, v]) => (
                    <div key={label} className="contents">
                      <dt className="text-xs font-medium text-ink/50">{label}</dt>
                      <dd className="min-w-0 break-words text-ink/80">{v}</dd>
                    </div>
                  ))}
              </dl>
              {editable && (
                <div className="mt-2.5 flex justify-end gap-1 border-t border-pine/10 pt-2">
                  <IconButton
                    label="Edit"
                    onClick={() => {
                      setEditingId(e.id);
                      setForm(fromEntry(e));
                      setError("");
                    }}
                  >
                    <Pencil size={13} />
                  </IconButton>
                  <IconButton
                    tone="danger"
                    label="Delete"
                    onClick={() => window.confirm("Delete this index row?") && remove.mutate(e.id)}
                  >
                    <Trash2 size={13} />
                  </IconButton>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Tablet & desktop: the Indexing sheet as in the firm's Excel. */}
      <div className="mt-2 hidden max-h-[60vh] overflow-auto rounded-xl border border-pine/20 md:block">
        <table className="w-full min-w-[1180px] border-collapse text-xs">
          <thead className="sticky top-0">
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} className={HEAD}>
                  {c.label}
                </th>
              ))}
              <th className={`${HEAD} w-16`} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-3 py-6 text-center text-ink/50">
                  No documents indexed yet.
                </td>
              </tr>
            )}
            {rows.map((e) => (
              <tr
                key={e.id}
                className={`align-top ${editingId === e.id ? "bg-gold/10" : e.duplicateOf ? "bg-ink/5 text-ink/50" : "bg-white"}`}
              >
                <td className="whitespace-nowrap border border-pine/15 px-2 py-1.5">
                  {e.dateUnknown || !e.date ? "00/00/0000" : usDate(e.date)}
                </td>
                <td className="border border-pine/15 px-2 py-1.5">{e.provider}</td>
                <td className="border border-pine/15 px-2 py-1.5">
                  {e.occurrence}
                  {e.occurrenceDetail && <div className="text-ink/50">{e.occurrenceDetail}</div>}
                </td>
                <td className="whitespace-nowrap border border-pine/15 px-2 py-1.5">
                  {data.mmrPageCount > 0 ? (
                    <Button
                      variant="link"
                      size="sm"
                      className="!text-[#000099]"
                      onClick={() =>
                        split.open({ caseId, pageCount: data.mmrPageCount, page: e.pageRefs[0] })
                      }
                    >
                      {formatPdfRef(e.pageRefs)}
                    </Button>
                  ) : (
                    formatPdfRef(e.pageRefs)
                  )}
                </td>
                <td className="border border-pine/15 px-2 py-1.5 text-center">{e.pageCount}</td>
                <td className="border border-pine/15 bg-yellow-100 px-2 py-1.5 text-center font-semibold">
                  {e.focus ? "F" : "NF"}
                </td>
                <td className="border border-pine/15 px-2 py-1.5">{e.handwritten ?? ""}</td>
                <td className="border border-pine/15 px-2 py-1.5">{e.duplicateOf ?? ""}</td>
                <td className="border border-pine/15 px-2 py-1.5">{e.generalComment ?? ""}</td>
                <td className="whitespace-nowrap border border-pine/15 px-2 py-1.5">
                  {(e.codedById && coderName.get(e.codedById)) || ""}
                </td>
                <td className="whitespace-nowrap border border-pine/15 px-1 py-1.5 text-right">
                  {editable && (
                    <span className="flex justify-end gap-1">
                      <IconButton
                        label="Edit"
                        onClick={() => {
                          setEditingId(e.id);
                          setForm(fromEntry(e));
                          setError("");
                        }}
                      >
                        <Pencil size={13} />
                      </IconButton>
                      <IconButton
                        tone="danger"
                        label="Delete"
                        onClick={() =>
                          window.confirm("Delete this index row?") && remove.mutate(e.id)
                        }
                      >
                        <Trash2 size={13} />
                      </IconButton>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phase IV — records involved */}
      {s.phaseIV.length > 0 && (
        <>
          <h4 className="portal-card-title mt-5 text-pine">Phase IV — records involved</h4>
          {/* Phones: one card per record type, then the totals. */}
          <ul className="mt-2 space-y-2.5 md:hidden">
            {s.phaseIV.map((r) => (
              <li
                key={r.type}
                className="rounded-xl border border-pine/15 bg-white p-3 text-sm shadow-panel"
              >
                <div className="font-semibold text-ink">{r.type}</div>
                <dl className="mt-2 grid grid-cols-[minmax(0,55%)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
                  {(
                    [
                      ["Sum of page count", r.pages],
                      [
                        "Case focus",
                        r.focusPages && r.nonFocusPages ? "Mixed" : r.focusPages ? "Y" : "N",
                      ],
                      ["Focus pages/hour", data.rates.focus],
                      ["Hrs needed (HH:MM)", hhmm(r.focusHours)],
                      ["Non-focus pages/hour", data.rates.nonFocus],
                      ["Hrs needed", hhmm(r.nonFocusHours)],
                    ] as const
                  ).map(([label, v]) => (
                    <div key={label} className="contents">
                      <dt className="text-xs font-medium text-ink/50">{label}</dt>
                      <dd className="text-right tabular-nums text-ink/80">{v}</dd>
                    </div>
                  ))}
                  <dt className="text-xs font-semibold text-pine">Total hrs needed</dt>
                  <dd className="text-right font-semibold tabular-nums text-pine">
                    {hhmm(r.totalHours)}
                  </dd>
                </dl>
              </li>
            ))}
            <li className="flex items-center justify-between rounded-xl border border-pine/20 bg-white p-3 text-sm font-bold text-pine">
              <span>Total · {totals.pages} pages</span>
              <span className="tabular-nums">{hhmm(totals.f + totals.nf)}</span>
            </li>
          </ul>
          <div className="mt-2 hidden overflow-x-auto rounded-xl border border-pine/20 md:block">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#BDD6EE] text-left font-bold text-ink">
                  {[
                    "Records Involved",
                    "Sum of Page count",
                    "Case Focus",
                    "Focus Pages/Hour",
                    "Hrs Needed (HH:MM)",
                    "Non-Focus Pages/Hour",
                    "Hrs Needed",
                    "Total Hrs Needed",
                  ].map((h) => (
                    <th key={h} className="whitespace-nowrap px-2.5 py-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.phaseIV.map((r) => (
                  <tr key={r.type} className="border-b border-mint/60">
                    <td className="px-2.5 py-1.5">{r.type}</td>
                    <td className="px-2.5 py-1.5">{r.pages}</td>
                    <td className="px-2.5 py-1.5">
                      {r.focusPages && r.nonFocusPages ? "Mixed" : r.focusPages ? "Y" : "N"}
                    </td>
                    <td className="px-2.5 py-1.5">{data.rates.focus}</td>
                    <td className="px-2.5 py-1.5">{hhmm(r.focusHours)}</td>
                    <td className="px-2.5 py-1.5">{data.rates.nonFocus}</td>
                    <td className="px-2.5 py-1.5">{hhmm(r.nonFocusHours)}</td>
                    <td className="px-2.5 py-1.5 font-semibold">{hhmm(r.totalHours)}</td>
                  </tr>
                ))}
                <tr className="font-bold text-pine">
                  <td className="px-2.5 py-2">Total</td>
                  <td className="px-2.5 py-2">{totals.pages}</td>
                  <td />
                  <td />
                  <td className="px-2.5 py-2">{hhmm(totals.f)}</td>
                  <td />
                  <td className="px-2.5 py-2">{hhmm(totals.nf)}</td>
                  <td className="px-2.5 py-2">{hhmm(totals.f + totals.nf)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
