"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { fetchCase } from "@/lib/api/client";
import { fetchMmrUrl } from "@/lib/api/workflow";
import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/portal/button";
import { PdfPageViewer, useIsCompact } from "@/components/portal/pdf-page-viewer";

// Records viewer (Build Spec §7.3.6): the merged medical records with page
// navigation, so every PDF REF in a deliverable can be checked in the portal.
function Viewer() {
  const { caseId } = useParams<{ caseId: string }>();
  const search = useSearchParams();
  const [page, setPage] = useState(Number(search.get("page")) || 1);
  useEffect(() => setPage(Number(search.get("page")) || 1), [search]);

  const { data: c } = useQuery({ queryKey: ["case", caseId], queryFn: () => fetchCase(caseId) });
  const { data: url, isError } = useQuery({
    queryKey: ["mmr-url", caseId],
    queryFn: () => fetchMmrUrl(caseId),
    staleTime: Infinity,
  });
  const total = c?.mmrPageCount ?? 0;
  const compact = useIsCompact();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Merged medical records"
        description={
          c
            ? `${c.caseNumber} — ${c.matterName} · ${total} stamped pages (page number = PDF REF)`
            : ""
        }
        actions={
          <div className="hidden items-center gap-2 text-sm lg:flex">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <input
              type="number"
              min={1}
              max={total || undefined}
              value={page}
              onChange={(e) => setPage(Math.max(1, Number(e.target.value) || 1))}
              className="portal-input !h-8 !w-16 !px-1 text-center"
            />
            <span className="text-ink/60">/ {total}</span>
            <Button
              variant="secondary"
              size="md"
              onClick={() => setPage((p) => (total ? Math.min(total, p + 1) : p + 1))}
            >
              Next
            </Button>
          </div>
        }
      />
      {isError && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          The merged records aren&rsquo;t available yet.
        </p>
      )}
      {url &&
        (compact ? (
          <div className="portal-card h-[calc(100dvh-9rem)] overflow-hidden">
            <PdfPageViewer url={url} page={page} onPageChange={setPage} />
          </div>
        ) : (
          <iframe
            key={page}
            title="Merged medical records"
            src={`${url}#page=${page}`}
            className="portal-card h-[80vh] w-full"
          />
        ))}
    </div>
  );
}

export default function MmrPage() {
  return (
    <Suspense fallback={<p className="text-sm text-ink/50">Loading…</p>}>
      <Viewer />
    </Suspense>
  );
}
