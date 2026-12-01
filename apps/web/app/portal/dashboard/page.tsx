"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { fetchCaseStats } from "@/lib/api/client";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import {
  CASE_STATUSES,
  OPEN_CASE_STATUSES,
  STATUS_COLOR,
  STATUS_LABEL,
  type CaseStatus,
} from "@/lib/types/portal";
import { DonutChart } from "@/components/portal/donut-chart";
import { BarChart } from "@/components/portal/bar-chart";
import { StatCard } from "@/components/portal/stat-card";
import { StatusFilterDropdown } from "@/components/portal/status-filter-dropdown";
import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/portal/button";

export default function PortalDashboardPage() {
  const { user } = useCurrentUser();
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<CaseStatus | "">("");
  const { data, isError } = useQuery({
    queryKey: ["case-stats"],
    queryFn: () => fetchCaseStats(),
  });

  const slices = CASE_STATUSES.map((status) => ({
    label: STATUS_LABEL[status],
    value: data?.counts[status] ?? 0,
    color: STATUS_COLOR[status],
  }));

  const c = data?.counts;
  const active = OPEN_CASE_STATUSES.reduce((sum, s) => sum + (c?.[s] ?? 0), 0);
  const awaitingYou = c?.AWAITING_APPROVAL ?? 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description={`Welcome${user ? `, ${user.name.split(" ")[0]}` : ""}. Here's where your cases stand today.`}
        actions={
          <>
            <StatusFilterDropdown
              value={statusFilter}
              onChange={(status) => {
                setStatusFilter(status);
                router.push(status ? `/portal/cases?status=${status}` : "/portal/cases");
              }}
            />
            <Link href="/portal/records/new">
              <Button size="md">Add New Records</Button>
            </Link>
          </>
        }
      />

      {isError && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Could not load case statistics. Confirm the API is running.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total cases" value={data?.total ?? 0} color="#00453A" />
        <StatCard label="Active" value={active} color="#00856F" />
        <Link href="/portal/cases?status=AWAITING_APPROVAL">
          <StatCard label="Awaiting your approval" value={awaitingYou} color="#C79A3F" />
        </Link>
        <StatCard
          label="Delivered"
          value={
            (c?.DELIVERED ?? 0) + (c?.FOLLOW_UP ?? 0) + (c?.PAYMENT_PENDING ?? 0) + (c?.CLOSED ?? 0)
          }
          color="#8A6425"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]">
          <h3 className="mb-6 text-lg font-bold text-pine">Status distribution</h3>
          <DonutChart slices={slices} />
        </div>
        <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]">
          <h3 className="mb-6 text-lg font-bold text-pine">Cases by status</h3>
          <BarChart bars={slices} />
        </div>
      </div>
    </div>
  );
}
