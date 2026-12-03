import { usDate } from "@/lib/types/deliverable";
import { downloadExcel } from "@/lib/utils/excel";
import type { Invoice } from "@/lib/types/portal";

function formatAmount(cents: number) {
  return Number((cents / 100).toFixed(2));
}

/**
 * Builds the same content as the printable invoice (letterhead block, one
 * row per line item, a total) as a real .xlsx workbook via SheetJS, and
 * triggers a browser download — the Excel counterpart to the PDF print path.
 */
export function downloadInvoiceExcel(invoice: Invoice) {
  const meta = [
    `Bill to: ${invoice.organization?.name ?? "—"}`,
    `Status: ${invoice.status === "PAID" ? "Paid" : "Pending"}`,
    `Issued: ${usDate(invoice.createdAt)}   ·   Due: ${usDate(invoice.dueAt)}${
      invoice.paidAt ? `   ·   Paid: ${usDate(invoice.paidAt)}` : ""
    }`,
  ];
  void downloadExcel(`${invoice.number}.xlsx`, {
    name: "Invoice",
    title: `Invoice ${invoice.number}`,
    meta,
    columns: [
      { header: "Case" },
      { header: "Description", width: 60 },
      { header: "Amount (USD)", type: "money" },
    ],
    rows: invoice.lineItems.map((li) => [
      li.case.caseNumber,
      li.description,
      formatAmount(li.amountCents),
    ]),
    totals: ["", "Total", formatAmount(invoice.amountCents)],
  });
}
