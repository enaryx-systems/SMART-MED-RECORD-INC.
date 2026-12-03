import { downloadExcel, type CellValue, type ExcelColumn } from "@/lib/utils/excel";

/**
 * Export what a table shows, in the format the user picked from the shared
 * Download menu: CSV, styled Excel (lib/utils/excel), or a print-ready page
 * the browser saves as PDF.
 */
export interface TableExport {
  title: string;
  fileName: string;
  columns: ExcelColumn[];
  rows: CellValue[][];
  meta?: string[];
}

const text = (v: CellValue) =>
  v === null || v === undefined ? "" : v instanceof Date ? v.toLocaleDateString() : String(v);

function csvCell(v: CellValue) {
  const s = text(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const escapeHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function printPdf({ title, columns, rows, meta = [] }: TableExport) {
  const win = window.open("", "_blank", "width=1100,height=1100");
  if (!win) return;
  const align = (c: ExcelColumn) =>
    c.type === "money" || c.type === "number" ? "right" : c.type === "date" ? "center" : "left";
  const head = columns.map(
    (c) => `<th style="text-align:${align(c)}">${escapeHtml(c.header)}</th>`,
  );
  const body = rows
    .map(
      (r) =>
        `<tr>${columns
          .map((c, i) => `<td style="text-align:${align(c)}">${escapeHtml(text(r[i]))}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  win.document
    .write(`<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1F2D28; margin: 24px; }
  h1 { font-size: 18px; color: #00453A; margin: 0 0 4px; }
  p.meta { font-size: 12px; color: #6B7568; margin: 0 0 18px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #00453A; color: #fff; padding: 8px 10px; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
  td { padding: 8px 10px; font-size: 11px; border-bottom: 1px solid #DCE9E2; vertical-align: top; }
  tr:nth-child(even) td { background: #F4F8F6; }
</style></head><body>
<h1>Smart Med Records — ${escapeHtml(title)}</h1>
<p class="meta">${[...meta, `Exported ${new Date().toLocaleString()}`].map(escapeHtml).join(" · ")}</p>
<table><thead><tr>${head.join("")}</tr></thead><tbody>${body}</tbody></table>
</body></html>`);
  win.document.close();
  win.focus();
  win.onload = () => win.print();
}

export async function exportTable(format: "csv" | "excel" | "pdf", spec: TableExport) {
  if (format === "excel") {
    await downloadExcel(`${spec.fileName}.xlsx`, {
      name: spec.title,
      title: spec.title,
      meta: spec.meta,
      columns: spec.columns,
      rows: spec.rows,
    });
  } else if (format === "csv") {
    const lines = [spec.columns.map((c) => csvCell(c.header)).join(",")];
    for (const r of spec.rows) lines.push(spec.columns.map((_, i) => csvCell(r[i])).join(","));
    downloadBlob(
      new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }),
      `${spec.fileName}.csv`,
    );
  } else {
    printPdf(spec);
  }
}
