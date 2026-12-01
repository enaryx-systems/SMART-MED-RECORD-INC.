"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchReports } from "@/lib/api/workflow";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { formatCents } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { StatCard } from "@/components/portal/stat-card";
import { BarChart } from "@/components/portal/bar-chart";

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
        <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6">
          <h3 className="mb-4 text-lg font-semibold text-pine">Delivered by service</h3>
          <BarChart
            bars={(data?.byService ?? []).map((s) => ({
              label: SERVICE_BY_CODE[s.service].trackerCode,
              value: s.count,
              color: "#00856F",
            }))}
          />
        </div>
        <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6">
          <h3 className="mb-4 text-lg font-semibold text-pine">By firm</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-mint text-left text-[11px] font-bold uppercase tracking-wide text-ink/50">
                <th className="py-2">Firm</th>
                <th className="py-2">Cases</th>
                <th className="py-2 text-right">Estimated revenue</th>
              </tr>
            </thead>
            <tbody>
              {(data?.byFirm ?? []).map((f) => (
                <tr key={f.firm} className="border-b border-mint/60">
                  <td className="py-2">{f.firm}</td>
                  <td className="py-2">{f.cases}</td>
                  <td className="py-2 text-right">{formatCents(f.revenueCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
