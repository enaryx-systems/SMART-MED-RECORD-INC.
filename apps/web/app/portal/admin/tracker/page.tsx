"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { downloadExcel } from "@/lib/utils/excel";
import { Download, Flag } from "lucide-react";
import { fetchAllPages, fetchCases } from "@/lib/api/client";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { CASE_STATUSES, STATUS_LABEL, type Case, type CaseStatus } from "@/lib/types/portal";
import { usDate } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { StatusPill } from "@/components/portal/status-pill";
import { Button } from "@/components/portal/button";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { SearchFilterBar } from "@/components/portal/search-filter-bar";
import { DueDate, EntityText, PersonTag } from "@/components/portal/tag";

// Case tracker (Build Spec §7.4.1): replaces the shared Google Sheet with the
// same columns, live from the portal.

const hours = (lo: string | null, hi: string | null) =>
  lo == null && hi == null
    ? ""
    : lo === hi || hi == null
      ? `${Number(lo)}`
      : `${Number(lo ?? 0)}-${Number(hi)}`;

function eddClass(c: Case) {
  if (
    !c.dueAt ||
    ["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING", "CLOSED", "CANCELED"].includes(c.status)
  )
    return "";
  const ms = new Date(c.dueAt).getTime() - Date.now();
  if (ms < 0) return "bg-red-50 font-semibold text-red-700";
  if (ms < 86_400_000) return "bg-gold/15 font-semibold text-gold";
  return "";
}

function row(c: Case) {
  const lines = c.lines ?? [];
  const people = [
    ...new Set(
      lines.flatMap((l) => [l.producer?.name, l.reviewer?.name, l.auditor?.name]).filter(Boolean),
    ),
  ];
  return {
    "Law Firm Name": c.organization?.name ?? "",
    "Received On": c.submittedAt ? usDate(c.submittedAt) : "",
    "Case Name": c.matterName,
    Pages: c.mmrPageCount || "",
    Services: lines.map((l) => SERVICE_BY_CODE[l.service].trackerCode).join(" + "),
    "Production Hrs": hours(c.prodHours, null),
    "Estimation Hrs": hours(c.estHoursLow, c.estHoursHigh),
    EDD: c.dueAt ? usDate(c.dueAt) : "",
    "Delivered Date": c.deliveredAt ? usDate(c.deliveredAt) : "",
    Status: STATUS_LABEL[c.status] + (c.isDuplicate ? " (Duplicate)" : ""),
    Assigned: people.join(", "),
    Reference: c.caseNumber,
  };
}

