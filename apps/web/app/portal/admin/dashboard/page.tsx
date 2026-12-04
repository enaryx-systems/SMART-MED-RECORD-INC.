"use client";

import { useQuery } from "@tanstack/react-query";
import {
  BadgeCheck,
  Building2,
  Clock3,
  FolderOpen,
  PackageCheck,
  ReceiptText,
  UserPlus,
  Wallet,
} from "lucide-react";
import { fetchCaseStats, fetchInvoiceSummary, fetchOrganizationOptions } from "@/lib/api/client";
import { CASE_STATUSES, STATUS_COLOR, STATUS_LABEL } from "@/lib/types/portal";
import { DonutChart } from "@/components/portal/donut-chart";
import { BarChart } from "@/components/portal/bar-chart";
import { StatCard } from "@/components/portal/stat-card";
import { PageHeader } from "@/components/portal/page-header";
import { OrganizationFilter } from "@/components/portal/organization-filter";
import { useAppSelector } from "@/redux/hooks";
import { getColorForKey } from "@/lib/utils/entity-color";
import { Card } from "@/components/portal/card";

function formatAmount(cents: number) {
  return (cents / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

export default function AdminDashboardPage() {
  const organizationId = useAppSelector((state) => state.orgFilter.organizationId);

  const { data: stats, isError } = useQuery({
    queryKey: ["case-stats", organizationId],
    queryFn: () => fetchCaseStats(organizationId ?? undefined),
  });
  const { data: orgOptions } = useQuery({
    queryKey: ["organization-options"],
    queryFn: fetchOrganizationOptions,
  });
  const { data: invoiceSummary } = useQuery({
    queryKey: ["invoices", "summary", organizationId],
    queryFn: () => fetchInvoiceSummary(organizationId ?? undefined),
  });

  const statusSlices = CASE_STATUSES.map((status) => ({
    label: STATUS_LABEL[status],
    value: stats?.counts[status] ?? 0,
    color: STATUS_COLOR[status],
  }));

  const orgSlices = (stats?.byOrganization ?? []).map((row) => ({
    label: row.organizationName,
    value: row.count,
    color: getColorForKey(row.organizationId),
  }));

  const unassigned =
    (stats?.total ?? 0) -
    (stats?.byReviewer.reduce((sum, r) => sum + r.count, 0) ?? 0) -
    (stats?.counts.DRAFT ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin dashboard"
        description="Every organization, every case, one view."
        actions={<OrganizationFilter />}
      />

      {isError && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Could not load case statistics. Confirm the API is running.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total cases" value={stats?.total ?? 0} color="#00453A" icon={FolderOpen} />
        <StatCard
          label="Organizations"
          value={orgOptions?.length ?? 0}
          color="#00856F"
          icon={Building2}
        />
        <StatCard
          label="Needs assignment"
          value={Math.max(0, unassigned)}
          color="#B78A3D"
          icon={UserPlus}
        />
        <StatCard
          label="Delivered"
          value={stats?.counts.DELIVERED ?? 0}
          color="#8A6425"
          icon={PackageCheck}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Outstanding"
          value={formatAmount(invoiceSummary?.outstandingCents ?? 0)}
          color="#B78A3D"
          icon={ReceiptText}
        />
        <StatCard
          label="Collected"
          value={formatAmount(invoiceSummary?.paidCents ?? 0)}
          color="#00856F"
          icon={Wallet}
        />
        <StatCard
          label="Pending invoices"
          value={invoiceSummary?.pendingCount ?? 0}
          color="#B78A3D"
          icon={Clock3}
        />
        <StatCard
          label="Paid invoices"
          value={invoiceSummary?.paidCount ?? 0}
          color="#00856F"
          icon={BadgeCheck}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Cases by status">
          <BarChart bars={statusSlices} integer legendOnPhone />
        </Card>
        <Card title="Cases by organization">
          {orgSlices.length > 0 ? (
            <DonutChart slices={orgSlices} />
          ) : (
            <p className="text-sm text-ink/50">No data yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
