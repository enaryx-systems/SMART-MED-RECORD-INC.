"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  GripVertical,
  Loader2,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { fetchMmrUrl } from "@/lib/api/workflow";
import { mmrHref } from "@/lib/auth/role-routes";

// Split-screen merged records: the PDF docks to the right of the portal and
// the page on the left keeps working (fill the estimate, assign staff, edit a
// service) while the records stay open. The divider can be dragged; the
// panel survives navigation inside the portal until it's closed.

interface MmrTarget {
  caseId: string;
  pageCount: number;
  page: number;
  label?: string;
}

/** A single uploaded file shown beside the page (already fetched as a blob URL). */
interface DocTarget {
  url: string;
  fileName: string;
  mimeType: string;
  key: string;
}

interface MmrSplitApi {
  target: MmrTarget | null;
  doc: DocTarget | null;
  open: (t: Omit<MmrTarget, "page"> & { page?: number }) => void;
  openDoc: (d: DocTarget) => void;
  goTo: (page: number) => void;
  close: () => void;
}

const MmrSplitContext = createContext<MmrSplitApi | null>(null);

const NO_SPLIT: MmrSplitApi = {
  target: null,
  doc: null,
  open: () => undefined,
  openDoc: (d) => URL.revokeObjectURL(d.url),
  goTo: () => undefined,
  close: () => undefined,
};

/** Split-view controls; a harmless no-op outside the portal layout. */
export function useMmrSplit() {
  return useContext(MmrSplitContext) ?? NO_SPLIT;
}

const WIDTH_KEY = "smr_mmr_panel_width";
const MIN_WIDTH = 360;

export function MmrSplitProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<MmrTarget | null>(null);
  const [doc, setDoc] = useState<DocTarget | null>(null);
  // One thing beside the page at a time; free a replaced document's blob.
  const replaceDoc = useCallback((next: DocTarget | null) => {
    setDoc((prev) => {
      if (prev && prev.url !== next?.url) URL.revokeObjectURL(prev.url);
      return next;
    });
  }, []);
  const open = useCallback<MmrSplitApi["open"]>(
    (t) => {
      replaceDoc(null);
      setTarget({ ...t, page: Math.min(Math.max(1, t.page ?? 1), Math.max(1, t.pageCount)) });
    },
    [replaceDoc],
  );
  const openDoc = useCallback(
    (d: DocTarget) => {
      setTarget(null);
      replaceDoc(d);
    },
    [replaceDoc],
  );
  const goTo = useCallback(
    (page: number) =>
      setTarget((t) =>
        t ? { ...t, page: Math.min(Math.max(1, page), Math.max(1, t.pageCount)) } : t,
      ),
    [],
  );
  const close = useCallback(() => {
    setTarget(null);
    replaceDoc(null);
  }, [replaceDoc]);
  const value = useMemo(
    () => ({ target, doc, open, openDoc, goTo, close }),
    [target, doc, open, openDoc, goTo, close],
  );
  return <MmrSplitContext.Provider value={value}>{children}</MmrSplitContext.Provider>;
}

