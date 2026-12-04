"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { LayoutGrid } from "lucide-react";
import { fetchAllPages, fetchCases, fetchCaseStats, fetchInvoices } from "@/lib/api/client";
import {
  CASE_TYPE_LABEL,
  type Case,
  type CaseStatus,
  type CaseType,
  type Invoice,
  type SortDir,
} from "@/lib/types/portal";
import { formatCents, usDate } from "@/lib/types/deliverable";
import { unmappedLegacyServices } from "@/lib/data/service-catalog";
import { PageHeader } from "@/components/portal/page-header";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { SearchFilterBar } from "@/components/portal/search-filter-bar";
import { StatusPill } from "@/components/portal/status-pill";
import { ServiceChips } from "@/components/portal/service-chips";
import { DueDate, Tag } from "@/components/portal/tag";
import {
  CLIENT_CASE_GROUPS,
  caseGroupHref,
  findCaseGroup,
  groupCount,
} from "@/components/portal/case-groups";

const PAGE_SIZE = 15;

const CASE_TYPE_OPTIONS = (Object.keys(CASE_TYPE_LABEL) as CaseType[]).map((t) => ({
  value: t,
  label: CASE_TYPE_LABEL[t],
}));

/** Summary card on "All cases": links to that group's table. */
function GroupCard({
  href,
  label,
  count,
  color,
  icon: Icon,
}: {
  href: string;
  label: string;
  count: number;
  color: string;
  icon: React.ComponentType<{ size?: number }>;
}) {
  return (
    <Link
      href={href}
      className="portal-card group flex items-center gap-3 p-4 transition-[border-color,box-shadow] duration-fast hover:border-pine/30 hover:shadow-float"
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `color-mix(in srgb, ${color} 16%, white)` }}
      >
        <Icon size={17} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-medium text-ink/60">{label}</span>
        <span className="block text-lg font-semibold tabular-nums text-ink sm:text-h6">
          {count}
        </span>
      </span>
    </Link>
  );
}

