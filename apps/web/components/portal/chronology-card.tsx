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
  Gavel,
  Scale,
  ScrollText,
  FileText,
} from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  addServiceToCase,
  fetchPreviewHtml,
  fetchWorkspace,
  PREFILL_SERVICES,
  prefillFromIndex,
  saveContent,
} from "@/lib/api/workflow";
import { fetchCaseIndex } from "@/lib/api/indexing";
import { lineHref } from "@/lib/auth/role-routes";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import type { Case, ServiceCode } from "@/lib/types/portal";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import type { DeliverableContent, Section } from "@/lib/types/deliverable";
import { Button, SegmentedControl } from "@/components/portal/button";
import { LineStatusPill } from "@/components/portal/line-status-pill";
import { DownloadButtons } from "@/components/portal/download-buttons";
import { SectionEditor } from "@/components/portal/workspace/section-editor";
import {
  ChronologyPageHead,
  NarrativePageHead,
  guidelineProps,
} from "@/components/portal/workspace/chronology-header";
import { usDate } from "@/lib/types/deliverable";
import { useMmrSplit } from "@/components/portal/mmr-split";
import { useStepSaved, useStepSaver } from "@/components/portal/case-steps";

// Medical Chronology and Narrative Summary on the case page (the firm's
// reference templates as forms). Each edits the case's deliverable for that
// service, so the workspace, review, audit and Word download all see the same
// content. On first open it fills itself from the Indexing table.

const card = "portal-card portal-card-pad";

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

type Kind = "MC" | "NS" | "DL" | "DS";

const KIND: Record<
  Kind,
  {
    services: string[];
    title: string;
    icon: typeof BookMarked;
    /** Items the index fills (visits / paragraphs). */
    count: (c: DeliverableContent | null) => number;
    noun: string;
    addBlurb: string;
    filled: (added: number, skippedPrior: number) => string;
    /** Drafted from the case's Indexing table ("Fill from index"). */
    fromIndex: boolean;
  }
> = {
  MC: {
    services: ["MC", "MC_CS"],
    fromIndex: true,
    title: "Medical Chronology",
    icon: BookMarked,
    count: (c) => {
      const t = c?.sections.find((s) => s.id === "detailed");
      return t?.kind === "table" ? t.rows.filter((r) => r.banner === undefined).length : 0;
    },
    noun: "visit",
    addBlurb:
      "This case didn’t order a Medical Chronology. Add it to build the chronology from the index — the visits, dates, providers and PDF REFs fill in automatically.",
    filled: (added, skippedPrior) =>
      added
        ? `${added} visit${added > 1 ? "s" : ""} added from the index in date order.${skippedPrior ? ` ${skippedPrior} before the injury left out (post-injury chronology).` : ""}`
        : "Every indexed visit is already in the chronology.",
  },
  NS: {
    services: ["NS"],
    fromIndex: true,
    title: "Narrative Summary",
    icon: ScrollText,
    count: (c) =>
      (c?.sections ?? []).reduce(
        (n, s) => n + (s.kind === "paragraphs" && s.id !== "history" ? s.items.length : 0),
        0,
      ),
    noun: "paragraph",
    addBlurb:
      "This case didn’t order a Narrative Summary. Add it to draft the summary from the index — one dated paragraph per visit, worded by record type, with its PDF REF.",
    filled: (added) =>
      added
        ? `${added} paragraph${added > 1 ? "s" : ""} added from the index in date order. Type the record’s details over each ___.`
        : "Every indexed visit already has a paragraph.",
  },
  DL: {
    services: ["DL"],
    fromIndex: true,
    title: "Demand Letter",
    icon: Scale,
    count: (c) => {
      const t = c?.sections.find((s) => s.id === "treatment");
      return t?.kind === "paragraphs" ? t.items.length : 0;
    },
    noun: "treatment paragraph",
    addBlurb:
      "This case didn’t order a Demand Letter. Add it to draft the settlement demand from the index — facts, one treatment paragraph per post-injury visit with its exhibit number and PDF REF, the Table of Exhibits and the bill rows.",
    filled: (added, skippedPrior) =>
      added
        ? `${added} item${added > 1 ? "s" : ""} added from the index (treatment paragraphs, exhibits, bill rows).${skippedPrior ? ` ${skippedPrior} visit${skippedPrior > 1 ? "s" : ""} before the injury left out.` : ""} Demand, policy limit, deadline, amounts and injuries are typed by hand.`
        : "Everything in the index is already in the letter.",
  },
  DS: {
    services: ["DS"],
    fromIndex: false,
    title: "Deposition Summary",
    icon: Gavel,
    count: (c) => {
      const t = c?.sections.find((s) => s.id === "segments");
      return t?.kind === "table"
        ? t.rows.filter((r) => r.banner === undefined && r.cells.pageLine?.trim()).length
        : 0;
    },
    noun: "testimony segment",
    addBlurb:
      "This case didn’t order a Deposition Summary. Add it to summarise a deposition transcript in the firm’s Page: Line / Summary / Subject format.",
    filled: () => "",
  },
};

