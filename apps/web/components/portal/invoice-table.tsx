"use client";

import { BadgeCheck, Download, Eye, FileSpreadsheet, Pencil, Trash2 } from "lucide-react";
import { RowMenu, type MenuItem } from "@/components/portal/row-menu";
import type { Invoice, SortDir } from "@/lib/types/portal";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { downloadInvoicePdf } from "@/lib/api/client";
import { downloadInvoiceExcel } from "@/lib/utils/invoice-excel";
import { Tag } from "@/components/portal/tag";

function formatAmount(cents: number) {
  return (cents / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function caseSummary(invoice: Invoice) {
  if (invoice.lineItems.length === 1) return invoice.lineItems[0].case.caseNumber;
  return `${invoice.lineItems.length} cases`;
}

export function InvoiceTable({
  invoices,
  showCase = false,
  page,
  pageSize,
  total,
  onPageChange,
  sortBy,
  sortDir,
  onSortChange,
  onView,
  canManage = false,
  onMarkPaid,
  markingId,
  onDelete,
  isLoading = false,
}: {
  invoices: Invoice[];
  showCase?: boolean;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  sortBy?: string;
  sortDir?: SortDir;
  onSortChange?: (column: string) => void;
  onView: (invoice: Invoice, startEditing?: boolean) => void;
  canManage?: boolean;
  onMarkPaid?: (id: string) => void;
  markingId?: string;
  onDelete?: (invoice: Invoice) => void;
  isLoading?: boolean;
}) {
  const columns: DataTableColumn<Invoice>[] = [
    {
      key: "number",
      header: "Invoice #",
      sortable: true,
      render: (i) => <span className="font-semibold text-pine">{i.number}</span>,
    },
    ...(showCase
      ? [
          { key: "case", header: "Case", render: (i: Invoice) => caseSummary(i) },
          {
            key: "org",
            header: "Organization",
            render: (i: Invoice) => i.organization?.name ?? "—",
          },
        ]
      : []),
    {
      key: "amountCents",
      header: "Amount",
      sortable: true,
      render: (i) => formatAmount(i.amountCents),
    },
    {
      key: "dueAt",
      header: "Due",
      sortable: true,
      render: (i) => new Date(i.dueAt).toLocaleDateString(),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (i) => <StatusPillForInvoice status={i.status} />,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={invoices}
      rowKey={(i) => i.id}
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={onPageChange}
      sortBy={sortBy}
      sortDir={sortDir}
      onSortChange={onSortChange}
      isLoading={isLoading}
      emptyLabel="No invoices yet."
      renderActions={(invoice) => {
        const pending = canManage && invoice.status === "PENDING";
        const items: MenuItem[] = [
          { label: "View invoice", icon: Eye, onClick: () => onView(invoice) },
          { label: "Download PDF", icon: Download, onClick: () => downloadInvoicePdf(invoice) },
          {
            label: "Download Excel",
            icon: FileSpreadsheet,
            onClick: () => downloadInvoiceExcel(invoice),
          },
        ];
        if (pending)
          items.push({ label: "Edit invoice", icon: Pencil, onClick: () => onView(invoice, true) });
        if (pending && onMarkPaid)
          items.push({
            label: markingId === invoice.id ? "Marking paid…" : "Mark paid",
            icon: BadgeCheck,
            disabled: markingId === invoice.id,
            onClick: () => onMarkPaid(invoice.id),
          });
        if (pending && onDelete)
          items.push({
            label: "Delete invoice",
            icon: Trash2,
            danger: true,
            onClick: () => onDelete(invoice),
          });
        return <RowMenu label={`invoice ${invoice.number}`} items={items} />;
      }}
    />
  );
}

function StatusPillForInvoice({ status }: { status: "PENDING" | "PAID" }) {
  return status === "PAID" ? <Tag color="#00856F">Paid</Tag> : <Tag color="#B78A3D">Pending</Tag>;
}
