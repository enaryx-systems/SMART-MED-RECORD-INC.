"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { downloadExport } from "@/lib/api/workflow";
import { FORMAT_LABEL, type ExportFormat } from "@/lib/types/deliverable";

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
    <div>
      <div className="flex flex-wrap gap-1.5">
        {formats.map((f) => (
          <button
            key={f}
            type="button"
            disabled={!!busy}
            onClick={() => go(f)}
            title={`Download ${FORMAT_LABEL[f]}`}
            className={`inline-flex items-center gap-1 rounded-lg border border-pine/25 bg-white font-semibold text-pine transition-colors duration-fast hover:bg-mint/60 disabled:opacity-60 ${
              compact ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs"
            }`}
          >
            {busy === f ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
            {compact ? f.replace("_LINKED", "+links") : FORMAT_LABEL[f]}
          </button>
        ))}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
