"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Columns2, Download, Eye, EyeOff, File as FileIcon, Loader2, Lock } from "lucide-react";
import { downloadUrl, fetchDocuments, uploadDocument } from "@/lib/api/client";
import { getAuthToken } from "@/lib/auth/token";
import { useMmrSplit } from "@/components/portal/mmr-split";
import type { CaseDocument } from "@/lib/types/portal";
import { Dropzone } from "@/components/portal/dropzone";
import { Chip } from "@/components/portal/button";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function DocPreview({
  mimeType,
  fileName,
  url,
}: {
  mimeType: string;
  fileName: string;
  url: string;
}) {
  if (mimeType === "application/pdf") {
    return (
      <iframe
        src={url}
        title={fileName}
        className="h-[70vh] w-full rounded-xl border-2 border-pine/20 bg-white"
      />
    );
  }
  if (mimeType.startsWith("image/")) {
    return (
      <img
        src={url}
        alt={fileName}
        className="max-h-[70vh] w-full rounded-xl border-2 border-pine/20 bg-ink/5 object-contain"
      />
    );
  }
  return (
    <p className="rounded-xl border-2 border-pine/20 bg-mint/20 px-4 py-6 text-center text-sm text-ink/50">
      Preview isn&rsquo;t available for this file type — use download instead.
    </p>
  );
}

function DocRow({ caseId, doc }: { caseId: string; doc: CaseDocument }) {
  const [viewUrl, setViewUrl] = useState<string | null>(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [sideLoading, setSideLoading] = useState(false);
  const split = useMmrSplit();
  const showingBeside = split.doc?.key === doc.id;

  async function openBeside() {
    if (showingBeside) {
      split.close();
      return;
    }
    setSideLoading(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch(downloadUrl(caseId, doc.id), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const blob = await res.blob();
      split.openDoc({
        url: URL.createObjectURL(blob),
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        key: doc.id,
      });
    } finally {
      setSideLoading(false);
    }
  }

  useEffect(() => {
    return () => {
      if (viewUrl) URL.revokeObjectURL(viewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleView() {
    if (viewUrl) {
      URL.revokeObjectURL(viewUrl);
      setViewUrl(null);
      return;
    }
    setViewLoading(true);
    const token = await getAuthToken();
    if (!token) {
      setViewLoading(false);
      return;
    }
    const res = await fetch(downloadUrl(caseId, doc.id), {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    setViewUrl(URL.createObjectURL(blob));
    setViewLoading(false);
  }

  return (
    <li className="rounded-xl border-2 border-pine/20 bg-cream px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <FileIcon className="shrink-0" size={16} />
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-ink">{doc.fileName}</div>
            <div className="text-xs text-ink/50">{formatBytes(doc.size)}</div>
          </div>
        </div>
        {doc.locked ? (
          <span
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-gold/15 px-3 py-1.5 text-xs font-bold text-gold"
            title="This deliverable unlocks once the case's invoice is paid."
          >
            <Lock size={13} />
            Available after payment
          </span>
        ) : (
          <div className="flex shrink-0 items-center gap-1">
            <Chip
              active={!!viewUrl}
              onClick={toggleView}
              disabled={viewLoading}
              aria-label={`${viewUrl ? "Hide" : "View"} ${doc.fileName}`}
            >
              {viewLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : viewUrl ? (
                <EyeOff size={14} />
              ) : (
                <Eye size={14} />
              )}
              {viewUrl ? "Hide" : "View"}
            </Chip>
            <Chip
              active={showingBeside}
              onClick={openBeside}
              disabled={sideLoading}
              title="Open beside the page (split screen)"
              aria-label={`${showingBeside ? "Close" : "Open"} ${doc.fileName} beside the page`}
            >
              {sideLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Columns2 size={14} />
              )}
              {showingBeside ? "Close side view" : "Side by side"}
            </Chip>
            <a
              href={downloadUrl(caseId, doc.id)}
              onClick={async (e) => {
                e.preventDefault();
                const token = await getAuthToken();
                if (!token) return;
                const res = await fetch(downloadUrl(caseId, doc.id), {
                  headers: { Authorization: `Bearer ${token}` },
                });
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = doc.fileName;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="shrink-0 rounded-full p-2 text-ink/50 transition-colors duration-fast hover:bg-mint hover:text-emerald"
              aria-label={`Download ${doc.fileName}`}
            >
              <Download size={16} />
            </a>
          </div>
        )}
      </div>
      {viewUrl && (
        <div className="mt-3">
          <DocPreview mimeType={doc.mimeType} fileName={doc.fileName} url={viewUrl} />
        </div>
      )}
    </li>
  );
}

export function DocumentList({
  caseId,
  canUpload,
  uploadLabel = "Upload additional records",
}: {
  caseId: string;
  canUpload: boolean;
  uploadLabel?: string;
}) {
  const queryClient = useQueryClient();
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ["documents", caseId],
    queryFn: () => fetchDocuments(caseId),
  });

  const mutation = useMutation({
    mutationFn: (file: File) => uploadDocument(caseId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents", caseId] });
      queryClient.invalidateQueries({ queryKey: ["case-events", caseId] });
    },
  });

  async function handleAdd(files: File[]) {
    setPendingFiles((p) => [...p, ...files]);
    for (const file of files) {
      await mutation.mutateAsync(file);
      setPendingFiles((p) => p.filter((f) => f !== file));
    }
  }

  const clientUploads = data?.filter((d) => d.kind === "CLIENT_UPLOAD") ?? [];
  const deliverables = data?.filter((d) => d.kind === "DELIVERABLE") ?? [];

  return (
    <div className="portal-card portal-card-pad">
      <h3 className="portal-section-title mb-4 text-pine">Documents</h3>

      {isLoading && <p className="text-sm text-ink/50">Loading documents…</p>}

      {!isLoading && deliverables.length > 0 && (
        <div className="mb-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gold">
            Delivered by Smart Med Records
          </div>
          <ul className="space-y-2">
            {deliverables.map((doc) => (
              <DocRow key={doc.id} caseId={caseId} doc={doc} />
            ))}
          </ul>
        </div>
      )}

      {!isLoading && (
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/50">
            Submitted records
          </div>
          {clientUploads.length === 0 ? (
            <p className="text-sm text-ink/50">No records uploaded yet.</p>
          ) : (
            <ul className="space-y-2">
              {clientUploads.map((doc) => (
                <DocRow key={doc.id} caseId={caseId} doc={doc} />
              ))}
            </ul>
          )}
        </div>
      )}

      {canUpload && (
        <div className="mt-5 border-t border-mint pt-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/50">
            {uploadLabel}
          </div>
          <Dropzone files={pendingFiles} onAdd={handleAdd} onRemove={() => {}} />
        </div>
      )}
    </div>
  );
}
