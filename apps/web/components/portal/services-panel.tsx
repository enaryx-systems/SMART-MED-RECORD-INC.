"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ShieldAlert } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { assignLine, fetchStaffOptions } from "@/lib/api/workflow";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { lineHref } from "@/lib/auth/role-routes";
import type { Case, OrderLine, Role } from "@/lib/types/portal";
import type { ExportFormat, StaffOption } from "@/lib/types/deliverable";
import { formatCents } from "@/lib/types/deliverable";
import { LineStatusPill } from "@/components/portal/line-status-pill";
import { DownloadButtons } from "@/components/portal/download-buttons";

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";

const FORMATS: Record<string, ExportFormat[]> = {
  MMR: ["PDF"],
  IDX: ["XLSX", "PDF"],
  EXH: ["PDF"],
  MC: ["DOCX", "PDF", "PDF_LINKED", "XLSX"],
  MC_CS: ["DOCX", "PDF"],
  NS: ["DOCX", "PDF", "PDF_LINKED"],
  AT: ["DOCX", "PDF"],
  LOI: ["XLSX", "DOCX", "PDF"],
  TC: ["XLSX", "DOCX", "PDF"],
  PRE: ["XLSX", "DOCX", "PDF"],
  PAIN: ["XLSX", "DOCX", "PDF"],
  RAD: ["XLSX", "DOCX", "PDF"],
  PL: ["DOCX", "XLSX", "PDF"],
  BS: ["XLSX", "DOCX", "PDF"],
  DL: ["DOCX", "PDF"],
  IME: ["DOCX", "PDF"],
  MO: ["DOCX", "PDF"],
  DS: ["DOCX", "PDF", "XLSX"],
};
export const formatsFor = (service: string) => FORMATS[service] ?? ["PDF"];

function StaffSelect({
  value,
  options,
  onChange,
  disabled,
}: {
  value: string | null;
  options: StaffOption[];
  onChange: (id: string | null) => void;
  disabled?: boolean;
}) {
  return (
    <select
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
      className="w-full min-w-[9rem] rounded-lg border border-pine/25 bg-white px-2 py-1.5 text-xs text-ink outline-none focus:border-emerald"
    >
      <option value="">Unassigned</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name} · {o.load.lines} open{o.load.hours ? ` / ${Math.round(o.load.hours)}h` : ""}
        </option>
      ))}
    </select>
  );
}

