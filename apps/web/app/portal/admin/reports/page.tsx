"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchReports } from "@/lib/api/workflow";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { formatCents, type ReportRange, type Reports } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { StatCard } from "@/components/portal/stat-card";
import { BarChart } from "@/components/portal/bar-chart";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { Card } from "@/components/portal/card";

type FirmRow = Reports["byFirm"][number];

const RANGES: { value: ReportRange; label: string; description: string }[] = [
  { value: "30d", label: "30 days", description: "the last 30 days" },
  { value: "90d", label: "90 days", description: "the last 90 days" },
  { value: "12m", label: "12 months", description: "the last 12 months" },
  { value: "all", label: "All time", description: "all time" },
];

const BAR = "#2F7A69";
const dash = (v: number | null | undefined, suffix = "") => (v == null ? "—" : `${v}${suffix}`);

/** $1,234 → "$1.2k" for axis ticks; full amounts stay in tooltips/tables. */
function compactDollars(cents: number) {
  const d = cents / 100;
  if (d >= 1000) return `$${(d / 1000).toFixed(d >= 10_000 ? 0 : 1)}k`;
  return `$${Math.round(d)}`;
}

function bucketLabel(iso: string, granularity: Reports["granularity"]) {
  const d = new Date(iso);
  return granularity === "week"
    ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    : d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
}

const firmColumns: DataTableColumn<FirmRow>[] = [
  { key: "firm", header: "Firm", value: (f) => f.firm, render: (f) => f.firm },
  { key: "cases", header: "Cases", value: (f) => f.cases, render: (f) => f.cases, align: "right" },
  {
    key: "turnaround",
    header: "Avg turnaround",
    value: (f) => f.avgTurnaroundDays ?? -1,
    render: (f) => dash(f.avgTurnaroundDays, " d"),
    align: "right",
  },
  {
    key: "onTime",
    header: "On-time",
    value: (f) => f.onTimePct ?? -1,
    render: (f) => dash(f.onTimePct, "%"),
    align: "right",
  },
  {
    key: "revenue",
    header: "Revenue",
    value: (f) => f.revenueCents,
    render: (f) => formatCents(f.revenueCents),
    align: "right",
  },
  {
    key: "collected",
    header: "Collected",
    value: (f) => f.collectedCents,
    render: (f) => formatCents(f.collectedCents),
    align: "right",
  },
];

/** One-row toggle group (date range, chart measure). */
function Segmented<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-lg border border-pine/15 bg-white p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-fast sm:px-3 ${
            value === o.value ? "bg-pine text-white" : "text-ink/65 hover:bg-mint/30"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Ranked horizontal bars: full service names fit, unlike rotated column labels. */
function ServiceBars({ rows }: { rows: Reports["byService"] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const name = SERVICE_BY_CODE[r.service]?.name ?? r.service;
        return (
          <li
            key={r.service}
            className="grid grid-cols-[minmax(0,7.5rem)_1fr_2rem] items-center gap-2 sm:grid-cols-[minmax(0,11rem)_1fr_2rem] sm:gap-3"
            title={`${name}: ${r.count}`}
          >
            <span className="truncate text-sm text-ink/75">{name}</span>
            <span className="h-2.5">
              <span
                className="block h-full rounded-r-[4px]"
                style={{ width: `${(r.count / max) * 100}%`, backgroundColor: BAR, minWidth: 4 }}
              />
            </span>
            <span className="text-right text-sm font-medium tabular-nums text-ink">{r.count}</span>
          </li>
        );
      })}
    </ul>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="py-10 text-center text-sm text-ink/45">{children}</p>
);

export default function ReportsPage() {
  const [range, setRange] = useState<ReportRange>("90d");
  const [measure, setMeasure] = useState<"cases" | "revenue">("cases");
  const { data, isFetching } = useQuery({
    queryKey: ["reports", range],
    queryFn: () => fetchReports(range),
    placeholderData: keepPreviousData,
  });
  const period = RANGES.find((r) => r.value === range)!.description;
  const hasDeliveries = (data?.deliveredCases ?? 0) > 0;

  return (
    <div className={`space-y-6 transition-opacity ${isFetching ? "opacity-70" : ""}`}>
      <PageHeader
        title="Reports"
        description={`Turnaround, on-time delivery, volume and revenue for cases delivered in ${period}.`}
        actions={
          <Segmented label="Date range" options={RANGES} value={range} onChange={setRange} />
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Delivered cases"
          value={data?.deliveredCases ?? "—"}
          color="#00453A"
          hint={`in ${period}`}
        />
        <StatCard
          label="Avg turnaround"
          value={dash(data?.avgTurnaroundDays, " days")}
          color="#00856F"
          hint="submitted → delivered"
        />
        <StatCard
          label="On-time"
          value={dash(data?.onTimePct, "%")}
          color="#4FB39E"
          hint={data && data.onTimePct == null ? "no due dates yet" : "delivered by due date"}
        />
        <StatCard
          label="Review first-pass"
          value={dash(data?.firstPassPct, "%")}
          color="#8A6425"
          hint={
            data?.reviewCount
              ? `${data.reviewCount} review${data.reviewCount === 1 ? "" : "s"}`
              : "no reviews in period"
          }
        />
        <StatCard
          label="Revenue"
          value={data ? formatCents(data.revenueCents) : "—"}
          color="#00453A"
          hint="invoiced, or estimate if not yet invoiced"
        />
        <StatCard
          label="Collected"
          value={data ? formatCents(data.collectedCents) : "—"}
          color="#00856F"
          hint={
            data?.revenueCents
              ? `${Math.round((data.collectedCents / data.revenueCents) * 100)}% of revenue`
              : "paid invoices"
          }
        />
        <StatCard
          label="Open cases"
          value={data?.openCases ?? "—"}
          color="#4FB39E"
          hint="in the pipeline now"
        />
        <StatCard
          label="Overdue"
          value={data?.overdueCases ?? "—"}
          color={data?.overdueCases ? "#B42318" : "#8A6425"}
          hint={data?.overdueCases ? "open past their due date" : "nothing past due"}
        />
      </div>

      <Card
        title="Deliveries over time"
        description={`${data?.granularity === "week" ? "Weekly" : "Monthly"} · ${period}`}
        actions={
          <Segmented
            label="Measure"
            options={[
              { value: "cases", label: "Cases" },
              { value: "revenue", label: "Revenue" },
            ]}
            value={measure}
            onChange={setMeasure}
          />
        }
      >
        {hasDeliveries ? (
          <BarChart
            integer={measure === "cases"}
            format={measure === "cases" ? String : compactDollars}
            valueLabels={(data?.trend.length ?? 0) <= 14}
            bars={(data?.trend ?? []).map((t) => ({
              label: bucketLabel(t.start, data!.granularity),
              value: measure === "cases" ? t.delivered : t.revenueCents,
              color: BAR,
            }))}
          />
        ) : (
          <Empty>No cases delivered in {period}.</Empty>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Delivered by service" description="Services in cases delivered in the period">
          {data?.byService.length ? (
            <ServiceBars rows={data.byService} />
          ) : (
            <Empty>No services delivered in {period}.</Empty>
          )}
        </Card>
        <DataTable
          title="By firm"
          columns={firmColumns}
          rows={data?.byFirm ?? []}
          rowKey={(f) => f.firm}
          defaultSort={{ key: "revenue", dir: "desc" }}
          emptyLabel={`No cases delivered in ${period}.`}
        />
      </div>
    </div>
  );
}
