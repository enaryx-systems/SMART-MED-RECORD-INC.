"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileType2,
  ListPlus,
  Loader2,
  PencilLine,
  Plus,
  Save,
} from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  addServiceToCase,
  fetchPreviewHtml,
  fetchWorkspace,
  prefillFromIndex,
  saveContent,
} from "@/lib/api/workflow";
import { fetchCaseIndex } from "@/lib/api/indexing";
import { lineHref } from "@/lib/auth/role-routes";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import type { Case } from "@/lib/types/portal";
import type { DeliverableContent, Section } from "@/lib/types/deliverable";
import { Button } from "@/components/portal/button";
import { LineStatusPill } from "@/components/portal/line-status-pill";
import { DownloadButtons } from "@/components/portal/download-buttons";
import { SectionEditor } from "@/components/portal/workspace/section-editor";
import {
  ChronologyPageHead,
  guidelineProps,
} from "@/components/portal/workspace/chronology-header";
import { usDate } from "@/lib/types/deliverable";
import { useMmrSplit } from "@/components/portal/mmr-split";

// Medical Chronology on the case page (the reference "Medical Chronology/
// Summary" template as a form). It edits the case's Medical Chronology
// deliverable, so the workspace, review, audit and Word download all see the
// same content. On first open it fills itself from the Indexing table.

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const dataRows = (c: DeliverableContent | null) => {
  const t = c?.sections.find((s) => s.id === "detailed");
  return t?.kind === "table" ? t.rows.filter((r) => r.banner === undefined).length : 0;
};

