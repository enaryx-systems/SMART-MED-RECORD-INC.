"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { fetchQueue } from "@/lib/api/workflow";
import { lineHref } from "@/lib/auth/role-routes";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { PageHeader } from "@/components/portal/page-header";
import { StatCard } from "@/components/portal/stat-card";
import { LineStatusPill } from "@/components/portal/line-status-pill";
import { buttonClass } from "@/components/portal/button";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { DueDate } from "@/components/portal/tag";

type QueueLine = NonNullable<Awaited<ReturnType<typeof fetchQueue>>>["active"][number];

const caseColumn: DataTableColumn<QueueLine> = {
  key: "case",
  header: "Case",
  value: (l) => l.case.caseNumber,
  render: (l) => (
    <>
      <div className="font-semibold text-pine">{l.case.caseNumber}</div>
      <div className="text-xs text-ink/60">{l.case.matterName}</div>
      {l.case.organization && <div className="text-xs text-ink/40">{l.case.organization.name}</div>}
    </>
  ),
};
const serviceColumn: DataTableColumn<QueueLine> = {
  key: "service",
  header: "Service",
  value: (l) => SERVICE_BY_CODE[l.service].name,
  filter: true,
  render: (l) => (
    <>
      <div className="font-semibold text-ink">{SERVICE_BY_CODE[l.service].name}</div>
      <div className="text-xs text-ink/50">{SERVICE_BY_CODE[l.service].trackerCode}</div>
    </>
  ),
};
const statusColumn: DataTableColumn<QueueLine> = {
  key: "status",
  header: "Status",
  value: (l) => l.status,
  filter: true,
  render: (l) => <LineStatusPill status={l.status} />,
};

const activeColumns: DataTableColumn<QueueLine>[] = [
  caseColumn,
  serviceColumn,
  statusColumn,
  {
    key: "pages",
    header: "Pages",
    value: (l) => l.case.mmrPageCount || null,
    render: (l) => l.case.mmrPageCount || "—",
    align: "right",
  },
  {
    key: "due",
    header: "Due",
    value: (l) => l.case.dueAt ?? "",
    render: (l) => <DueDate dueAt={l.case.dueAt} status={l.case.status} />,
  },
];
const doneColumns: DataTableColumn<QueueLine>[] = [caseColumn, serviceColumn, statusColumn];

const COPY = {
  producer: {
    title: "My production queue",
    description:
      "Services assigned to you. Acknowledge, build the deliverable in the portal, verify every row against its page, then submit for MD review.",
    empty: "Nothing assigned to you right now.",
  },
  reviewer: {
    title: "MD review queue",
    description:
      "Check each row against its source page, add comments, then pass to final audit or return to the producer.",
    empty: "Nothing waiting for your review.",
  },
  auditor: {
    title: "Final audit queue",
    description: "Run the QA checklist and release to the client — or return with notes.",
    empty: "Nothing waiting for final audit.",
  },
} as const;

export function LineQueue({ as }: { as: "producer" | "reviewer" | "auditor" }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["queue", as],
    queryFn: () => fetchQueue(as),
    refetchInterval: 60_000,
  });
  const copy = COPY[as];
  const active = data?.active ?? [];
  const overdue = active.filter((l) => l.case.dueAt && new Date(l.case.dueAt) < new Date()).length;

  return (
    <div className="space-y-6">
      <PageHeader title={copy.title} description={copy.description} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Waiting on you" value={active.length} color="#00453A" />
        <StatCard label="Overdue" value={overdue} color="#B5651D" />
        <StatCard
          label="Returned"
          value={active.filter((l) => l.status === "RETURNED").length}
          color="#C79A3F"
        />
        <StatCard label="Recently done" value={data?.done.length ?? 0} color="#8A6425" />
      </div>

      {isError && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Could not load your queue.
        </p>
      )}

      <DataTable
        title="Active"
        columns={activeColumns}
        rows={active}
        rowKey={(l) => l.id}
        isLoading={isLoading}
        emptyLabel={copy.empty}
        defaultSort={{ key: "due", dir: "asc" }}
        renderActions={(l) => (
          <Link href={lineHref(l.id)} className={buttonClass({ size: "sm" })}>
            {as === "producer" && l.status === "NOT_STARTED"
              ? "Acknowledge"
              : as === "producer"
                ? "Work on it"
                : as === "reviewer"
                  ? "Review"
                  : "Audit"}
            <ArrowRight size={12} />
          </Link>
        )}
      />

      {(data?.done.length ?? 0) > 0 && (
        <DataTable
          title="Recently moved on"
          columns={doneColumns}
          rows={data!.done}
          rowKey={(l) => l.id}
          pageSize={10}
          renderActions={(l) => (
            <Link href={lineHref(l.id)} className={buttonClass({ variant: "link", size: "sm" })}>
              Open
            </Link>
          )}
        />
      )}
    </div>
  );
}
