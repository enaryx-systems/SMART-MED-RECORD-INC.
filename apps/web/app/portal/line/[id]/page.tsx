"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Save,
  FileType2,
  ListPlus,
  PencilLine,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  MessageSquare,
  PackageCheck,
  RotateCcw,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  PREFILL_SERVICES,
  fetchPreviewHtml,
  prefillFromIndex,
  acknowledgeLine,
  addLineComment,
  auditLine,
  fetchMmrUrl,
  fetchWorkspace,
  requestRevision,
  reviewLine,
  saveContent,
  submitLine,
  toggleCommentResolved,
} from "@/lib/api/workflow";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { CASE_PATH_PREFIX, mmrHref } from "@/lib/auth/role-routes";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import type { DeliverableContent, LineWorkspace, Section } from "@/lib/types/deliverable";
import { usDate } from "@/lib/types/deliverable";
import type { LineStatus, Role } from "@/lib/types/portal";
import { Stepper } from "@/components/portal/stepper";
import { Button } from "@/components/portal/button";
import { LineStatusPill } from "@/components/portal/line-status-pill";
import { DownloadButtons } from "@/components/portal/download-buttons";
import { SectionEditor, verificationProgress } from "@/components/portal/workspace/section-editor";
import {
  ChronologyPageHead,
  guidelineProps,
} from "@/components/portal/workspace/chronology-header";

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";

const LINE_STEPS = [
  { label: "Assigned" },
  { label: "Production" },
  { label: "MD review" },
  { label: "Final audit" },
  { label: "Released" },
];
const lineStep = (s: LineStatus) =>
  ({
    NOT_STARTED: 0,
    IN_PRODUCTION: 1,
    RETURNED: 1,
    REVISION_REQUESTED: 1,
    NEEDS_UPDATE: 1,
    UNDER_REVIEW: 2,
    FINAL_AUDIT: 3,
    RELEASED: 5,
  })[s];

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

// ----------------------------------------------------------- side panels

function SourcePanel({
  caseId,
  pages,
  page,
  setPage,
}: {
  caseId: string;
  pages: number;
  page: number;
  setPage: (p: number) => void;
}) {
  const {
    data: url,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["mmr-url", caseId],
    queryFn: () => fetchMmrUrl(caseId),
    enabled: pages > 0,
    staleTime: Infinity,
  });
  if (pages === 0)
    return (
      <p className="p-4 text-sm text-ink/60">
        The merged records haven&rsquo;t been generated yet. The coordinator generates them from the
        uploaded records.
      </p>
    );
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-mint px-3 py-2 text-xs">
        <span className="font-semibold text-pine">Merged records</span>
        <button className="rounded border px-2" onClick={() => setPage(Math.max(1, page - 1))}>
          ‹
        </button>
        <input
          type="number"
          min={1}
          max={pages}
          value={page}
          onChange={(e) => setPage(Math.min(pages, Math.max(1, Number(e.target.value) || 1)))}
          className="w-16 rounded border border-pine/25 px-1 py-0.5 text-center"
        />
        <span className="text-ink/50">/ {pages}</span>
        <button className="rounded border px-2" onClick={() => setPage(Math.min(pages, page + 1))}>
          ›
        </button>
        <Link
          href={mmrHref(caseId, page)}
          target="_blank"
          className="ml-auto text-emerald hover:underline"
        >
          Full screen
        </Link>
      </div>
      {isLoading && <p className="p-4 text-sm text-ink/50">Loading records…</p>}
      {isError && <p className="p-4 text-sm text-red-600">Could not load the merged records.</p>}
      {url && (
        <iframe
          key={page}
          title="Merged records"
          src={`${url}#page=${page}`}
          className="min-h-[70vh] w-full flex-1"
        />
      )}
    </div>
  );
}

