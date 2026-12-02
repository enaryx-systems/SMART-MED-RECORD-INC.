"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, Loader2, X } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { fetchMmrUrl } from "@/lib/api/workflow";
import { mmrHref } from "@/lib/auth/role-routes";

/**
 * Merged medical records in a panel on the right, so the case page stays in
 * view while the records are read. Page number = PDF REF.
 */
export function MmrDrawer({
  caseId,
  pageCount,
  open,
  onClose,
  initialPage = 1,
}: {
  caseId: string;
  pageCount: number;
  open: boolean;
  onClose: () => void;
  initialPage?: number;
}) {
  const [page, setPage] = useState(initialPage);
  useEffect(() => {
    if (open) setPage(initialPage);
  }, [open, initialPage]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Fetched with the user's token (the API needs it), shown via a blob URL.
  // Keyed on the page count so regenerating the records reloads the file.
  const {
    data: url,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["mmr-url", caseId, pageCount],
    queryFn: () => fetchMmrUrl(caseId),
    enabled: open && pageCount > 0,
    staleTime: Infinity,
  });

  if (!open) return null;
  const go = (p: number) => setPage(Math.min(Math.max(1, p), Math.max(1, pageCount)));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Merged medical records"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="flex-1 bg-ink/30 backdrop-blur-[1px]"
      />
      <div className="flex h-full w-full max-w-[min(900px,60vw)] min-w-[360px] flex-col bg-white shadow-[-16px_0_40px_rgba(0,69,58,0.25)] max-sm:max-w-full">
        <div className="flex flex-wrap items-center gap-2 border-b border-mint px-4 py-3">
          <BookOpen size={16} className="text-emerald" />
          <h2 className="mr-auto text-sm font-semibold text-pine">
            Merged medical records{" "}
            <span className="font-normal text-ink/50">· {pageCount} pages</span>
          </h2>
          <button
            type="button"
            onClick={() => go(page - 1)}
            disabled={page <= 1}
            className="rounded-lg border border-pine/20 p-1.5 text-pine hover:bg-mint disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft size={14} />
          </button>
          <label className="flex items-center gap-1 text-xs text-ink/60">
            Page
            <input
              type="number"
              min={1}
              max={pageCount}
              value={page}
              onChange={(e) => go(Number(e.target.value) || 1)}
              className="w-16 rounded-lg border border-pine/25 px-2 py-1 text-center text-sm text-ink outline-none focus:border-emerald"
            />
            / {pageCount}
          </label>
          <button
            type="button"
            onClick={() => go(page + 1)}
            disabled={page >= pageCount}
            className="rounded-lg border border-pine/20 p-1.5 text-pine hover:bg-mint disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight size={14} />
          </button>
          <Link
            href={mmrHref(caseId, page)}
            target="_blank"
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-emerald hover:bg-mint"
            title="Open in a new tab"
          >
            <ExternalLink size={13} /> New tab
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink/60 hover:bg-mint hover:text-ink"
            aria-label="Close panel"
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
          {/* key forces the PDF viewer to jump when the page changes */}
          {url && (
            <iframe
              key={page}
              title="Merged medical records"
              src={`${url}#page=${page}&view=FitH`}
              className="h-full w-full"
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Button that opens the merged records in the right-hand panel. */
export function MmrButton({ caseId, pageCount }: { caseId: string; pageCount: number }) {
  const [open, setOpen] = useState(false);
  if (pageCount <= 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg border-2 border-pine/25 bg-white px-4 py-2 text-sm font-semibold text-pine transition-colors duration-fast hover:bg-mint/60"
      >
        <BookOpen size={14} /> View merged records ({pageCount} pp.)
      </button>
      <MmrDrawer caseId={caseId} pageCount={pageCount} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