export function ChronologyCard(props: { data: Case; canAdd: boolean }) {
  return <CaseDeliverableCard {...props} kind="MC" />;
}

export function NarrativeSummaryCard(props: { data: Case; canAdd: boolean }) {
  return <CaseDeliverableCard {...props} kind="NS" />;
}

export function DepositionSummaryCard(props: { data: Case; canAdd: boolean }) {
  return <CaseDeliverableCard {...props} kind="DS" />;
}

export function DemandLetterCard(props: { data: Case; canAdd: boolean }) {
  return <CaseDeliverableCard {...props} kind="DL" />;
}

/** Services with their own card (or none) on the case page. */
const OWN_CARD = new Set(["MMR", "IDX", "MC", "MC_CS", "NS", "DL", "DS"]);

/** Card settings for every other service, from the service catalog. */
function genericConfig(service: string): (typeof KIND)[Kind] {
  const fromIndex = PREFILL_SERVICES.has(service);
  return {
    services: [service],
    fromIndex,
    title: SERVICE_BY_CODE[service as ServiceCode]?.name ?? service,
    icon: FileText,
    count: (c) =>
      (c?.sections ?? []).reduce(
        (n, sec) =>
          n +
          (sec.kind === "table"
            ? sec.rows.filter((r) => r.banner === undefined).length
            : sec.kind === "paragraphs" || sec.kind === "list"
              ? sec.items.length
              : 0),
        0,
      ),
    noun: "entry",
    addBlurb: "",
    filled: (added, skippedPrior) =>
      added
        ? `${added} ${added > 1 ? "entries" : "entry"} added from the index.${skippedPrior ? ` ${skippedPrior} before the injury left out.` : ""} Type the record\u2019s details where the ___ blanks are.`
        : "Everything in the index is already here.",
  };
}

/**
 * One card per ordered service that has no dedicated card (tabular extracts,
 * Accident Timeline, Billing Summary, IME, Expert Opinion, Exhibits…), in
 * the order the services were ordered.
 */
/** The card for one ordered service (one step of the case workspace). */
export function ServiceCard({ data, service }: { data: Case; service: string }) {
  const kind = service === "MC_CS" ? "MC" : service;
  return <CaseDeliverableCard data={data} canAdd={false} kind={kind} only={service} />;
}

export function OtherServiceCards({ data }: { data: Case }) {
  return (
    <>
      {(data.lines ?? [])
        .filter((l) => !OWN_CARD.has(l.service))
        .map((l) => (
          <CaseDeliverableCard key={l.id} data={data} canAdd={false} kind={l.service} />
        ))}
    </>
  );
}