function CommentsPanel({ ws, role }: { ws: LineWorkspace; role: Role }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [internal, setInternal] = useState(role !== "CLIENT");
  const names = new Map(ws.authors.map((a) => [a.id, a.name]));
  const add = useMutation({
    mutationFn: () => addLineComment(ws.line.id, { text, internal: role !== "CLIENT" && internal }),
    onSuccess: () => {
      setText("");
      queryClient.invalidateQueries({ queryKey: ["workspace", ws.line.id] });
    },
  });
  const resolve = useMutation({
    mutationFn: (id: string) => toggleCommentResolved(ws.line.id, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["workspace", ws.line.id] }),
  });
  return (
    <div className="flex h-full flex-col p-3">
      <div className="flex-1 space-y-2 overflow-y-auto">
        {ws.comments.length === 0 && <p className="text-sm text-ink/50">No comments yet.</p>}
        {ws.comments.map((c) => (
          <div
            key={c.id}
            className={`rounded-lg border p-2 text-sm ${c.resolved ? "opacity-50" : ""} ${c.internal ? "border-gold/40 bg-gold/5" : "border-pine/15"}`}
          >
            <div className="mb-1 flex items-center gap-2 text-[11px] text-ink/50">
              <span className="font-semibold text-pine">{names.get(c.authorId) ?? "Someone"}</span>
              {c.internal && <span className="rounded bg-gold/20 px-1 text-gold">internal</span>}
              <span>{new Date(c.createdAt).toLocaleString()}</span>
              {role !== "CLIENT" && (
                <button
                  className="ml-auto text-emerald hover:underline"
                  onClick={() => resolve.mutate(c.id)}
                >
                  {c.resolved ? "Reopen" : "Resolve"}
                </button>
              )}
            </div>
            <p className="whitespace-pre-wrap text-ink">{c.text}</p>
          </div>
        ))}
      </div>
      {(role !== "CLIENT" || ws.deliverable?.releasedAt) && (
        <div className="mt-3 border-t border-mint pt-3">
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              role === "CLIENT"
                ? "Ask a question or point out something to change…"
                : "Comment for the team…"
            }
            className="w-full rounded-lg border border-pine/25 px-2 py-1.5 text-sm outline-none focus:border-emerald"
          />
          <div className="mt-1 flex items-center justify-between">
            {role !== "CLIENT" ? (
              <label className="flex items-center gap-1.5 text-[11px] text-ink/60">
                <input
                  type="checkbox"
                  checked={internal}
                  onChange={(e) => setInternal(e.target.checked)}
                  className="accent-emerald"
                />
                Internal (hidden from the client)
              </label>
            ) : (
              <span />
            )}
            <Button size="sm" disabled={!text.trim() || add.isPending} onClick={() => add.mutate()}>
              Post
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function HistoryPanel({ ws }: { ws: LineWorkspace }) {
  const names = new Map(ws.authors.map((a) => [a.id, a.name]));
  return (
    <div className="space-y-4 p-3 text-sm">
      {ws.revisions.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald">
            Revision requests
          </h4>
          {ws.revisions.map((r) => (
            <div key={r.id} className="mb-2 rounded-lg border border-gold/40 bg-gold/5 p-2">
              <div className="text-[11px] text-ink/50">
                {names.get(r.requestedById) ?? "Client"} · {new Date(r.createdAt).toLocaleString()}{" "}
                · {r.status.toLowerCase()}
              </div>
              <p className="whitespace-pre-wrap">{r.text}</p>
            </div>
          ))}
        </div>
      )}
      {ws.reviews.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald">
            Review decisions
          </h4>
          {ws.reviews.map((r) => (
            <div key={r.id} className="mb-2 rounded-lg border border-pine/15 p-2">
              <div className="text-[11px] text-ink/50">
                {names.get(r.reviewerId) ?? "Reviewer"} · {new Date(r.createdAt).toLocaleString()}
              </div>
              <p
                className={
                  r.decision === "PASS"
                    ? "font-semibold text-emerald"
                    : "font-semibold text-[#B5651D]"
                }
              >
                {r.decision === "PASS" ? "Passed to final audit" : "Returned to producer"}
              </p>
              {r.notes && <p className="whitespace-pre-wrap text-ink/80">{r.notes}</p>}
            </div>
          ))}
        </div>
      )}
      <div>
        <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald">Versions</h4>
        {ws.versions.length === 0 && <p className="text-ink/50">No versions yet.</p>}
        {ws.versions.map((v) => (
          <div
            key={v.id}
            className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pine/15 p-2"
          >
            <span>
              <b>v{v.version}</b>{" "}
              <span className="text-[11px] text-ink/50">
                {v.releasedAt
                  ? `released ${new Date(v.releasedAt).toLocaleDateString()}`
                  : "working draft"}
              </span>
            </span>
            <DownloadButtons lineId={ws.line.id} formats={ws.formats} version={v.version} compact />
          </div>
        ))}
      </div>
    </div>
  );
}

