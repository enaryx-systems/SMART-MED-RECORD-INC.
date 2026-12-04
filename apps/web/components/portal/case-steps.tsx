"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  FileClock,
  Eye,
  Info,
  Loader2,
  Lock,
  PencilLine,
  Save,
} from "lucide-react";
import { Button } from "@/components/portal/button";

// Case workspace as a checklist of steps: the case overview, the merged
// records and index, one page per service the client ordered, then billing
// and activity. One step shows at a time. Each step has "Save draft" and
// "Save": Save ticks it green, Save draft keeps the work and marks it
// "Draft". Nothing saves on its own — leaving a step with edits that were
// neither saved nor drafted asks first, then throws them away, and the step
// shows yellow ("Not saved"). The marks are kept per case in the browser, so
// they survive a refresh.

/** What the page knows about a step. */
export type StepState = "done" | "progress" | "review" | "todo" | "locked" | "info";
/** What the checklist shows: the page's state plus the user's saves. */
type ViewState = StepState | "saved" | "draft" | "unsaved";

export interface CaseStep {
  id: string;
  title: string;
  /** One line under the step title. */
  hint?: string;
  group: string;
  state: StepState;
  /** Status text shown instead of the default for `state` (e.g. "Final audit"). */
  stateLabel?: string;
  render: () => ReactNode;
}

interface StepSaver {
  save: () => Promise<boolean>;
  isDirty: () => boolean;
}
interface StepsContext {
  markSaved: (stepId: string) => void;
  setSaver: (saver: StepSaver | null) => void;
}
const Ctx = createContext<StepsContext | null>(null);

/** Lets a card inside a step tick the checklist after its own Save button. */
export const useStepSaved = () => useContext(Ctx)?.markSaved ?? null;

/**
 * Registers what the step's Save / Save draft buttons do (e.g. save the
 * deliverable form; resolve `true` when saved) and whether it has edits that
 * aren't saved yet. Steps without one are simply confirmed.
 */
export function useStepSaver(fn: () => Promise<boolean>, isDirty: () => boolean = () => false) {
  const ctx = useContext(Ctx);
  const ref = useRef({ fn, isDirty });
  ref.current = { fn, isDirty };
  useEffect(() => {
    if (!ctx) return;
    ctx.setSaver({ save: () => ref.current.fn(), isDirty: () => ref.current.isDirty() });
    return () => ctx.setSaver(null);
  }, [ctx]);
}

const STATE: Record<ViewState, { label: string; tone: string; icon: typeof Circle }> = {
  done: { label: "Complete", tone: "text-emerald", icon: CheckCircle2 },
  saved: { label: "Saved", tone: "text-emerald", icon: CheckCircle2 },
  draft: { label: "Draft", tone: "text-gold", icon: FileClock },
  unsaved: { label: "Not saved", tone: "text-amber-600", icon: AlertTriangle },
  progress: { label: "In progress", tone: "text-gold", icon: PencilLine },
  review: { label: "In review", tone: "text-[#2F6F9F]", icon: Eye },
  todo: { label: "To do", tone: "text-ink/35", icon: Circle },
  locked: { label: "Not open yet", tone: "text-ink/30", icon: Lock },
  info: { label: "Reference", tone: "text-ink/40", icon: Info },
};

const isGreen = (v: ViewState) => v === "done" || v === "saved";

function StateIcon({ state, size = 18 }: { state: ViewState; size?: number }) {
  const S = STATE[state];
  const Icon = S.icon;
  return <Icon size={size} className={`shrink-0 ${S.tone}`} />;
}

const card = "portal-card";

interface Marks {
  saved: string[];
  draft: string[];
  skipped: string[];
}

const NO_MARKS: Marks = { saved: [], draft: [], skipped: [] };

/** This case's saved / not-saved marks from browser storage (empty if none or unreadable). */
function readMarks(storageKey?: string): Marks {
  if (!storageKey || typeof window === "undefined") return NO_MARKS;
  try {
    const m = JSON.parse(
      window.localStorage.getItem(`case-steps:${storageKey}`) ?? "null",
    ) as Marks | null;
    return m && Array.isArray(m.saved) && Array.isArray(m.skipped)
      ? { ...m, draft: Array.isArray(m.draft) ? m.draft : [] }
      : NO_MARKS;
  } catch {
    return NO_MARKS;
  }
}

