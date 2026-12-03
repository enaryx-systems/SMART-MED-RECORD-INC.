"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchReports } from "@/lib/api/workflow";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { formatCents } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { StatCard } from "@/components/portal/stat-card";
import { BarChart } from "@/components/portal/bar-chart";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { Card } from "@/components/portal/card";

type FirmRow = NonNullable<Awaited<ReturnType<typeof fetchReports>>>["byFirm"][number];

const firmColumns: DataTableColumn<FirmRow>[] = [
  { key: "firm", header: "Firm", value: (f) => f.firm, render: (f) => f.firm },
  { key: "cases", header: "Cases", value: (f) => f.cases, render: (f) => f.cases, align: "right" },
  {
    key: "revenue",
    header: "Estimated revenue",
    value: (f) => f.revenueCents,
    render: (f) => formatCents(f.revenueCents),
    align: "right",
  },
];

export default function ReportsPage() {
  const { data } = useQuery({ queryKey: ["reports"], queryFn: fetchReports });
  const passes = data?.reviewDecisions.PASS ?? 0;
  const returns = data?.reviewDecisions.RETURN ?? 0;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Turnaround, on-time delivery, volume and revenue across all delivered cases."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Delivered cases" value={data?.deliveredCases ?? 0} color="#00453A" />
        <StatCard
          label="Avg turnaround (days)"
          value={data?.avgTurnaroundDays ?? 0}
          color="#00856F"
        />
        <StatCard label="On-time %" value={data?.onTimePct ?? 0} color="#4FB39E" />
        <StatCard
          label="Review first-pass %"
          value={passes + returns ? Math.round((passes / (passes + returns)) * 100) : 0}
          color="#8A6425"
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Delivered by service">
          <BarChart
            bars={(data?.byService ?? []).map((s) => ({
              label: SERVICE_BY_CODE[s.service].trackerCode,
              value: s.count,
              color: "#00856F",
            }))}
          />
        </Card>
        <DataTable
          title="By firm"
          columns={firmColumns}
          rows={data?.byFirm ?? []}
          rowKey={(f) => f.firm}
          defaultSort={{ key: "revenue", dir: "desc" }}
          emptyLabel="No delivered cases yet."
        />
      </div>
    </div>
  );
}