function CaseDeliverableCard({
  data,
  canAdd,
  kind,
  only,
}: {
  data: Case;
  canAdd: boolean;
  kind: string;
  /** Show this exact service's line (MC (Case Summary) uses the chronology card). */
  only?: string;
}) {
  const queryClient = useQueryClient();
  const split = useMmrSplit();
  const { user } = useCurrentUser();
  const baseCfg = KIND[kind as Kind] ?? genericConfig(kind);
  // A service shown through another's card (MC (Case Summary) via the
  // chronology card) keeps its own name, count and index rules.
  const cfg =
    only && only !== baseCfg.services[0]
      ? { ...baseCfg, ...genericConfig(only), icon: baseCfg.icon }
      : baseCfg;
  const Icon = cfg.icon;
  const dataRows = cfg.count;
  const line = (only ? [only] : cfg.services)
    .map((svc) => (data.lines ?? []).find((l) => l.service === svc))
    .find(Boolean);

  const { data: ws, isLoading } = useQuery({
    queryKey: ["workspace", line?.id],
    queryFn: () => fetchWorkspace(line!.id),
    enabled: !!line,
  });
  const { data: index } = useQuery({
    queryKey: ["case-index", data.id],
    queryFn: () => fetchCaseIndex(data.id),
    enabled: !!line && cfg.fromIndex,
  });

  const [content, setContent] = useState<DeliverableContent | null>(null);
  const [base, setBase] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [view, setView] = useState<"form" | "word">("form");
  const dirtyRef = useRef(false);
  const markSaved = useStepSaved();
  const latest = useRef({ content, base, lineId: line?.id });
  latest.current = { content, base, lineId: line?.id };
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

  /** Explicit save (card's Save or the step's Save): saves, then ticks the checklist. */
  const saveNow = useCallback(async () => {
    const ok = await flush();
    if (ok) {
      setSaveState("saved");
      if (line) markSaved?.(line.service);
    }
    return ok;
  }, [flush, line, markSaved]);
  useStepSaver(saveNow);

  // Leaving the step (Next / Previous) with edits not yet saved: save them now.
  useEffect(
    () => () => {
      const { content: c, base: b, lineId } = latest.current;
      if (!dirtyRef.current || !c || !b || !lineId) return;
      void saveContent(lineId, c, b)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ["workspace", lineId] });
        })
        .catch(() => undefined);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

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
      setNote(cfg.filled(r.added, r.skippedPrior));
      dirtyRef.current = false;
      queryClient.invalidateQueries({ queryKey: ["workspace", line!.id] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Could not fill from the index."),
  });

  // First open: an empty document fills itself from the index.
  useEffect(() => {
    if (!cfg.fromIndex || autoFilled.current || !ws?.canEdit || !content || !index) return;
    if (index.entries.length === 0 || dataRows(content) > 0) return;
    autoFilled.current = true;
    fill.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws?.canEdit, content, index]);

  const add = useMutation({
    mutationFn: () => addServiceToCase(data.id, kind),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["case", data.id] });
      queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : `Could not add the ${cfg.title}.`),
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
          <Icon size={18} />
          <h3 className="portal-section-title text-pine">{cfg.title}</h3>
        </div>
        <p className="mt-2 text-sm text-ink/70">{cfg.addBlurb}</p>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        <Button className="mt-4" size="md" onClick={() => add.mutate()} disabled={add.isPending}>
          <Plus size={14} /> {add.isPending ? "Adding…" : `Add ${cfg.title} to this case`}
        </Button>
      </div>
    );
  }

  // Firms see it only once it's released.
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
        <Icon size={18} />
        <h3 className="portal-section-title text-pine">{cfg.title}</h3>
        <LineStatusPill status={line.status} />
        {ws?.deliverable && (
          <span className="rounded-full bg-mint px-2.5 py-1 text-xs font-semibold text-pine">
            v{ws.deliverable.version} {ws.deliverable.releasedAt ? "· released" : "· draft"}
          </span>
        )}
        {editable && (
          <span className="flex items-center gap-1 text-xs text-ink/60">
            {saveState === "saving" && <Loader2 size={12} className="animate-spin" />}
            {saveState === "dirty" && <Clock size={12} />}
            {saveState === "saved" && <CheckCircle2 size={12} />}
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
        {editable && !markSaved && (
          <Button
            size="md"
            disabled={saveState === "saving"}
            onClick={() => void saveNow()}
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

      {isLoading && <p className="text-sm text-ink/50">Loading {cfg.title}…</p>}
      {ws && !ws.deliverable && (
        <p className="text-sm text-ink/60">
          {line.status === "NOT_STARTED"
            ? `The ${cfg.title} draft opens once the producer acknowledges the assignment (or the coordinator opens it).`
            : "Nothing released yet."}
        </p>
      )}

      {content && (
        <>
          <div className="flex flex-wrap items-center gap-2 border-y border-mint py-3">
            <SegmentedControl
              aria-label="View"
              value={view}
              onChange={(v) => {
                if (v === "word") void flush();
                setView(v);
              }}
              options={[
                {
                  value: "form",
                  label: (
                    <>
                      <PencilLine size={13} /> Form
                    </>
                  ),
                },
                {
                  value: "word",
                  label: (
                    <>
                      <FileType2 size={13} /> Word view
                    </>
                  ),
                },
              ]}
            />
            {editable && cfg.fromIndex && (
              <Button
                variant="secondary"
                size="md"
                disabled={fill.isPending}
                onClick={() => fill.mutate()}
              >
                <ListPlus size={14} /> {fill.isPending ? "Filling…" : "Fill from index"}
              </Button>
            )}
            <span className="text-xs text-ink/50">
              {dataRows(content)} {cfg.noun}
              {dataRows(content) === 1 ? "" : "s"}
              {index && cfg.fromIndex ? ` · ${index.entries.length} index rows` : ""}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {ws && (
                <DownloadButtons
                  lineId={line.id}
                  formats={kind === "MC" ? ws.formats.filter((f) => f !== "XLSX") : ws.formats}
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
                  title={`${cfg.title} — Word view`}
                  sandbox=""
                  srcDoc={previewHtml}
                  className="mx-auto block h-[80vh] w-full max-w-[850px] rounded bg-white shadow-[0_4px_20px_rgba(0,0,0,0.15)]"
                />
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-8">
              {kind === "DS" ? (
                <h4 className="text-center font-[Times_New_Roman,Times,serif] text-base font-bold text-black underline">
                  DEPOSITION SUMMARY
                </h4>
              ) : kind === "DL" ? (
                <h4 className="text-center font-[Times_New_Roman,Times,serif] text-base font-bold text-black underline">
                  SETTLEMENT DEMAND
                </h4>
              ) : kind === "NS" ? (
                <NarrativePageHead
                  patient={data.patientName?.trim() || data.matterName}
                  dob={data.patientDob ? usDate(data.patientDob) : null}
                />
              ) : kind !== "MC" ? (
                <h4 className="text-center font-[Times_New_Roman,Times,serif] text-base font-bold text-black underline">
                  {content.title}
                </h4>
              ) : (
                <ChronologyPageHead
                  patient={data.patientName?.trim() || data.matterName}
                  dob={data.patientDob ? usDate(data.patientDob) : null}
                  doi={data.dateOfInjury ? usDate(data.dateOfInjury) : null}
                />
              )}
              {content.sections.map((s) => (
                <SectionEditor
                  key={s.id}
                  section={s}
                  narrative={kind === "NS"}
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
