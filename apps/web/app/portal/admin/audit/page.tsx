"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { fetchAuditLog } from "@/lib/api/workflow";
import { ROLE_LABEL } from "@/lib/types/portal";
import { PageHeader } from "@/components/portal/page-header";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";

// Audit log (Build Spec §14): who viewed, edited, downloaded, approved or
// released what, and when. Payload-free by design.

const FILTERS = [
  "",
  "case.",
  "estimate.",
  "line.",
  "deliverable.",
  "mmr.",
  "missing.",
  "lead.",
  "settings.",
];

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["audit", page, action],
    queryFn: () => fetchAuditLog(page, action || undefined),
  });

  type Entry = NonNullable<typeof data>["data"][number];
  const columns: DataTableColumn<Entry>[] = [
    {
      key: "time",
      header: "Time",
      value: (a) => a.createdAt,
      render: (a) => new Date(a.createdAt).toLocaleString(),
      className: "whitespace-nowrap",
    },
    {
      key: "actor",
      header: "Actor",
      value: (a) => a.actor?.name ?? "system",
      render: (a) => a.actor?.name ?? "system",
    },
    {
      key: "role",
      header: "Role",
      value: (a) => (a.actor ? ROLE_LABEL[a.actor.role] : ""),
      filter: true,
      render: (a) => (a.actor ? ROLE_LABEL[a.actor.role] : ""),
    },
    {
      key: "action",
      header: "Action",
      value: (a) => a.action,
      render: (a) => <span className="font-mono text-xs">{a.action}</span>,
    },
    {
      key: "target",
      header: "Target",
      value: (a) => a.target ?? "",
      render: (a) => a.target ?? "",
    },
    {
      key: "case",
      header: "Case",
      sortable: false,
      render: (a) =>
        a.caseId && (
          <Link href={`/portal/admin/cases/${a.caseId}`} className="text-emerald hover:underline">
            open
          </Link>
        ),
    },
    {
      key: "ip",
      header: "IP",
      value: (a) => a.ip ?? "",
      render: (a) => <span className="text-ink/50">{a.ip ?? ""}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Audit log" description="Every security-relevant action on patient data." />
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(a) => a.id}
        isLoading={isLoading}
        emptyLabel="No audit entries."
        page={data?.page ?? page}
        pageSize={data?.pageSize ?? 50}
        total={data?.total ?? 0}
        onPageChange={setPage}
        searchPlaceholder="Search this page…"
        filters={[
          {
            key: "action",
            label: "Area",
            dotColor: "#00453A",
            value: action,
            onChange: (v) => {
              setAction(v);
              setPage(1);
            },
            options: FILTERS.map((f) => ({
              value: f,
              label: f ? f.replace(".", "") : "All areas",
            })),
          },
        ]}
      />
    </div>
  );
}