export function ChronologyCard({ data, canAdd }: { data: Case; canAdd: boolean }) {
  const queryClient = useQueryClient();
  const split = useMmrSplit();
  const { user } = useCurrentUser();
  const line =
    (data.lines ?? []).find((l) => l.service === "MC") ??
    (data.lines ?? []).find((l) => l.service === "MC_CS");

  const { data: ws, isLoading } = useQuery({
    queryKey: ["workspace", line?.id],
    queryFn: () => fetchWorkspace(line!.id),
    enabled: !!line,
  });
  const { data: index } = useQuery({
    queryKey: ["case-index", data.id],
    queryFn: () => fetchCaseIndex(data.id),
    enabled: !!line,
  });

  const [content, setContent] = useState<DeliverableContent | null>(null);
  const [base, setBase] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [view, setView] = useState<"form" | "word">("form");
  const dirtyRef = useRef(false);
  const autoFilled = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!ws?.deliverable?.content || dirtyRef.current) return;
    setContent(ws.deliverable.content);
    setBase(ws.deliverable.updatedAt);
  }, [ws?.deliverable?.content, ws?.deliverable?.updatedAt]);

  const flush = useCallback(async () => {
    if (!dirtyRef.current || !content || !base || !line) return true;
    if (timer.current) clearTimeout(timer.current);
    setSaveState("saving");
    try {
      const saved = await saveContent(line.id, content, base);
      dirtyRef.current = false;
      setBase(saved.updatedAt);
      setSaveState("saved");
      setError("");
      return true;
    } catch (err) {
      setSaveState("error");
      setError(err instanceof ApiError ? err.message : "Could not save.");
      return false;
    }
  }, [content, base, line]);

  useEffect(() => {
    if (!dirtyRef.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [content, flush]);

  const fill = useMutation({
    mutationFn: async () => {
      if (!(await flush())) throw new ApiError("Save your changes first.", 409);
      return prefillFromIndex(line!.id, base || undefined);
    },
    onSuccess: (r) => {
      setError("");
      setNote(
        r.added
          ? `${r.added} visit${r.added > 1 ? "s" : ""} added from the index in date order.${r.skippedPrior ? ` ${r.skippedPrior} before the injury left out (post-injury chronology).` : ""}`
          : "Every indexed visit is already in the chronology.",
      );
      dirtyRef.current = false;
      queryClient.invalidateQueries({ queryKey: ["workspace", line!.id] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Could not fill from the index."),
  });

  // First open: an empty chronology fills itself from the index.
  useEffect(() => {
    if (autoFilled.current || !ws?.canEdit || !content || !index) return;
    if (index.entries.length === 0 || dataRows(content) > 0) return;
    autoFilled.current = true;
    fill.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws?.canEdit, content, index]);

  const add = useMutation({
    mutationFn: () => addServiceToCase(data.id, "MC"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["case", data.id] });
      queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Could not add the chronology."),
  });

  const { data: previewHtml, isFetching: previewLoading } = useQuery({
    queryKey: ["preview", line?.id, base],
    queryFn: () => fetchPreviewHtml(line!.id),
    enabled: view === "word" && !!line && !!ws?.deliverable,
  });

  if (!line) {
    if (!canAdd) return null;
    return (
      <div className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <BookMarked size={18} className="text-emerald" />
          <h3 className="text-lg font-semibold text-pine">Medical Chronology</h3>
        </div>
        <p className="mt-2 text-sm text-ink/70">
          This case didn&rsquo;t order a Medical Chronology. Add it to build the chronology from the
          index — the visits, dates, providers and PDF REFs fill in automatically.
        </p>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        <Button className="mt-4" size="md" onClick={() => add.mutate()} disabled={add.isPending}>
          <Plus size={14} /> {add.isPending ? "Adding…" : "Add Medical Chronology to this case"}
        </Button>
      </div>
    );
  }

  // Firms see the chronology only once it's released.
  if (user?.role === "CLIENT" && !ws?.deliverable) return null;
  const editable = !!ws?.canEdit && !!content;
  const updateSection = (next: Section) => {
    setContent((c) =>
      c ? { ...c, sections: c.sections.map((s) => (s.id === next.id ? next : s)) } : c,
    );
    dirtyRef.current = true;
    setSaveState("dirty");
  };

  return (
    <div className={card}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <BookMarked size={18} className="text-emerald" />
        <h3 className="text-lg font-semibold text-pine">Medical Chronology</h3>
        <LineStatusPill status={line.status} />
        {ws?.deliverable && (
          <span className="rounded-full bg-mint px-2.5 py-1 text-[11px] font-semibold text-pine">
            v{ws.deliverable.version} {ws.deliverable.releasedAt ? "· released" : "· draft"}
          </span>
        )}
        {editable && (
          <span className="flex items-center gap-1 text-[11px] text-ink/60">
            {saveState === "saving" && <Loader2 size={12} className="animate-spin" />}
            {saveState === "dirty" && <Clock size={12} />}
            {saveState === "saved" && <CheckCircle2 size={12} className="text-emerald" />}
            {saveState === "error" && <AlertTriangle size={12} className="text-red-600" />}
            {
              {
                idle: "All changes saved",
                dirty: "Unsaved…",
                saving: "Saving…",
                saved: "Saved",
                error: "Not saved",
              }[saveState]
            }
          </span>
        )}
        {editable && (
          <Button
            size="md"
            disabled={saveState === "saving"}
            onClick={() => (dirtyRef.current ? void flush() : setSaveState("saved"))}
            title="Save now (changes also save automatically)"
          >
            <Save size={14} /> {saveState === "saving" ? "Saving…" : "Save"}
          </Button>
        )}
        <Link
          href={lineHref(line.id)}
          className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-emerald hover:underline"
        >
          Full workspace (review &amp; audit) <ExternalLink size={12} />
        </Link>
      </div>

      {isLoading && <p className="text-sm text-ink/50">Loading chronology…</p>}
      {ws && !ws.deliverable && (
        <p className="text-sm text-ink/60">
          {line.status === "NOT_STARTED"
            ? "The chronology draft opens once the producer acknowledges the assignment (or the coordinator opens it)."
            : "Nothing released yet."}
        </p>
      )}

      {content && (
        <>
          <div className="flex flex-wrap items-center gap-2 border-y border-mint py-3">
            <div className="flex overflow-hidden rounded-lg border border-pine/20 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setView("form")}
                className={`flex items-center gap-1 px-3 py-1.5 ${view === "form" ? "bg-pine text-white" : "bg-white text-pine hover:bg-mint"}`}
              >
                <PencilLine size={13} /> Form
              </button>
              <button
                type="button"
                onClick={() => {
                  void flush();
                  setView("word");
                }}
                className={`flex items-center gap-1 px-3 py-1.5 ${view === "word" ? "bg-pine text-white" : "bg-white text-pine hover:bg-mint"}`}
              >
                <FileType2 size={13} /> Word view
              </button>
            </div>
            {editable && (
              <Button
                variant="secondary"
                size="md"
                disabled={fill.isPending}
                onClick={() => fill.mutate()}
              >
                <ListPlus size={14} /> {fill.isPending ? "Filling…" : "Fill from index"}
              </Button>
            )}
            <span className="text-[11px] text-ink/50">
              {dataRows(content)} visit{dataRows(content) === 1 ? "" : "s"}
              {index ? ` · ${index.entries.length} index rows` : ""}
            </span>
            <div className="ml-auto">
              {ws && (
                <DownloadButtons
                  lineId={line.id}
                  formats={ws.formats.filter((f) => f !== "XLSX")}
                />
              )}
            </div>
            {note && (
              <p className="w-full rounded-lg bg-mint/50 px-3 py-2 text-xs text-pine">{note}</p>
            )}
            {error && <p className="w-full text-xs text-red-600">{error}</p>}
          </div>

          {view === "word" ? (
            <div className="mt-4 rounded-xl bg-[#e9ecef] p-4">
              {previewLoading && !previewHtml && (
                <p className="text-sm text-ink/50">Rendering page…</p>
              )}
              {previewHtml && (
                <iframe
                  title="Medical Chronology — Word view"
                  sandbox=""
                  srcDoc={previewHtml}
                  className="mx-auto block h-[80vh] w-full max-w-[850px] rounded bg-white shadow-[0_4px_20px_rgba(0,0,0,0.15)]"
                />
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-8">
              <ChronologyPageHead
                patient={data.patientName?.trim() || data.matterName}
                dob={data.patientDob ? usDate(data.patientDob) : null}
                doi={data.dateOfInjury ? usDate(data.dateOfInjury) : null}
              />
              {content.sections.map((s) => (
                <SectionEditor
                  key={s.id}
                  section={s}
                  editable={editable}
                  guideline={guidelineProps(
                    content.sections,
                    data.patientName?.trim() || data.matterName,
                  )}
                  onChange={updateSection}
                  onOpenPage={(p) =>
                    data.mmrPageCount > 0 &&
                    split.open({
                      caseId: data.id,
                      pageCount: data.mmrPageCount,
                      page: p,
                      label: data.caseNumber,
                    })
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