/** The docked right-hand panel. Render it as a sibling after <main>. */
export function MmrSplitPanel() {
  const { target, doc, goTo, close } = useMmrSplit();
  const [width, setWidth] = useState(640);
  const [dragging, setDragging] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(WIDTH_KEY));
    if (saved >= MIN_WIDTH) setWidth(saved);
  }, []);

  useEffect(() => {
    if (!target && !doc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (e.target as HTMLElement)?.tagName !== "INPUT") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, doc, close]);

  // Drag the divider to resize; the PDF iframe would swallow pointer events
  // mid-drag, so a transparent shield covers it while dragging.
  function startDrag(e: React.PointerEvent) {
    e.preventDefault();
    setDragging(true);
    const right = panelRef.current?.getBoundingClientRect().right ?? window.innerWidth;
    const move = (ev: PointerEvent) => {
      const max = Math.max(MIN_WIDTH, window.innerWidth * 0.75);
      setWidth(Math.round(Math.min(max, Math.max(MIN_WIDTH, right - ev.clientX))));
    };
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setWidth((w) => {
        window.localStorage.setItem(WIDTH_KEY, String(w));
        return w;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  const {
    data: url,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["mmr-url", target?.caseId, target?.pageCount],
    queryFn: () => fetchMmrUrl(target!.caseId),
    enabled: !!target && target.pageCount > 0,
    staleTime: Infinity,
  });

  if (!target && !doc) return null;
  const page = target?.page ?? 1;
  const pageCount = target?.pageCount ?? 0;

  const handle = (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Drag to resize"
      onPointerDown={startDrag}
      className="group absolute inset-y-0 -left-1.5 z-10 hidden w-3 cursor-col-resize items-center justify-center lg:flex"
    >
      <span className="flex h-12 w-3 items-center justify-center rounded-full bg-pine/15 text-pine group-hover:bg-emerald group-hover:text-white">
        <GripVertical size={12} />
      </span>
    </div>
  );

  if (doc) {
    const isImage = doc.mimeType.startsWith("image/");
    const isInline =
      isImage || doc.mimeType === "application/pdf" || doc.mimeType.startsWith("text/");
    return (
      <aside
        ref={panelRef}
        aria-label={doc.fileName}
        style={{ width }}
        className="relative flex shrink-0 flex-col border-l border-pine/20 bg-white shadow-[-8px_0_24px_rgba(0,69,58,0.12)] max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-50 max-lg:!w-full"
      >
        {handle}
        <div className="flex items-center gap-2 border-b border-mint px-3 py-2.5">
          <FileText size={15} className="text-emerald" />
          <div className="mr-auto min-w-0 truncate text-sm font-semibold text-pine">
            {doc.fileName}
          </div>
          <button
            type="button"
            onClick={close}
            className="rounded-lg p-1.5 text-ink/60 hover:bg-mint hover:text-ink"
            aria-label="Close document"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>
        <div className="relative flex-1 overflow-auto bg-[#525659]">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={doc.url} alt={doc.fileName} className="mx-auto max-w-full" />
          ) : isInline ? (
            <iframe
              title={doc.fileName}
              src={doc.mimeType === "application/pdf" ? `${doc.url}#view=FitH&navpanes=0` : doc.url}
              className="h-full w-full bg-white"
            />
          ) : (
            <p className="m-4 rounded-lg bg-white px-3 py-2 text-sm text-ink/70">
              This file type can&rsquo;t be previewed in the browser — use its download button.
            </p>
          )}
          {dragging && <div className="absolute inset-0 cursor-col-resize" />}
        </div>
      </aside>
    );
  }
  if (!target) return null;

  return (
    <aside
      ref={panelRef}
      aria-label="Merged medical records"
      style={{ width }}
      className="relative flex shrink-0 flex-col border-l border-pine/20 bg-white shadow-[-8px_0_24px_rgba(0,69,58,0.12)] max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-50 max-lg:!w-full"
    >
      {handle}

      <div className="flex flex-wrap items-center gap-2 border-b border-mint px-3 py-2.5">
        <BookOpen size={15} className="text-emerald" />
        <div className="mr-auto min-w-0">
          <div className="truncate text-sm font-semibold text-pine">Merged medical records</div>
          <div className="truncate text-[11px] text-ink/50">
            {target.label ? `${target.label} · ` : ""}
            {pageCount} pages · page number = PDF REF
          </div>
        </div>
        <button
          type="button"
          onClick={() => goTo(page - 1)}
          disabled={page <= 1}
          className="rounded-lg border border-pine/20 p-1.5 text-pine hover:bg-mint disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
        </button>
        <input
          type="number"
          min={1}
          max={pageCount}
          value={page}
          onChange={(e) => goTo(Number(e.target.value) || 1)}
          aria-label="Page"
          className="w-14 rounded-lg border border-pine/25 px-1.5 py-1 text-center text-sm outline-none focus:border-emerald"
        />
        <span className="text-xs text-ink/50">/ {pageCount}</span>
        <button
          type="button"
          onClick={() => goTo(page + 1)}
          disabled={page >= pageCount}
          className="rounded-lg border border-pine/20 p-1.5 text-pine hover:bg-mint disabled:opacity-40"
          aria-label="Next page"
        >
          <ChevronRight size={14} />
        </button>
        <Link
          href={mmrHref(target.caseId, page)}
          target="_blank"
          className="rounded-lg p-1.5 text-emerald hover:bg-mint"
          title="Open in a new tab"
        >
          <ExternalLink size={14} />
        </Link>
        <button
          type="button"
          onClick={close}
          className="rounded-lg p-1.5 text-ink/60 hover:bg-mint hover:text-ink"
          aria-label="Close records"
          title="Close (Esc)"
        >
          <X size={16} />
        </button>
      </div>

      <div className="relative flex-1 bg-[#525659]">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white">
            <Loader2 size={16} className="animate-spin" /> Loading records…
          </div>
        )}
        {error && (
          <p className="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error instanceof ApiError ? error.message : "Could not load the merged records."}
          </p>
        )}
        {url && (
          <iframe
            key={`${url}-${page}`}
            title="Merged medical records"
            src={`${url}#page=${page}&view=FitH&navpanes=0`}
            className="h-full w-full"
          />
        )}
        {dragging && <div className="absolute inset-0 cursor-col-resize" />}
      </div>
    </aside>
  );
}

/** Opens (or closes) the merged records beside the page. */
export function MmrButton({
  caseId,
  pageCount,
  label,
}: {
  caseId: string;
  pageCount: number;
  label?: string;
}) {
  const { target, open, close } = useMmrSplit();
  if (pageCount <= 0) return null;
  const showing = target?.caseId === caseId;
  return (
    <button
      type="button"
      onClick={() => (showing ? close() : open({ caseId, pageCount, label }))}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-4 py-2 text-sm font-semibold transition-colors duration-fast ${
        showing
          ? "border-emerald bg-emerald text-white hover:bg-pine"
          : "border-pine/25 bg-white text-pine hover:bg-mint/60"
      }`}
    >
      <BookOpen size={14} />{" "}
      {showing ? "Hide merged records" : `View merged records (${pageCount} pp.)`}
    </button>
  );
}