function QaPanel({ ws }: { ws: LineWorkspace }) {
  if (!ws.qa)
    return <p className="p-3 text-sm text-ink/50">QA checks appear once there is content.</p>;
  return (
    <ul className="space-y-1.5 p-3 text-sm">
      {ws.qa.map((c) => (
        <li key={c.key} className="flex items-start gap-2">
          {c.passed ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald" />
          ) : c.blocking ? (
            <XCircle size={16} className="mt-0.5 shrink-0 text-red-600" />
          ) : (
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold" />
          )}
          <span>
            <span className={c.passed ? "text-ink" : "font-semibold text-ink"}>{c.label}</span>
            {c.detail && <span className="block text-xs text-ink/60">{c.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------- page

export default function LineWorkspacePage() {
  const params = useParams<{ id: string }>();
  const lineId = params.id;
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const role = (user?.role ?? "CLIENT") as Role;

  const {
    data: ws,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["workspace", lineId],
    queryFn: () => fetchWorkspace(lineId),
  });

  const [content, setContent] = useState<DeliverableContent | null>(null);
  const [base, setBase] = useState<string>("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState("");
  const [panel, setPanel] = useState<"source" | "comments" | "qa" | "history">("source");
  const [view, setView] = useState<"edit" | "word">("edit");
  const [prefillNote, setPrefillNote] = useState("");
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState("");
  const [readThrough, setReadThrough] = useState(false);
  const dirtyRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load server content when we have no unsaved local edits.
  useEffect(() => {
    if (!ws?.deliverable?.content) return;
    if (dirtyRef.current) return;
    setContent(ws.deliverable.content);
    setBase(ws.deliverable.updatedAt);
  }, [ws?.deliverable?.content, ws?.deliverable?.updatedAt]);

  const flush = useCallback(async () => {
    if (!dirtyRef.current || !content || !base) return true;
    if (timer.current) clearTimeout(timer.current);
    setSaveState("saving");
    try {
      const saved = await saveContent(lineId, content, base);
      dirtyRef.current = false;
      setBase(saved.updatedAt);
      setSaveState("saved");
      setSaveError("");
      // Refresh QA checks against what was just saved.
      void queryClient.invalidateQueries({ queryKey: ["workspace", lineId] });
      return true;
    } catch (err) {
      setSaveState("error");
      setSaveError(err instanceof ApiError ? err.message : "Could not save.");
      return false;
    }
  }, [content, base, lineId, queryClient]);

  // Autosave 1.5 s after the last change.
  useEffect(() => {
    if (!dirtyRef.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [content, flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const updateSection = (next: Section) => {
    setContent((c) =>
      c ? { ...c, sections: c.sections.map((s) => (s.id === next.id ? next : s)) } : c,
    );
    dirtyRef.current = true;
    setSaveState("dirty");
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace", lineId] });
    if (ws) {
      queryClient.invalidateQueries({ queryKey: ["case", ws.line.case.id] });
      queryClient.invalidateQueries({ queryKey: ["queue"] });
    }
  };

  const act = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => {
      if (!(await flush())) throw new ApiError("Save your changes first.", 409);
      return fn();
    },
    onSuccess: (res) => {
      setActionError("");
      const r = res as { passed?: boolean } | undefined;
      if (r && r.passed === false) setActionError("The QA checklist didn't pass — see the QA tab.");
      refresh();
    },
    onError: (err) => setActionError(err instanceof ApiError ? err.message : "Action failed."),
  });

  // "Fill from index": save local edits first, then add the template rows
  // built from the case's Indexing table and reload the working version.
  const prefill = useMutation({
    mutationFn: async () => {
      if (!(await flush())) throw new ApiError("Save your changes first.", 409);
      return prefillFromIndex(lineId, base || undefined);
    },
    onSuccess: (r) => {
      setActionError("");
      setPrefillNote(
        r.added
          ? `Added ${r.added} row${r.added > 1 ? "s" : ""} from the index, in date order.${r.skippedPrior ? ` ${r.skippedPrior} visit(s) before the injury left out (post-injury order).` : ""} Type the verbatim text into each block.`
          : "Nothing new to add — every indexed visit is already here.",
      );
      dirtyRef.current = false;
      queryClient.invalidateQueries({ queryKey: ["workspace", lineId] });
    },
    onError: (err) =>
      setActionError(err instanceof ApiError ? err.message : "Could not fill from the index."),
  });

  // Word view: the server renders the same page layout as the downloads.
  const { data: previewHtml, isFetching: previewLoading } = useQuery({
    queryKey: ["preview", lineId, ws?.deliverable?.updatedAt, saveState === "saved"],
    queryFn: () => fetchPreviewHtml(lineId),
    enabled: view === "word" && !!ws?.deliverable,
  });

  const progress = useMemo(() => verificationProgress(content?.sections ?? []), [content]);

  if (isLoading || !user) return <p className="text-sm text-ink/50">Loading workspace…</p>;
  if (isError || !ws)
    return (
      <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
        {error instanceof ApiError ? error.message : "Could not load this service."}
      </p>
    );

  const { line } = ws;
  const def = SERVICE_BY_CODE[line.service];
  const isProducer = role === "ADMIN" || line.producerId === user.id;
  const isReviewer = role === "ADMIN" || line.reviewerId === user.id;
  const isAuditor = role === "ADMIN" || line.auditorId === user.id;
  const editable = ws.canEdit && !!content;
  const caseHref = `${CASE_PATH_PREFIX[role]}/${line.case.id}`;
  const blockingQa = (ws.qa ?? []).filter((c) => !c.passed && c.blocking).length;

  const ask = (msg: string) => {
    const v = window.prompt(msg);
    return v && v.trim().length >= 3 ? v.trim() : null;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className={`${card} p-5`}>
        <Link
          href={caseHref}
          className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald hover:underline"
        >
          <ArrowLeft size={12} /> {line.case.caseNumber} — {line.case.matterName}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-pine">
              {ws.serviceName}{" "}
              <span className="text-sm font-normal text-ink/50">({def.trackerCode})</span>
            </h1>
            <p className="mt-1 text-xs text-ink/60">
              Patient: <b>{line.case.patientName ?? "—"}</b> · DOI {usDate(line.case.dateOfInjury)}{" "}
              · Due {usDate(line.case.dueAt)}
            </p>
            {role !== "CLIENT" && (
              <p className="mt-1 text-xs text-ink/60">
                Producer <b>{line.producer?.name ?? "—"}</b> · Reviewer{" "}
                <b>{line.reviewer?.name ?? "—"}</b> · Final auditor{" "}
                <b>{line.auditor?.name ?? "—"}</b>
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <LineStatusPill status={line.status} />
              {ws.deliverable && (
                <span className="rounded-full bg-mint px-2.5 py-1 text-[11px] font-semibold text-pine">
                  v{ws.deliverable.version} {ws.deliverable.releasedAt ? "· released" : "· draft"}
                </span>
              )}
            </div>
            {editable && (
              <span className="flex items-center gap-1 text-[11px] text-ink/60">
                {saveState === "saving" && <Loader2 size={12} className="animate-spin" />}
                {saveState === "dirty" && <Clock size={12} />}
                {saveState === "saved" && <CheckCircle2 size={12} className="text-emerald" />}
                {saveState === "error" && <AlertTriangle size={12} className="text-red-600" />}
                {
                  {
                    idle: "All changes saved",
                    dirty: "Unsaved changes…",
                    saving: "Saving…",
                    saved: "Saved",
                    error: saveError,
                  }[saveState]
                }
              </span>
            )}
          </div>
        </div>
        {role !== "CLIENT" && (
          <div className="mt-5 overflow-x-auto">
            <div className="min-w-[480px]">
              <Stepper steps={LINE_STEPS} current={lineStep(line.status)} />
            </div>
          </div>
        )}
      </div>

      {/* Action bar */}
      <div className={`${card} sticky top-0 z-20 flex flex-wrap items-center gap-3 p-4`}>
        <div className="mr-auto text-sm">
          {line.status === "RETURNED" && (
            <span className="font-semibold text-[#B5651D]">
              Returned for changes — see History for notes.
            </span>
          )}
          {line.status === "REVISION_REQUESTED" && (
            <span className="font-semibold text-gold">
              Client requested a revision — a new version is open.
            </span>
          )}
          {progress.total > 0 && role !== "CLIENT" && (
            <span className="ml-2 text-xs text-ink/60">
              {progress.verified}/{progress.total} rows verified against source
            </span>
          )}
          {role === "CLIENT" && !ws.deliverable && (
            <span className="text-ink/60">This service hasn&rsquo;t been released yet.</span>
          )}
        </div>

        {editable && (
          <Button
            size="md"
            variant="secondary"
            disabled={saveState === "saving"}
            onClick={() => (dirtyRef.current ? void flush() : setSaveState("saved"))}
            title="Save now (changes also save automatically)"
          >
            <Save size={14} /> {saveState === "saving" ? "Saving…" : "Save"}
          </Button>
        )}

        {/* Producer */}
        {role !== "CLIENT" && line.status === "NOT_STARTED" && isProducer && (
          <Button
            size="md"
            disabled={act.isPending}
            onClick={() => act.mutate(() => acknowledgeLine(lineId))}
          >
            <BadgeCheck size={14} /> Acknowledge &amp; start
          </Button>
        )}
        {role !== "CLIENT" &&
          ["IN_PRODUCTION", "RETURNED", "REVISION_REQUESTED", "NEEDS_UPDATE"].includes(
            line.status,
          ) &&
          isProducer && (
            <Button
              size="md"
              disabled={act.isPending}
              onClick={() => act.mutate(() => submitLine(lineId))}
            >
              <Send size={14} /> Submit for MD review
            </Button>
          )}

        {/* Reviewer */}
        {role !== "CLIENT" && line.status === "UNDER_REVIEW" && isReviewer && (
          <>
            <Button
              variant="secondary"
              size="md"
              disabled={act.isPending}
              onClick={() => {
                const notes = ask("What should the producer fix?");
                if (notes) act.mutate(() => reviewLine(lineId, "RETURN", notes));
              }}
            >
              <RotateCcw size={14} /> Return to producer
            </Button>
            <Button
              size="md"
              disabled={act.isPending}
              onClick={() =>
                act.mutate(() =>
                  reviewLine(
                    lineId,
                    "PASS",
                    progress.total && progress.verified < progress.total
                      ? `Passed with ${progress.verified}/${progress.total} rows verified.`
                      : undefined,
                  ),
                )
              }
            >
              <ShieldCheck size={14} /> Pass to final audit
            </Button>
          </>
        )}

        {/* Auditor */}
        {role !== "CLIENT" && line.status === "FINAL_AUDIT" && isAuditor && (
          <>
            <label className="flex items-center gap-1.5 text-xs text-ink/70">
              <input
                type="checkbox"
                checked={readThrough}
                onChange={(e) => setReadThrough(e.target.checked)}
                className="accent-emerald"
              />
              I read through the final version
            </label>
            <Button
              variant="secondary"
              size="md"
              disabled={act.isPending}
              onClick={() => {
                const notes = ask("Why is this being returned?");
                if (notes) act.mutate(() => auditLine(lineId, "RETURN", readThrough, notes));
              }}
            >
              <RotateCcw size={14} /> Return
            </Button>
            <Button
              size="md"
              disabled={act.isPending || !readThrough || blockingQa > 0}
              title={blockingQa ? "Fix the failing QA checks first" : undefined}
              onClick={() => act.mutate(() => auditLine(lineId, "RELEASE", readThrough))}
            >
              <PackageCheck size={14} /> Release to client
            </Button>
          </>
        )}

        {/* Client */}
        {role === "CLIENT" && line.status === "RELEASED" && (
          <Button
            variant="secondary"
            size="md"
            disabled={act.isPending}
            onClick={() => {
              const text = ask("Describe the changes you need (which rows, what's wrong):");
              if (text) act.mutate(() => requestRevision(lineId, text));
            }}
          >
            <RotateCcw size={14} /> Request revision
          </Button>
        )}
        {ws.deliverable && line.service !== "MMR" && (
          <DownloadButtons lineId={lineId} formats={ws.formats} />
        )}
        {line.service === "MMR" && line.case.mmrPageCount > 0 && (
          <DownloadButtons lineId={lineId} formats={["PDF"]} />
        )}
        {actionError && <p className="w-full text-xs text-red-600">{actionError}</p>}
      </div>

      {/* Body */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className={`${card} space-y-8 p-6`}>
          {!content && line.service !== "MMR" && (
            <p className="text-sm text-ink/60">
              {role === "CLIENT"
                ? "Nothing released yet."
                : line.status === "NOT_STARTED"
                  ? "Acknowledge the assignment to open the working draft."
                  : "No draft yet."}
            </p>
          )}
          {line.service === "MMR" && (
            <div className="space-y-2 text-sm text-ink/70">
              <p className="flex items-center gap-2">
                <FileText size={16} className="text-emerald" />
                {line.case.mmrPageCount
                  ? `Merged records generated: ${line.case.mmrPageCount} stamped pages (${usDate(line.case.mmrGeneratedAt)}).`
                  : "The coordinator generates the merged records from the case page."}
              </p>
              <p>Check the page stamps in the viewer on the right, then submit for review.</p>
            </div>
          )}
          {content && (
            <div className="-mt-2 flex flex-wrap items-center gap-2 border-b border-mint pb-3">
              <div className="flex overflow-hidden rounded-lg border border-pine/20 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setView("edit")}
                  className={`flex items-center gap-1 px-3 py-1.5 ${view === "edit" ? "bg-pine text-white" : "bg-white text-pine hover:bg-mint"}`}
                >
                  <PencilLine size={13} /> {editable ? "Edit" : "Structured"}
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
              {editable && PREFILL_SERVICES.has(line.service) && (
                <Button
                  variant="secondary"
                  size="md"
                  disabled={prefill.isPending}
                  onClick={() => prefill.mutate()}
                  title="Add a row for every indexed visit, sorted by date, with PDF REFs and block labels"
                >
                  <ListPlus size={14} /> {prefill.isPending ? "Filling…" : "Fill from index"}
                </Button>
              )}
              {ws.formats.includes("DOCX") && (
                <span className="ml-auto text-[11px] text-ink/50">
                  Download as Word from the bar above
                </span>
              )}
              {prefillNote && (
                <p className="w-full rounded-lg bg-mint/50 px-3 py-2 text-xs text-pine">
                  {prefillNote}
                </p>
              )}
            </div>
          )}
          {content && view === "word" && (
            <div className="rounded-xl bg-[#e9ecef] p-4">
              {previewLoading && !previewHtml && (
                <p className="text-sm text-ink/50">Rendering page…</p>
              )}
              {previewHtml && (
                <iframe
                  title="Word view"
                  sandbox=""
                  srcDoc={previewHtml}
                  className="mx-auto block h-[80vh] w-full max-w-[850px] rounded bg-white shadow-[0_4px_20px_rgba(0,0,0,0.15)]"
                />
              )}
            </div>
          )}
          {content && view === "edit" && (
            <>
              {line.service === "MC" || line.service === "MC_CS" ? (
                <ChronologyPageHead
                  patient={line.case.patientName?.trim() || line.case.matterName}
                  dob={line.case.patientDob ? usDate(line.case.patientDob) : null}
                  doi={line.case.dateOfInjury ? usDate(line.case.dateOfInjury) : null}
                />
              ) : (
                <div className="border-b border-mint pb-4 text-center">
                  <h2 className="text-lg font-bold text-pine">{content.title}</h2>
                  {content.confidential && (
                    <p className="text-xs italic text-ink/60">
                      Confidential and privileged information
                    </p>
                  )}
                  <p className="mt-1 text-xs text-ink/50">{content.patient}</p>
                </div>
              )}
              {content.sections.map((s) => (
                <SectionEditor
                  key={s.id}
                  section={s}
                  editable={editable}
                  guideline={guidelineProps(
                    content.sections,
                    line.case.patientName?.trim() || line.case.matterName,
                  )}
                  onChange={updateSection}
                  onOpenPage={(p) => {
                    setPage(p);
                    setPanel("source");
                  }}
                />
              ))}
            </>
          )}
        </div>

        <div
          className={`${card} flex max-h-[calc(100vh-7rem)] flex-col overflow-hidden xl:sticky xl:top-24`}
        >
          <div className="flex border-b border-mint text-xs font-semibold">
            {(
              [
                ["source", "Source records"],
                ["comments", `Comments (${ws.comments.filter((c) => !c.resolved).length})`],
                ...(role !== "CLIENT" ? [["qa", `QA${blockingQa ? ` (${blockingQa})` : ""}`]] : []),
                ["history", "History"],
              ] as [typeof panel, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setPanel(k)}
                className={`flex-1 px-3 py-2.5 ${panel === k ? "border-b-2 border-emerald text-pine" : "text-ink/50 hover:text-pine"}`}
              >
                {k === "comments" && <MessageSquare size={12} className="mr-1 inline" />}
                {label}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto">
            {panel === "source" && (
              <SourcePanel
                caseId={line.case.id}
                pages={line.case.mmrPageCount}
                page={page}
                setPage={setPage}
              />
            )}
            {panel === "comments" && <CommentsPanel ws={ws} role={role} />}
            {panel === "qa" && <QaPanel ws={ws} />}
            {panel === "history" && <HistoryPanel ws={ws} />}
          </div>
        </div>
      </div>
    </div>
  );
}