function CasesTable() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const view = searchParams.get("view");
  const group = findCaseGroup(view);
  // Back-compat: older links used ?status=A,B
  const legacyStatus = searchParams.get("status");
  const statuses: CaseStatus[] | undefined =
    group?.statuses ?? (legacyStatus ? (legacyStatus.split(",") as CaseStatus[]) : undefined);
  const isAll = !group && !legacyStatus;
  const isDelivered = group?.key === "delivered";

  const [caseType, setCaseType] = useState<CaseType | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // A new view starts on page 1.
  useEffect(() => setPage(1), [view, legacyStatus]);

  const query = {
    status: statuses,
    caseType: caseType || undefined,
    search: search || undefined,
    sortBy,
    sortDir,
  };

  const { data, isLoading, isError } = useQuery({
    queryKey: ["cases", statuses?.join(",") ?? "all", caseType, search, page, sortBy, sortDir],
    queryFn: () => fetchCases({ ...query, page, pageSize: PAGE_SIZE }),
  });

  const { data: stats } = useQuery({
    queryKey: ["case-stats"],
    queryFn: () => fetchCaseStats(),
    enabled: isAll,
  });

  // Delivered view: each case's invoice + payment.
  const { data: invoices } = useQuery({
    queryKey: ["invoices", "client-delivered"],
    queryFn: () => fetchInvoices({ page: 1, pageSize: 100 }),
    enabled: isDelivered,
  });
  const invoiceByCase = useMemo(() => {
    const map = new Map<string, { invoice: Invoice; amountCents: number }>();
    for (const inv of invoices?.data ?? [])
      for (const li of inv.lineItems) {
        const prev = map.get(li.caseId);
        // keep the newest invoice for the case; sum that invoice's lines for the case
        if (!prev || prev.invoice.createdAt < inv.createdAt)
          map.set(li.caseId, { invoice: inv, amountCents: li.amountCents });
        else if (prev.invoice.id === inv.id) prev.amountCents += li.amountCents;
      }
    return map;
  }, [invoices]);

  function onSortChange(column: string) {
    if (sortBy === column) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(column);
      setSortDir("desc");
    }
    setPage(1);
  }

  const baseColumns: DataTableColumn<Case>[] = [
    {
      key: "caseNumber",
      header: "Case #",
      sortable: true,
      render: (c) => <span className="font-semibold text-pine">{c.caseNumber}</span>,
    },
    {
      key: "matterName",
      header: "Matter",
      sortable: true,
      render: (c) => (
        <span>
          {c.matterName}
          {c.patientName && <span className="block text-xs text-ink/50">{c.patientName}</span>}
        </span>
      ),
    },
    {
      key: "services",
      header: "Services",
      render: (c) => <ServiceChips services={c.services} legacy={unmappedLegacyServices(c)} />,
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (c) => <StatusPill status={c.status} />,
    },
  ];

  const columns: DataTableColumn<Case>[] = isDelivered
    ? [
        ...baseColumns,
        {
          key: "deliveredAt",
          header: "Delivered on",
          render: (c) => usDate(c.deliveredAt ?? c.sentToClientAt),
        },
        {
          key: "invoice",
          header: "Invoice #",
          render: (c) => invoiceByCase.get(c.id)?.invoice.number ?? "—",
        },
        {
          key: "amount",
          header: "Amount",
          align: "right",
          render: (c) => {
            const row = invoiceByCase.get(c.id);
            return row ? <span className="tabular-nums">{formatCents(row.amountCents)}</span> : "—";
          },
        },
        {
          key: "payment",
          header: "Payment",
          render: (c) => {
            const row = invoiceByCase.get(c.id);
            if (!row) return <span className="text-ink/40">Not invoiced</span>;
            return row.invoice.status === "PAID" ? (
              <Tag color="#00856F">Paid</Tag>
            ) : (
              <Tag color="#B78A3D">Pending</Tag>
            );
          },
        },
        {
          key: "paidAt",
          header: "Paid on / due",
          render: (c) => {
            const inv = invoiceByCase.get(c.id)?.invoice;
            if (!inv) return "—";
            return inv.paidAt ? (
              usDate(inv.paidAt)
            ) : (
              <span className="text-ink/60">Due {usDate(inv.dueAt)}</span>
            );
          },
        },
      ]
    : [
        ...baseColumns.slice(0, 2),
        { key: "caseType", header: "Case Type", render: (c) => CASE_TYPE_LABEL[c.caseType] },
        ...baseColumns.slice(2),
        {
          key: "dueAt",
          header: "Due",
          sortable: true,
          render: (c) => <DueDate dueAt={c.dueAt} status={c.status} />,
        },
        {
          key: "createdAt",
          header: "Created",
          sortable: true,
          render: (c) => usDate(c.createdAt),
        },
      ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={group ? `${group.label} cases` : "Cases"}
        description={
          isAll
            ? "Every case for your firm. Pick a group to see just those cases."
            : isDelivered
              ? "Delivered cases with their invoice and payment status."
              : `Only cases that are ${group?.label.toLowerCase() ?? "in this status"}.`
        }
      />

      {isAll && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          <GroupCard
            href={caseGroupHref()}
            label="All cases"
            count={stats?.total ?? 0}
            color="#00453A"
            icon={LayoutGrid}
          />
          {CLIENT_CASE_GROUPS.map((g) => (
            <GroupCard
              key={g.key}
              href={caseGroupHref(g.key)}
              label={g.label}
              count={groupCount(g, stats)}
              color={g.color}
              icon={g.icon}
            />
          ))}
        </div>
      )}

      {isError && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Could not load cases. Confirm the API is running.
        </p>
      )}

      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(c) => c.id}
        isLoading={isLoading}
        emptyLabel="No cases here yet."
        page={data?.page ?? page}
        pageSize={data?.pageSize ?? PAGE_SIZE}
        total={data?.total ?? 0}
        onPageChange={setPage}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={onSortChange}
        toolbar={
          <SearchFilterBar
            search={search}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search by case number or matter name…"
            className="w-full sm:w-80 sm:min-w-0"
            columns={[
              {
                key: "caseType",
                label: "Case type",
                dotColor: "#00856F",
                value: caseType,
                onChange: (v) => {
                  setCaseType(v as CaseType | "");
                  setPage(1);
                },
                options: [{ value: "", label: "All case types" }, ...CASE_TYPE_OPTIONS],
              },
            ]}
          />
        }
        exportTitle={group ? `${group.label} cases` : "Cases"}
        fetchAllRows={() =>
          fetchAllPages((p, size) => fetchCases({ ...query, page: p, pageSize: size }))
        }
        onRowClick={(c) =>
          router.push(
            c.status === "DRAFT" ? `/portal/records/new?caseId=${c.id}` : `/portal/cases/${c.id}`,
          )
        }
      />
    </div>
  );
}

export default function PortalCasesPage() {
  return (
    <Suspense fallback={<p className="text-ink/50">Loading…</p>}>
      <CasesTable />
    </Suspense>
  );
}
