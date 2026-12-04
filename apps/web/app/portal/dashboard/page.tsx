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
import { Card } from "@/components/portal/card";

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
  const inProgress = (c?.IN_PROCESSING ?? 0) + (c?.UNDER_REVIEW ?? 0) + (c?.FINAL_AUDIT ?? 0);

  return (
    <div className="space-y-6">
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
        <Link href="/portal/cases?status=IN_PROCESSING,UNDER_REVIEW,FINAL_AUDIT">
          <StatCard label="In progress" value={inProgress} color="#C79A3F" />
        </Link>
        <StatCard
          label="Delivered"
          value={
            (c?.DELIVERED ?? 0) + (c?.FOLLOW_UP ?? 0) + (c?.PAYMENT_PENDING ?? 0) + (c?.CLOSED ?? 0)
          }
          color="#8A6425"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Status distribution">
          <DonutChart slices={slices} />
        </Card>
        <Card title="Cases by status">
          <BarChart bars={slices} integer legendOnPhone />
        </Card>
      </div>
    </div>
  );
}