function AssignRow({ line, staff }: { line: OrderLine; staff: StaffOption[] }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: async (patch: {
      producerId?: string | null;
      reviewerId?: string | null;
      auditorId?: string | null;
    }) => {
      try {
        return await assignLine(line.id, patch);
      } catch (err) {
        // Separation of duties: ask for a reason and retry once.
        if (err instanceof ApiError && err.message.includes("three different people")) {
          const reason = window.prompt(
            "Producer, reviewer and auditor should be three different people. Enter a reason to override:",
          );
          if (reason && reason.trim().length >= 5)
            return assignLine(line.id, { ...patch, separationOverrideReason: reason.trim() });
        }
        throw err;
      }
    },
    onSuccess: () => {
      setError("");
      queryClient.invalidateQueries({ queryKey: ["case", line.caseId] });
      queryClient.invalidateQueries({ queryKey: ["case-events", line.caseId] });
      queryClient.invalidateQueries({ queryKey: ["staff-options"] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not assign."),
  });
  const pick = (role: Role) => staff.filter((s) => s.role === role || s.role === "ADMIN");
  const locked = line.status === "RELEASED";
  return (
    <>
      <td className="px-3 py-3">
        <StaffSelect
          value={line.producerId}
          options={pick("PRODUCER")}
          disabled={locked || mutation.isPending}
          onChange={(v) => mutation.mutate({ producerId: v })}
        />
      </td>
      <td className="px-3 py-3">
        <StaffSelect
          value={line.reviewerId}
          options={pick("REVIEWER")}
          disabled={locked || mutation.isPending}
          onChange={(v) => mutation.mutate({ reviewerId: v })}
        />
      </td>
      <td className="px-3 py-3">
        <StaffSelect
          value={line.auditorId}
          options={pick("AUDITOR")}
          disabled={locked || mutation.isPending}
          onChange={(v) => mutation.mutate({ auditorId: v })}
        />
        {error && <p className="mt-1 max-w-[12rem] text-[11px] text-red-600">{error}</p>}
        {line.sodOverrideReason && (
          <p
            className="mt-1 flex items-center gap-1 text-[11px] text-gold"
            title={line.sodOverrideReason}
          >
            <ShieldAlert size={11} /> Separation override
          </p>
        )}
      </td>
    </>
  );
}

/**
 * Every ordered service on a case, its production status, and what you can
 * do with it from here — the hub that links into each service's workspace.
 */
export function ServicesPanel({
  data,
  mode,
}: {
  data: Case;
  /** client: released downloads; staff: open workspace; admin: + assignment. */
  mode: "client" | "staff" | "admin";
}) {
  const lines = data.lines ?? [];
  const { data: staff = [] } = useQuery({
    queryKey: ["staff-options"],
    queryFn: fetchStaffOptions,
    enabled: mode === "admin",
  });

  if (data.status === "DRAFT") return null;

  return (
    <div className={card}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-pine">Services ordered</h3>
          <p className="text-xs text-ink/60">
            {mode === "client"
              ? "Each service is reviewed and released on its own. Open one to read it, comment, request a revision or download."
              : "Every service is produced, reviewed by an MD and audited inside the portal before release."}
          </p>
        </div>
        {mode === "admin" && (
          <p className="text-[11px] text-ink/50">
            Producer → Reviewer → Final auditor must be different people.
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-mint text-left text-[11px] font-bold uppercase tracking-wide text-ink/50">
              <th className="px-3 py-2">Service</th>
              <th className="px-3 py-2">Status</th>
              {mode === "admin" ? (
                <>
                  <th className="px-3 py-2">Producer</th>
                  <th className="px-3 py-2">Reviewer</th>
                  <th className="px-3 py-2">Final auditor</th>
                  <th className="px-3 py-2">Est.</th>
                </>
              ) : mode === "staff" ? (
                <th className="px-3 py-2">Team</th>
              ) : (
                <th className="px-3 py-2">Version</th>
              )}
              <th className="px-3 py-2 text-right">Open</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const def = SERVICE_BY_CODE[line.service];
              const released = line.status === "RELEASED" || line.currentVersion > 0;
              return (
                <tr key={line.id} className="border-b border-mint/60 align-top last:border-0">
                  <td className="px-3 py-3">
                    <div className="font-semibold text-ink">{def.name}</div>
                    <div className="text-[11px] text-ink/50">{def.trackerCode}</div>
                  </td>
                  <td className="px-3 py-3">
                    <LineStatusPill status={line.status} />
                  </td>
                  {mode === "admin" ? (
                    <>
                      <AssignRow line={line} staff={staff} />
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-ink/70">
                        {line.estHoursHigh
                          ? `${Number(line.estHoursLow)}-${Number(line.estHoursHigh)}h`
                          : "—"}
                        <div>{line.priceCents != null ? formatCents(line.priceCents) : ""}</div>
                      </td>
                    </>
                  ) : mode === "staff" ? (
                    <td className="px-3 py-3 text-xs text-ink/70">
                      <div>P: {line.producer?.name ?? "—"}</div>
                      <div>R: {line.reviewer?.name ?? "—"}</div>
                      <div>A: {line.auditor?.name ?? "—"}</div>
                    </td>
                  ) : (
                    <td className="px-3 py-3 text-xs text-ink/70">
                      {line.currentVersion ? `v${line.currentVersion}` : "—"}
                      {released && (
                        <div className="mt-2">
                          <DownloadButtons
                            lineId={line.id}
                            formats={formatsFor(line.service)}
                            compact
                          />
                        </div>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-3 text-right">
                    {(mode !== "client" || released) && (
                      <Link
                        href={lineHref(line.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-pine px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald"
                      >
                        {mode === "client" ? "View" : "Workspace"} <ArrowRight size={12} />
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
