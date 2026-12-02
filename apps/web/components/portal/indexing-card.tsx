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
import { Button } from "@/components/portal/button";

// Indexing sheet as a form: the template's ten columns are the form's fields
// (Occurrence is a dropdown of the fixed document-type list), each submitted
// form becomes one row of the index below. F/NF is required — yellow in the
// firm's template. Page Count is calculated from the PDF REF.

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";
const INPUT =
  "w-full rounded-md border border-pine/25 bg-white px-2 py-2 text-xs text-ink outline-none focus:border-emerald focus:ring-2 focus:ring-emerald/15 disabled:bg-mint/30";
const HEAD =
  "border border-white/30 bg-[#0066CC] px-2 py-2 text-center text-[11px] font-bold leading-tight text-white";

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
  const occurrenceRef = useRef<HTMLSelectElement>(null);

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
      setTimeout(() => occurrenceRef.current?.focus(), 0);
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
        <ListOrdered size={18} className="text-emerald" />
        <h3 className="text-lg font-semibold text-pine">Indexing</h3>
        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            data.mmrPageCount && s.unindexedCount === 0
              ? "bg-emerald/15 text-emerald"
              : "bg-gold/15 text-gold"
          }`}
        >
          {s.indexedPages} / {data.mmrPageCount || "?"} pages indexed
        </span>
        {s.unindexedCount > 0 && data.mmrPageCount > 0 && (
          <span className="text-[11px] text-ink/60">Not indexed yet: pages {s.unindexed}</span>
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
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald">{k}</div>
            <div className="mt-1 text-sm font-semibold text-pine">{v}</div>
          </div>
        ))}
      </div>

      {/* Entry form — the sheet's header row with one line of fields under it */}
      {editable && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-sm font-bold text-pine">
              {editingId ? "Edit index row" : "Add a document"}
            </h4>
            {editingId && (
              <button
                type="button"
                className="flex items-center gap-1 text-xs text-ink/60 hover:text-ink"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY);
                  setError("");
                }}
              >
                <X size={13} /> Cancel edit
              </button>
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
            className={`overflow-x-auto rounded-xl border-2 ${editingId ? "border-gold/60" : "border-[#0066CC]/40"}`}
          >
            <table className="w-full min-w-[1180px] border-collapse">
              <thead>
                <tr>
                  {COLUMNS.map((c) => (
                    <th key={c.key} className={`${HEAD} ${c.width}`}>
                      {c.label}
                      {"required" in c && c.required && (
                        <span className="ml-0.5 text-yellow-200">*</span>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="align-top">
                  <td className="border border-pine/15 p-1">
                    <input
                      type="date"
                      value={form.date}
                      disabled={form.dateUnknown}
                      max={localToday()}
                      onChange={(e) => set({ date: e.target.value })}
                      className={`${INPUT}${need("Date")}`}
                    />
                    <label className="mt-1 flex items-center gap-1 text-[10px] text-ink/60">
                      <input
                        type="checkbox"
                        checked={form.dateUnknown}
                        onChange={(e) => set({ dateUnknown: e.target.checked, date: "" })}
                        className="h-3 w-3 accent-emerald"
                      />
                      Unknown (00/00/0000)
                    </label>
                  </td>
                  <td className="border border-pine/15 p-1">
                    <input
                      list={`providers-${caseId}`}
                      value={form.provider}
                      onChange={(e) => set({ provider: e.target.value })}
                      placeholder="Select or type"
                      className={`${INPUT}${need("Provider")}`}
                    />
                    <datalist id={`providers-${caseId}`}>
                      {[...data.providers.case, ...data.providers.other].map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </td>
                  <td className="border border-pine/15 p-1">
                    <select
                      ref={occurrenceRef}
                      value={form.occurrence}
                      onChange={(e) => set({ occurrence: e.target.value })}
                      className={`${INPUT}${need("Occurrence")}`}
                    >
                      <option value="">Choose document type…</option>
                      {data.documentTypes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      value={form.occurrenceDetail}
                      onChange={(e) => set({ occurrenceDetail: e.target.value })}
                      placeholder="Detail (optional)"
                      className={`${INPUT} mt-1 text-[11px]`}
                    />
                  </td>
                  <td className="border border-pine/15 p-1">
                    <input
                      value={form.refs}
                      onChange={(e) => set({ refs: e.target.value })}
                      onBlur={() =>
                        form.refs && set({ refs: formatPdfRef(parsePdfRef(form.refs)) })
                      }
                      placeholder="4-6"
                      className={`${INPUT} text-[#000099]${need("PDF REF")}`}
                    />
                    <div className="mt-1 flex gap-1">
                      {data.mmrPageCount > 0 && (
                        <button
                          type="button"
                          onClick={() => set({ refs: nextFree() })}
                          className="rounded border border-pine/20 px-1.5 text-[10px] font-semibold text-pine hover:bg-mint"
                          title="Next page not yet indexed"
                        >
                          Next
                        </button>
                      )}
                      {pages.length > 0 && data.mmrPageCount > 0 && (
                        <button
                          type="button"
                          title="View this page beside the form"
                          onClick={() =>
                            split.open({ caseId, pageCount: data.mmrPageCount, page: pages[0] })
                          }
                          className="rounded border border-pine/20 px-1 text-emerald hover:bg-mint"
                        >
                          <FileSearch size={12} />
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="border border-pine/15 p-1">
                    <div
                      className="rounded-md bg-mint/40 px-2 py-2 text-center text-xs font-semibold text-pine"
                      title="Calculated from the PDF REF"
                    >
                      {pages.length || "—"}
                    </div>
                  </td>
                  <td className="border border-pine/15 bg-yellow-200 p-1">
                    <select
                      value={form.focus}
                      onChange={(e) => set({ focus: e.target.value as FormState["focus"] })}
                      className={`${INPUT} font-semibold${need("F/NF")}`}
                    >
                      <option value="">Choose…</option>
                      <option value="F">F</option>
                      <option value="NF">NF</option>
                    </select>
                  </td>
                  <td className="border border-pine/15 p-1">
                    <select
                      value={form.handwritten}
                      onChange={(e) => set({ handwritten: e.target.value })}
                      className={INPUT}
                    >
                      <option value="">None</option>
                      {data.handwritingOptions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="border border-pine/15 p-1">
                    <input
                      value={form.duplicateOf}
                      onChange={(e) => set({ duplicateOf: e.target.value })}
                      placeholder="Dup. of PDF REF"
                      className={INPUT}
                    />
                  </td>
                  <td className="border border-pine/15 p-1">
                    <input
                      value={form.generalComment}
                      onChange={(e) => set({ generalComment: e.target.value })}
                      className={INPUT}
                    />
                  </td>
                  <td className="border border-pine/15 p-1">
                    <select
                      value={form.codedById || user?.id || ""}
                      onChange={(e) => set({ codedById: e.target.value })}
                      className={INPUT}
                    >
                      {data.coders.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-pine/10 bg-mint/20 px-3 py-2">
              {missing.length > 0 && (
                <span
                  className={`text-[11px] ${showMissing ? "font-semibold text-red-600" : "text-ink/60"}`}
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
        <h4 className="text-sm font-bold text-pine">Index ({data.entries.length} documents)</h4>
        <div className="flex overflow-hidden rounded-lg border border-pine/20 text-[11px] font-semibold">
          {(
            [
              ["mmr", "MMR order"],
              ["date", "Sorted by date"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setOrder(k)}
              className={`px-3 py-1.5 ${order === k ? "bg-pine text-white" : "bg-white text-pine hover:bg-mint"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 max-h-[60vh] overflow-auto rounded-xl border border-pine/20">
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
                    <button
                      type="button"
                      className="text-[#000099] hover:underline"
                      onClick={() =>
                        split.open({ caseId, pageCount: data.mmrPageCount, page: e.pageRefs[0] })
                      }
                    >
                      {formatPdfRef(e.pageRefs)}
                    </button>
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
                      <button
                        type="button"
                        title="Edit"
                        onClick={() => {
                          setEditingId(e.id);
                          setForm(fromEntry(e));
                          setError("");
                        }}
                        className="rounded p-1 text-ink/40 hover:text-pine"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() =>
                          window.confirm("Delete this index row?") && remove.mutate(e.id)
                        }
                        className="rounded p-1 text-ink/40 hover:text-red-600"
                      >
                        <Trash2 size={13} />
                      </button>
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
          <h4 className="mt-5 text-sm font-bold text-pine">Phase IV — records involved</h4>
          <div className="mt-2 overflow-x-auto rounded-xl border border-pine/20">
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
