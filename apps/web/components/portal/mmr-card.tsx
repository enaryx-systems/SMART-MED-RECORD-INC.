"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileStack,
  FileSearch,
  RefreshCw,
} from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { downloadMmr, fetchMmrContents, generateMmr } from "@/lib/api/workflow";
import { fetchCaseIndex } from "@/lib/api/indexing";
import { lineHref } from "@/lib/auth/role-routes";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { usDate } from "@/lib/types/deliverable";
import type { Case } from "@/lib/types/portal";
import { Button, IconButton, buttonClass } from "@/components/portal/button";
import { LineStatusPill } from "@/components/portal/line-status-pill";
import { MmrButton, useMmrSplit } from "@/components/portal/mmr-split";
import { DataTable } from "@/components/portal/data-table";

// Merged Medical Records on the case page: every upload merged in order of
// receipt, each page stamped 001… in the lower-right corner, one bookmark per
// document. Lists which document is on which pages (click to open it in the
// viewer), and lets the coordinator/producer generate or regenerate it.

const stamp = (page: number, total: number) =>
  String(page).padStart(Math.max(3, String(total).length), "0");

export function MmrCard({ data }: { data: Case }) {
  const queryClient = useQueryClient();
  const split = useMmrSplit();
  const { user } = useCurrentUser();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [downloading, setDownloading] = useState(false);
  const line = (data.lines ?? []).find((l) => l.service === "MMR");
  const canGenerate =
    (user?.role === "ADMIN" || user?.role === "PRODUCER") &&
    !["DRAFT", "CLOSED", "CANCELED"].includes(data.status);
  const generated = data.mmrPageCount > 0;

  const { data: contents } = useQuery({
    queryKey: ["mmr-contents", data.id, data.mmrGeneratedAt],
    queryFn: () => fetchMmrContents(data.id),
    enabled: generated,
  });
  const { data: index } = useQuery({
    queryKey: ["case-index", data.id],
    queryFn: () => fetchCaseIndex(data.id),
    enabled: generated && canGenerate,
  });

  const generate = useMutation({
    mutationFn: () => generateMmr(data.id),
    onSuccess: (r) => {
      setError("");
      setNotice(
        `Merged records ready: ${r.pageCount} pages.${r.skipped.length ? ` Not merged (unsupported or unreadable): ${r.skipped.join(", ")}.` : ""}`,
      );
      queryClient.invalidateQueries({ queryKey: ["case", data.id] });
      queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Could not merge the records."),
  });

  // Clients see the merged records once they exist; staff always see the card.
  if (user?.role === "CLIENT" && !generated) return null;

  const onGenerate = () => {
    const indexed = index?.entries.length ?? 0;
    if (
      generated &&
      indexed > 0 &&
      !window.confirm(
        `This case already has ${indexed} index row${indexed > 1 ? "s" : ""} citing the current page numbers. Regenerating renumbers the pages if the uploads changed, and PDF REFs in the index and drafts will not move with them. Regenerate anyway?`,
      )
    )
      return;
    generate.mutate();
  };

  const onDownload = async () => {
    setDownloading(true);
    try {
      await downloadMmr(data.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Download failed.");
    } finally {
      setDownloading(false);
    }
  };

  const open = (page: number) =>
    split.open({ caseId: data.id, pageCount: data.mmrPageCount, page, label: data.caseNumber });
  const docs = contents?.documents ?? [];

  return (
    <div className="portal-card portal-card-pad">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <FileStack size={18} />
        <h3 className="portal-section-title text-pine">Merged Medical Records</h3>
        {line && <LineStatusPill status={line.status} />}
        {generated && (
          <span className="rounded-full bg-mint px-2.5 py-1 text-xs font-semibold text-pine">
            {data.mmrPageCount} pages · {usDate(data.mmrGeneratedAt)}
          </span>
        )}
        {line && user?.role !== "CLIENT" && (
          <Link
            href={lineHref(line.id)}
            className={`ml-auto ${buttonClass({ variant: "link", size: "sm" })}`}
          >
            Full workspace (review &amp; audit) <ExternalLink size={12} />
          </Link>
        )}
      </div>

      <p className="text-sm text-ink/70">
        Every uploaded record merged into one PDF in the order it was received, with a bookmark for
        each document. Each page is stamped 001, 002 … in the lower-right corner; that number is the
        PDF REF every other deliverable cites.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-y border-pine/10 py-3">
        {canGenerate && (
          <Button onClick={onGenerate} disabled={generate.isPending}>
            <RefreshCw size={14} className={generate.isPending ? "animate-spin" : ""} />{" "}
            {generate.isPending
              ? "Merging…"
              : generated
                ? "Regenerate merged records"
                : "Generate merged records"}
          </Button>
        )}
        {generated && (
          <>
            <MmrButton caseId={data.id} pageCount={data.mmrPageCount} label={data.caseNumber} />
            <Button variant="secondary" onClick={onDownload} disabled={downloading}>
              <Download size={14} /> {downloading ? "Downloading…" : "Download PDF"}
            </Button>
          </>
        )}
        {!generated && !canGenerate && (
          <span className="text-xs text-ink/60">
            Not generated yet — the coordinator merges the records once they&rsquo;re uploaded.
          </span>
        )}
        {notice && (
          <p className="w-full rounded-lg bg-mint/50 px-3 py-2 text-xs text-pine">{notice}</p>
        )}
        {error && <p className="w-full text-xs text-red-600">{error}</p>}
      </div>

      {generated && (contents?.skipped.length ?? 0) > 0 && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-gold/10 px-3 py-2 text-xs text-ink/80">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-gold" />
          Not merged (unsupported or unreadable): {contents!.skipped.join(", ")}. Upload them as
          PDF, PNG or JPG and regenerate.
        </p>
      )}

      {generated && docs.length > 0 && (
        <div className="mt-4">
          <DataTable
            embedded
            columns={[
              {
                key: "n",
                header: "#",
                value: (d) => d.n,
                render: (d) => <span className="text-xs text-ink/50">{d.n}</span>,
                className: "w-10",
              },
              {
                key: "file",
                header: "Document (bookmark)",
                value: (d) => d.fileName,
                render: (d) => <span className="text-ink">{d.fileName}</span>,
              },
              {
                key: "range",
                header: "MMR pages",
                value: (d) => d.start,
                render: (d) => (
                  <span className="font-semibold text-[#800000]">
                    {stamp(d.start, data.mmrPageCount)}
                    {d.end > d.start ? `–${stamp(d.end, data.mmrPageCount)}` : ""}
                  </span>
                ),
              },
              {
                key: "pages",
                header: "Pages",
                value: (d) => d.end - d.start + 1,
                render: (d) => d.end - d.start + 1,
                align: "right",
              },
            ]}
            rows={docs.map((d, i) => ({ ...d, n: i + 1 }))}
            rowKey={(d) => `${d.fileName}-${d.start}`}
            searchPlaceholder="Search documents…"
            renderActions={(d) => (
              <IconButton
                label={`Open page ${d.start} in the viewer`}
                onClick={() => open(d.start)}
                className="text-emerald"
              >
                <FileSearch size={15} />
              </IconButton>
            )}
          />
        </div>
      )}
      {generated && contents && docs.length === 0 && (
        <p className="mt-3 text-xs text-ink/50">
          This merge was made before document contents were recorded — regenerate to list which
          document is on which pages.
        </p>
      )}
    </div>
  );
}
