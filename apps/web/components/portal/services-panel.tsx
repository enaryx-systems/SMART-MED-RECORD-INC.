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
import { Dropdown } from "@/components/ui/dropdown";
import { buttonClass } from "@/components/portal/button";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { PersonTag } from "@/components/portal/tag";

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
    <Dropdown
      value={value ?? ""}
      disabled={disabled}
      onChange={(v) => onChange(v || null)}
      size="sm"
      className="w-full min-w-[9rem]"
      placeholder="Unassigned"
      options={[
        { value: "", label: "Unassigned" },
        ...options.map((o) => ({
          value: o.id,
          label: `${o.name} · ${o.load.lines} open${o.load.hours ? ` / ${Math.round(o.load.hours)}h` : ""}`,
        })),
      ]}
    />
  );
}

type AssignField = "producerId" | "reviewerId" | "auditorId";
const FIELD_ROLE: Record<AssignField, Role> = {
  producerId: "PRODUCER",
  reviewerId: "REVIEWER",
  auditorId: "AUDITOR",
};

/** One assignment dropdown (producer / reviewer / auditor) for an order line. */
function AssignCell({
  line,
  staff,
  field,
}: {
  line: OrderLine;
  staff: StaffOption[];
  field: AssignField;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: async (patch: Partial<Record<AssignField, string | null>>) => {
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
  const role = FIELD_ROLE[field];
  return (
    <>
      <StaffSelect
        value={line[field]}
        options={staff.filter((s) => s.role === role || s.role === "ADMIN")}
        disabled={line.status === "RELEASED" || mutation.isPending}
        onChange={(v) => mutation.mutate({ [field]: v })}
      />
      {error && <p className="mt-1 max-w-[12rem] text-xs text-red-600">{error}</p>}
      {field === "auditorId" && line.sodOverrideReason && (
        <p
          className="mt-1 flex items-center gap-1 text-xs text-gold"
          title={line.sodOverrideReason}
        >
          <ShieldAlert size={11} /> Separation override
        </p>
      )}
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

  // The client only sees work the coordinator has sent to them.
  const isReleased = (line: OrderLine) =>
    (line.status === "RELEASED" || line.currentVersion > 0) &&
    (mode !== "client" || !!data.sentToClientAt);
  const shownStatus = (line: OrderLine) =>
    mode === "client" && line.status === "RELEASED" && !data.sentToClientAt
      ? "FINAL_AUDIT"
      : line.status;

  const columns: DataTableColumn<OrderLine>[] = [
    {
      key: "service",
      header: "Service",
      value: (l) => SERVICE_BY_CODE[l.service].name,
      render: (l) => (
        <>
          <div className="font-semibold text-ink">{SERVICE_BY_CODE[l.service].name}</div>
          <div className="text-xs text-ink/50">{SERVICE_BY_CODE[l.service].trackerCode}</div>
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      value: (l) => shownStatus(l),
      filter: true,
      render: (l) => <LineStatusPill status={shownStatus(l)} />,
    },
    ...(mode === "admin"
      ? ([
          {
            key: "producer",
            header: "Producer",
            value: (l) => l.producer?.name ?? "",
            render: (l) => <AssignCell line={l} staff={staff} field="producerId" />,
          },
          {
            key: "reviewer",
            header: "Reviewer",
            value: (l) => l.reviewer?.name ?? "",
            render: (l) => <AssignCell line={l} staff={staff} field="reviewerId" />,
          },
          {
            key: "auditor",
            header: "Final auditor",
            value: (l) => l.auditor?.name ?? "",
            render: (l) => <AssignCell line={l} staff={staff} field="auditorId" />,
          },
          {
            key: "est",
            header: "Est.",
            value: (l) => (l.estHoursHigh == null ? null : Number(l.estHoursHigh)),
            className: "whitespace-nowrap",
            render: (l) => (
              <span className="text-xs text-ink/70">
                {l.estHoursHigh ? `${Number(l.estHoursLow)}-${Number(l.estHoursHigh)}h` : "—"}
                <div>{l.priceCents != null ? formatCents(l.priceCents) : ""}</div>
              </span>
            ),
          },
        ] satisfies DataTableColumn<OrderLine>[])
      : mode === "staff"
        ? ([
            {
              key: "team",
              header: "Team",
              value: (l) => l.producer?.name ?? "",
              render: (l) => (
                <span className="flex flex-col items-start gap-1">
                  {(
                    [
                      ["P", l.producer],
                      ["R", l.reviewer],
                      ["A", l.auditor],
                    ] as const
                  ).map(([role, p]) =>
                    p?.name ? (
                      <PersonTag
                        key={role}
                        role={role}
                        name={p.name}
                        id={(p as { id?: string }).id}
                      />
                    ) : (
                      <span key={role} className="text-xs text-ink/35">
                        {role}: —
                      </span>
                    ),
                  )}
                </span>
              ),
            },
          ] satisfies DataTableColumn<OrderLine>[])
        : ([
            {
              key: "version",
              header: "Version",
              value: (l) => l.currentVersion || null,
              render: (l) => (
                <span className="text-sm text-ink/70">
                  {l.currentVersion ? `v${l.currentVersion}` : "—"}
                </span>
              ),
            },
          ] satisfies DataTableColumn<OrderLine>[])),
  ];

  return (
    <DataTable
      title="Services ordered"
      description={
        mode === "client"
          ? "Each service is reviewed and released on its own. Click View to read it, comment, request a revision or download."
          : mode === "admin"
            ? "Producer → Reviewer → Final auditor must be different people."
            : "Every service is produced, reviewed by an MD and audited inside the portal before release."
      }
      columns={columns}
      rows={lines}
      rowKey={(l) => l.id}
      emptyLabel="No services ordered."
      renderActions={(l) =>
        (mode !== "client" || isReleased(l)) && (
          <Link href={lineHref(l.id)} className={buttonClass({ size: "sm" })}>
            {mode === "client" ? "View" : "Workspace"} <ArrowRight size={12} />
          </Link>
        )
      }
    />
  );
}