export function CaseSteps({
  steps,
  asideFooter,
  storageKey,
}: {
  steps: CaseStep[];
  asideFooter?: ReactNode;
  /** Where this case's saved / not-saved marks are kept (browser storage). */
  storageKey?: string;
}) {
  const [current, setCurrent] = useState(0);
  // Read the stored marks while creating the state, so nothing can write the
  // empty starting value over them first (React runs effects twice in dev).
  const [marks, setMarks] = useState<Marks>(() => readMarks(storageKey));
  const [saving, setSaving] = useState<"" | "draft" | "final">("");
  const [flash, setFlash] = useState<"" | "ok" | "err">("");
  const saverRef = useRef<StepSaver | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  // Keep the marks for this case so they survive a refresh.
  useEffect(() => {
    if (!storageKey) return;
    try {
      window.localStorage.setItem(`case-steps:${storageKey}`, JSON.stringify(marks));
    } catch {
      /* storage unavailable: marks last for this visit only */
    }
  }, [marks, storageKey]);

  const markSaved = useCallback(
    (id: string) =>
      setMarks((m) => ({
        saved: m.saved.includes(id) ? m.saved : [...m.saved, id],
        draft: m.draft.filter((x) => x !== id),
        skipped: m.skipped.filter((x) => x !== id),
      })),
    [],
  );
  const markDraft = (id: string) =>
    setMarks((m) => ({
      saved: m.saved.filter((x) => x !== id),
      draft: m.draft.includes(id) ? m.draft : [...m.draft, id],
      skipped: m.skipped.filter((x) => x !== id),
    }));
  const ctx = useMemo<StepsContext>(
    () => ({ markSaved, setSaver: (saver) => (saverRef.current = saver) }),
    [markSaved],
  );

  const view = useCallback(
    (s: CaseStep): ViewState => {
      if (s.state === "locked" || s.state === "done") return s.state;
      if (marks.saved.includes(s.id)) return "saved";
      if (marks.draft.includes(s.id)) return "draft";
      if (marks.skipped.includes(s.id)) return "unsaved";
      return s.state;
    },
    [marks],
  );
  const labelOf = (s: CaseStep) => {
    const v = view(s);
    // A saved draft on a line nobody has started in the workflow yet just reads
    // "Saved"; once the line moves (In progress, Under review…) that status is shown too.
    if (v === "saved")
      return s.stateLabel && s.state !== "todo" ? `Saved · ${s.stateLabel}` : "Saved";
    if (v === "draft")
      return s.stateLabel && s.state !== "todo" ? `Draft · ${s.stateLabel}` : "Draft saved";
    if (v === "unsaved") return "Not saved";
    return s.stateLabel ?? STATE[v].label;
  };

  // Open the step named in the URL (#step-NS), so a refresh or a shared link lands there.
  useEffect(() => {
    const id = window.location.hash.replace(/^#step-/, "");
    const i = steps.findIndex((s) => s.id === id);
    if (i >= 0) setCurrent(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (current > steps.length - 1) setCurrent(Math.max(0, steps.length - 1));
  }, [steps.length, current]);

  // Keep the active node in view on the timeline.
  useEffect(() => {
    stripRef.current
      ?.querySelector<HTMLElement>(`[data-step="${current}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [current]);

  const step = steps[Math.min(current, steps.length - 1)];

  const go = (i: number) => {
    if (i < 0 || i >= steps.length || i === current) return;
    // Edits that were neither saved nor drafted are thrown away on leaving.
    if (
      saverRef.current?.isDirty() &&
      !window.confirm(
        "This step has changes that aren't saved. Leave and discard them?\n\nChoose Cancel, then Save or Save draft, to keep them.",
      )
    )
      return;
    // Leaving a step that wasn't saved (or drafted) marks it yellow.
    if (
      step &&
      !["locked", "done"].includes(step.state) &&
      !marks.saved.includes(step.id) &&
      !marks.draft.includes(step.id)
    )
      setMarks((m) =>
        m.skipped.includes(step.id) ? m : { ...m, skipped: [...m.skipped, step.id] },
      );
    setFlash("");
    setCurrent(i);
    window.history.replaceState(null, "", `#step-${steps[i].id}`);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const save = async (mode: "draft" | "final") => {
    if (!step || step.state === "locked" || saving) return;
    setSaving(mode);
    let ok = true;
    try {
      if (saverRef.current) ok = await saverRef.current.save();
    } catch {
      ok = false;
    }
    setSaving("");
    if (ok) (mode === "final" ? markSaved : markDraft)(step.id);
    setFlash(ok ? "ok" : "err");
    window.setTimeout(() => setFlash(""), 3000);
  };

  const greenCount = steps.filter((s) => isGreen(view(s))).length;
  const pct = steps.length ? Math.round((greenCount / steps.length) * 100) : 0;
  const prev = steps[current - 1];
  const next = steps[current + 1];

  // First step of each group carries the group label above its node.
  const groupStart = useMemo(
    () => new Set(steps.map((s, i) => (i === 0 || steps[i - 1].group !== s.group ? i : -1))),
    [steps],
  );

  if (!step) return null;
  const stepView = view(step);

  return (
    <Ctx.Provider value={ctx}>
      <div ref={topRef} className="scroll-mt-24" />
      <div className="space-y-5 pb-24 lg:pb-0">
        {/* ---------------- checklist timeline */}
        <section className={`${card} p-4 sm:p-5`} aria-label="Case checklist">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Progress done={greenCount} total={steps.length} pct={pct} />
            <div className="hidden items-center gap-3 text-xs text-ink/60 md:flex">
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald" /> Saved
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-gold" /> Draft
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Not saved
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-pine/25" /> To do
              </span>
            </div>
            {asideFooter && <div className="w-full sm:ml-auto sm:w-80">{asideFooter}</div>}
          </div>

          <div
            ref={stripRef}
            className="-mx-4 mt-4 overflow-x-auto px-4 pb-1 [scrollbar-width:thin] sm:-mx-5 sm:px-5"
          >
            <ol className="flex min-w-max">
              {steps.map((s, i) => {
                const v = view(s);
                const active = i === current;
                const last = i === steps.length - 1;
                return (
                  <li key={s.id} data-step={i} className="relative w-32 shrink-0 sm:w-36">
                    <p
                      className={`mb-2 h-3.5 truncate px-1 text-center text-2xs font-bold uppercase tracking-[0.12em] ${
                        groupStart.has(i) ? "text-ink/40" : "invisible"
                      }`}
                    >
                      {s.group}
                    </p>
                    {/* connector to the next step: green once this one is saved */}
                    {!last && (
                      <span
                        aria-hidden
                        className={`absolute left-1/2 top-[39px] h-0.5 w-full ${
                          isGreen(v) ? "bg-emerald" : v === "unsaved" ? "bg-amber-300" : "bg-mint"
                        }`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => go(i)}
                      aria-current={active ? "step" : undefined}
                      title={`${s.title} — ${labelOf(s)}`}
                      className="group relative flex w-full flex-col items-center px-1.5 text-center outline-none"
                    >
                      <Node state={v} n={i + 1} active={active} />
                      <span
                        className={`mt-2 line-clamp-2 text-xs leading-snug ${
                          active
                            ? "font-semibold text-pine"
                            : "font-medium text-ink/70 group-hover:text-pine"
                        }`}
                      >
                        {s.title}
                      </span>
                      <span className={`mt-0.5 max-w-full truncate text-2xs ${STATE[v].tone}`}>
                        {labelOf(s)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* ---------------- step heading */}
        <div className="flex flex-wrap items-start justify-between gap-3 px-1">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-emerald">
              {step.group} · Step {current + 1} of {steps.length}
            </p>
            <h2 className="portal-page-title mt-1 text-pine">{step.title}</h2>
            {step.hint && <p className="mt-1 text-sm text-ink/60">{step.hint}</p>}
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              stepView === "unsaved"
                ? "border-amber-300 bg-amber-50"
                : stepView === "draft"
                  ? "border-gold/40 bg-gold/5"
                  : isGreen(stepView)
                    ? "border-emerald/30 bg-emerald/5"
                    : "border-pine/15 bg-white"
            } ${STATE[stepView].tone}`}
          >
            <StateIcon state={stepView} size={14} />
            {labelOf(step)}
          </span>
        </div>

        {/* ---------------- step page */}
        <div key={step.id} className="animate-step-in space-y-6 motion-reduce:animate-none">
          {step.state === "locked" ? (
            <div className={`${card} flex items-start gap-3 p-6 text-sm text-ink/70`}>
              <Lock size={18} className="mt-0.5" />
              <p>
                This step opens once the firm&rsquo;s records are received. Upload or request the
                records from the case overview first.
              </p>
            </div>
          ) : (
            step.render()
          )}
        </div>

        {/* ---------------- previous / save / next */}
        <StepNav
          prev={prev ? { title: prev.title, onClick: () => go(current - 1) } : undefined}
          next={next ? { title: next.title, onClick: () => go(current + 1) } : undefined}
          onSave={step.state === "locked" ? undefined : () => void save("final")}
          onDraft={step.state === "locked" ? undefined : () => void save("draft")}
          saving={saving}
          saved={isGreen(stepView)}
          drafted={stepView === "draft"}
          flash={flash}
          allDone={!next && greenCount === steps.length}
        />
      </div>
    </Ctx.Provider>
  );
}

/** A timeline node: green tick once saved, yellow when left unsaved, else the number. */
function Node({ state, n, active }: { state: ViewState; n: number; active: boolean }) {
  const ring = active ? "ring-4 ring-emerald/20" : "";
  const base = `relative z-10 flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-shadow ${ring}`;
  if (isGreen(state))
    return (
      <span className={`${base} bg-emerald text-white`}>
        <Check size={18} strokeWidth={3} />
      </span>
    );
  if (state === "unsaved")
    return (
      <span
        className={`${base} border-2 border-amber-400 bg-amber-100 text-amber-700 ${active ? "ring-amber-300/40" : ""}`}
      >
        {n}
      </span>
    );
  if (state === "todo" || state === "info")
    return (
      <span
        className={`${base} border-2 bg-white ${active ? "border-emerald text-emerald" : "border-pine/25 text-ink/50"}`}
      >
        {n}
      </span>
    );
  const S = STATE[state];
  const Icon = S.icon;
  return (
    <span
      className={`${base} border-2 bg-white ${active ? "border-emerald" : "border-current"} ${S.tone}`}
    >
      <Icon size={16} />
    </span>
  );
}

function Progress({ done, total, pct }: { done: number; total: number; pct: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-3">
      <svg width="56" height="56" viewBox="0 0 56 56" className="shrink-0" aria-hidden>
        <circle cx="28" cy="28" r={r} fill="none" strokeWidth="6" className="stroke-mint" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * pct) / 100}
          transform="rotate(-90 28 28)"
          className="stroke-emerald transition-all duration-500"
        />
        <text x="28" y="32" textAnchor="middle" className="fill-pine text-[12px] font-bold">
          {pct}%
        </text>
      </svg>
      <div>
        <p className="text-sm font-semibold text-pine">Case checklist</p>
        <p className="text-xs text-ink/60">
          {done} of {total} saved
        </p>
      </div>
    </div>
  );
}

function StepNav({
  prev,
  next,
  onSave,
  onDraft,
  saving,
  saved,
  drafted,
  flash,
  allDone,
}: {
  prev?: { title: string; onClick: () => void };
  next?: { title: string; onClick: () => void };
  onSave?: () => void;
  onDraft?: () => void;
  saving: "" | "draft" | "final";
  saved: boolean;
  drafted: boolean;
  flash: "" | "ok" | "err";
  allDone: boolean;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-pine/15 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(0,69,58,0.08)] backdrop-blur lg:static lg:z-auto lg:rounded-2xl lg:border-[1.5px] lg:border-pine/20 lg:px-5 lg:shadow-none">
      <div className="flex w-full items-center justify-between gap-2 sm:gap-3">
        <Button variant="secondary" onClick={prev?.onClick} disabled={!prev}>
          <ArrowLeft size={16} />
          <span className="hidden md:inline">{prev ? `Previous: ${prev.title}` : "Previous"}</span>
          <span className="hidden min-[420px]:inline md:hidden">Back</span>
        </Button>
        <div className="flex items-center gap-2">
          {/* Success shows on the button itself; only a failure gets a message. */}
          {flash === "err" && (
            <span role="status" className="text-xs font-semibold text-red-600">
              Could not save
            </span>
          )}
          {onDraft && (
            <Button
              variant="secondary"
              onClick={onDraft}
              disabled={!!saving}
              title="Keep your work as a draft — the step isn't marked done"
              className={drafted ? "!border-gold/40 !bg-gold/5" : ""}
            >
              {saving === "draft" ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <FileClock size={16} />
              )}
              <span className="hidden sm:inline">
                {saving === "draft" ? "Saving…" : drafted ? "Draft saved" : "Save draft"}
              </span>
              <span className="sm:hidden">{saving === "draft" ? "…" : "Draft"}</span>
            </Button>
          )}
          {onSave && (
            <Button
              variant="outline"
              onClick={onSave}
              disabled={!!saving}
              className={saved ? "!border-emerald/40 !bg-emerald/5" : ""}
            >
              {saving === "final" ? (
                <Loader2 size={16} className="animate-spin" />
              ) : saved ? (
                <CheckCircle2 size={16} />
              ) : (
                <Save size={16} />
              )}
              {saving === "final" ? "Saving…" : saved ? "Saved" : "Save"}
            </Button>
          )}
          {next ? (
            <Button onClick={next.onClick}>
              <span className="hidden max-w-[16rem] truncate md:inline">Next: {next.title}</span>
              <span className="md:hidden">Next</span>
              <ArrowRight size={16} />
            </Button>
          ) : (
            <span
              className={`inline-flex h-9 items-center gap-1.5 px-3 text-sm font-semibold ${allDone ? "text-emerald" : "text-ink/50"}`}
            >
              <CheckCircle2 size={16} />{" "}
              <span className="hidden sm:inline">{allDone ? "Every step saved" : "Last step"}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
