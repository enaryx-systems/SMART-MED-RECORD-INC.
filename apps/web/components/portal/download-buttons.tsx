"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { downloadExport } from "@/lib/api/workflow";
import { FORMAT_LABEL, type ExportFormat } from "@/lib/types/deliverable";
import { Button } from "@/components/portal/button";

/** One button per available format; files are generated from portal data. */
export function DownloadButtons({
  lineId,
  formats,
  version,
  compact = false,
}: {
  lineId: string;
  formats: ExportFormat[];
  version?: number;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState("");

  async function go(format: ExportFormat) {
    setBusy(format);
    setError("");
    try {
      await downloadExport(lineId, format, version);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Download failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    // Full size: the buttons join the parent's button row (same height, same
    // gap) and an error wraps onto its own line instead of stretching the row.
    <div className={compact ? "" : "contents"}>
      <div className={compact ? "flex flex-wrap gap-1.5" : "contents"}>
        {formats.map((f) => (
          <Button
            key={f}
            variant="secondary"
            size={compact ? "sm" : "md"}
            disabled={!!busy}
            onClick={() => go(f)}
            title={`Download ${FORMAT_LABEL[f]}`}
            className={compact ? "!h-7 !px-2" : ""}
          >
            {busy === f ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
            {compact ? f.replace("_LINKED", "+links") : FORMAT_LABEL[f]}
          </Button>
        ))}
      </div>
      {error && (
        <p
          className={
            compact ? "mt-1 text-xs text-red-600" : "w-full text-right text-xs text-red-600"
          }
        >
          {error}
        </p>
      )}
    </div>
  );
}