export default function TrackerPage() {
  const [status, setStatus] = useState<CaseStatus | "">("");
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [dupOnly, setDupOnly] = useState(false);
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["cases", "tracker", status, search, page],
    queryFn: () =>
      fetchCases({
        status: status || undefined,
        search: search || undefined,
        page,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
  });
  const cases = (data?.data ?? [])
    .filter((c) => c.status !== "DRAFT")
    .filter((c) => !overdueOnly || eddClass(c).includes("red"))
    .filter((c) => !dupOnly || c.isDuplicate);

  function exportXlsx() {
    const rows = cases.map(row);
    void downloadExcel(`Case Tracker ${new Date().toISOString().slice(0, 10)}.xlsx`, {
      name: "Case Tracker",
      title: "Case Tracker",
      meta: [`${rows.length} case${rows.length === 1 ? "" : "s"}`],
      columns: [
        { header: "Law Firm Name" },
        { header: "Received On", type: "date" },
        { header: "Case Name" },
        { header: "Pages", type: "number" },
        { header: "Services", width: 34 },
        { header: "Production Hrs", type: "number" },
        { header: "Estimation Hrs", type: "number" },
        { header: "EDD", type: "date" },
        { header: "Delivered Date", type: "date" },
        { header: "Status" },
        { header: "Assigned", width: 28 },
        { header: "Reference" },
      ],
      rows: rows.map((r) => [
        r["Law Firm Name"],
        r["Received On"],
        r["Case Name"],
        r.Pages === "" ? null : Number(r.Pages),
        r.Services,
        r["Production Hrs"],
        r["Estimation Hrs"],
        r.EDD,
        r["Delivered Date"],
        r.Status,
        r.Assigned,
        r.Reference,
      ]),
    });
  }

  const columns: DataTableColumn<Case>[] = [
    {
      key: "firm",
      header: "Law Firm",
      value: (c) => c.organization?.name ?? "",
      filter: true,
      render: (c) => <EntityText name={c.organization?.name ?? ""} colorKey={c.organization?.id} />,
    },
    {
      key: "received",
      header: "Received On",
      value: (c) => c.submittedAt ?? "",
      render: (c) => (c.submittedAt ? usDate(c.submittedAt) : ""),
      className: "whitespace-nowrap",
    },
    {
      key: "matter",
      header: "Case Name",
      value: (c) => c.matterName,
      render: (c) => (
        <Link
          href={`/portal/admin/cases/${c.id}`}
          className="font-semibold text-pine hover:underline"
        >
          {c.matterName}
        </Link>
      ),
    },
    {
      key: "pages",
      header: "Pages",
      value: (c) => c.mmrPageCount || null,
      render: (c) => c.mmrPageCount || "",
      align: "right",
    },
    {
      key: "services",
      header: "Services",
      value: (c) => row(c).Services,
      render: (c) => row(c).Services,
    },
    {
      key: "prod",
      header: "Prod. Hrs",
      value: (c) => (c.prodHours == null ? null : Number(c.prodHours)),
      render: (c) => row(c)["Production Hrs"],
      align: "right",
    },
    {
      key: "est",
      header: "Est. Hrs",
      value: (c) => (c.estHoursLow == null ? null : Number(c.estHoursLow)),
      render: (c) => row(c)["Estimation Hrs"],
      align: "right",
    },
    {
      key: "edd",
      header: "EDD",
      value: (c) => c.dueAt ?? "",
      render: (c) => <DueDate dueAt={c.dueAt} status={c.status} />,
      className: "whitespace-nowrap",
    },
    {
      key: "delivered",
      header: "Delivered",
      value: (c) => c.deliveredAt ?? "",
      render: (c) =>
        c.deliveredAt ? (
          <span className="font-medium tabular-nums text-pine">{usDate(c.deliveredAt)}</span>
        ) : (
          <span className="text-ink/35">—</span>
        ),
      className: "whitespace-nowrap",
    },
    {
      key: "status",
      header: "Status",
      value: (c) => STATUS_LABEL[c.status],
      render: (c) => (
        <span className="inline-flex items-center gap-1">
          <StatusPill status={c.status} />
          {c.isDuplicate && <Flag size={13} className="text-red-600" aria-label="Duplicate" />}
        </span>
      ),
      className: "whitespace-nowrap",
    },
    {
      key: "assigned",
      header: "Assigned",
      value: (c) => row(c).Assigned,
      filter: true,
      render: (c) => {
        const people = new Map<string, string>();
        for (const l of c.lines ?? [])
          for (const p of [l.producer, l.reviewer, l.auditor])
            if (p?.name) people.set(p.name, (p as { id?: string }).id ?? p.name);
        return people.size ? (
          <span className="flex flex-wrap gap-1">
            {[...people].map(([name, id]) => (
              <PersonTag key={name} name={name} id={id} />
            ))}
          </span>
        ) : (
          <span className="text-ink/35">—</span>
        );
      },
    },
    {
      key: "ref",
      header: "Reference",
      value: (c) => c.caseNumber,
      render: (c) => <span className="text-ink/60">{c.caseNumber}</span>,
      className: "whitespace-nowrap",
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Case tracker"
        description="Every case with the tracker's columns — live, no spreadsheet to keep in sync."
        actions={
          <Button variant="secondary" onClick={exportXlsx}>
            <Download size={14} /> Export visible rows (XLSX)
          </Button>
        }
      />
      <DataTable
        columns={columns}
        rows={cases}
        rowKey={(c) => c.id}
        isLoading={isLoading}
        emptyLabel="No cases."
        page={data?.page ?? page}
        pageSize={100}
        total={data?.total ?? 0}
        onPageChange={setPage}
        exportTitle="Case Tracker"
        fetchAllRows={async () =>
          (
            await fetchAllPages((p, size) =>
              fetchCases({
                status: status || undefined,
                search: search || undefined,
                page: p,
                pageSize: size,
                sortBy: "createdAt",
                sortDir: "desc",
              }),
            )
          )
            .filter((c) => c.status !== "DRAFT")
            .filter((c) => !overdueOnly || eddClass(c).includes("red"))
            .filter((c) => !dupOnly || c.isDuplicate)
        }
        toolbar={
          <SearchFilterBar
            search={search}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search case name, number, patient, claim…"
            className="w-full sm:w-80 sm:min-w-0"
            columns={[
              {
                key: "status",
                label: "Status",
                dotColor: "#00453A",
                value: status,
                onChange: (v) => {
                  setStatus(v as CaseStatus | "");
                  setPage(1);
                },
                options: [
                  { value: "", label: "All statuses" },
                  ...CASE_STATUSES.filter((s) => s !== "DRAFT").map((s) => ({
                    value: s,
                    label: STATUS_LABEL[s],
                  })),
                ],
              },
              {
                key: "overdue",
                label: "Due",
                dotColor: "#b91c1c",
                value: overdueOnly ? "1" : "",
                onChange: (v) => setOverdueOnly(v === "1"),
                options: [
                  { value: "", label: "All" },
                  { value: "1", label: "Overdue only" },
                ],
              },
              {
                key: "dup",
                label: "Duplicates",
                dotColor: "#b78a3d",
                value: dupOnly ? "1" : "",
                onChange: (v) => setDupOnly(v === "1"),
                options: [
                  { value: "", label: "All" },
                  { value: "1", label: "Duplicates only" },
                ],
              },
            ]}
          />
        }
      />
    </div>
  );
}
