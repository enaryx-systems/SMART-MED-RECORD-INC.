import type { Workbook, Worksheet, Alignment, Borders } from "exceljs";

/**
 * One house style for every .xlsx the web app produces (case lists, users,
 * tracker, invoices, templates): a title block, a bold brand-green header row
 * that stays frozen with filter buttons, wrapped / aligned cells, light
 * borders, zebra rows and content-sized columns.
 *
 * exceljs is imported lazily, so it only loads when someone downloads a file.
 */

/** Dates are passed as formatted text ("MM/DD/YYYY") so they never shift by a day. */
export type CellValue = string | number | Date | null | undefined;

export interface ExcelColumn {
  header: string;
  /** "text" (default, left), "number" / "money" (right), "date" (centre). */
  type?: "text" | "number" | "money" | "date";
  /** Fixed width in characters; otherwise sized to the content. */
  width?: number;
}

export interface ExcelSheet {
  name: string;
  title?: string;
  /** Extra lines under the title (e.g. "Bill to: …"). */
  meta?: string[];
  columns: ExcelColumn[];
  rows: CellValue[][];
  /** Optional totals row, styled bold on a tint. */
  totals?: CellValue[];
}

const BRAND = "FF00453A";
const ZEBRA = "FFF4F8F6";
const TINT = "FFE4F0EB";
const BORDER = "FFD5E3DD";
const thin = { style: "thin" as const, color: { argb: BORDER } };
const BORDERS: Partial<Borders> = { top: thin, left: thin, bottom: thin, right: thin };

const ALIGN: Record<NonNullable<ExcelColumn["type"]>, Partial<Alignment>["horizontal"]> = {
  text: "left",
  number: "right",
  money: "right",
  date: "center",
};
const NUMFMT: Partial<Record<NonNullable<ExcelColumn["type"]>, string>> = {
  money: '"$"#,##0.00',
  number: "#,##0.##",
  date: "mm/dd/yyyy",
};

function textLength(v: CellValue): number {
  if (v === null || v === undefined) return 0;
  if (v instanceof Date) return 10;
  if (typeof v === "number") return String(v).length + 2;
  // longest line of a multi-line value
  return Math.max(
    ...String(v)
      .split("\n")
      .map((l) => l.length),
  );
}

function addSheet(wb: Workbook, spec: ExcelSheet): Worksheet {
  const ws = wb.addWorksheet(spec.name.slice(0, 31), {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const n = spec.columns.length;

  // ---- title block
  let r = 1;
  if (spec.title) {
    ws.mergeCells(r, 1, r, n);
    const c = ws.getCell(r, 1);
    c.value = spec.title;
    c.font = { name: "Calibri", size: 15, bold: true, color: { argb: BRAND } };
    c.alignment = { vertical: "middle" };
    ws.getRow(r).height = 26;
    r++;
  }
  const meta = [
    ...(spec.meta ?? []),
    `Generated ${new Date().toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} · Smart Med Records`,
  ];
  if (spec.title) {
    for (const line of meta) {
      ws.mergeCells(r, 1, r, n);
      const c = ws.getCell(r, 1);
      c.value = line;
      c.font = { name: "Calibri", size: 10, color: { argb: "FF6B7568" } };
      r++;
    }
    r++; // spacer
  }

  // ---- header row
  const headerRowNo = r;
  const header = ws.getRow(r);
  spec.columns.forEach((col, i) => {
    const c = header.getCell(i + 1);
    c.value = col.header;
    c.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
    c.alignment = {
      vertical: "middle",
      horizontal: ALIGN[col.type ?? "text"],
      wrapText: true,
      indent: (col.type ?? "text") === "text" ? 1 : 0,
    };
    c.border = BORDERS;
  });
  header.height = 24;
  r++;

  // ---- body
  const writeRow = (values: CellValue[], opts: { zebra?: boolean; total?: boolean }) => {
    const row = ws.getRow(r);
    let lines = 1;
    spec.columns.forEach((col, i) => {
      const type = col.type ?? "text";
      const v = values[i];
      const c = row.getCell(i + 1);
      c.value = v === undefined || v === "" ? null : v;
      c.font = { name: "Calibri", size: 11, bold: !!opts.total, color: { argb: "FF263330" } };
      c.alignment = {
        vertical: "middle",
        horizontal: ALIGN[type],
        wrapText: true,
        indent: type === "text" ? 1 : 0,
      };
      if (NUMFMT[type] && (typeof v === "number" || v instanceof Date)) c.numFmt = NUMFMT[type]!;
      c.border = BORDERS;
      if (opts.total) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TINT } };
      else if (opts.zebra) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } };
      if (typeof v === "string") lines = Math.max(lines, v.split("\n").length);
    });
    row.height = Math.max(20, 15 * lines + 5);
    r++;
  };
  spec.rows.forEach((values, i) => writeRow(values, { zebra: i % 2 === 1 }));
  if (spec.totals) writeRow(spec.totals, { total: true });

  // ---- columns: width from content (header, cells), clamped
  spec.columns.forEach((col, i) => {
    const longest = Math.max(
      textLength(col.header) + 2,
      ...spec.rows.map((row) => textLength(row[i])),
      spec.totals ? textLength(spec.totals[i]) : 0,
    );
    ws.getColumn(i + 1).width = col.width ?? Math.min(48, Math.max(10, longest + 3));
  });

  // ---- freeze header + filters
  ws.views = [{ state: "frozen", ySplit: headerRowNo, showGridLines: false }];
  if (spec.rows.length > 0)
    ws.autoFilter = {
      from: { row: headerRowNo, column: 1 },
      to: { row: headerRowNo + spec.rows.length, column: n },
    };
  return ws;
}

/** Build a workbook from one or more sheets and download it. */
export async function downloadExcel(fileName: string, sheets: ExcelSheet | ExcelSheet[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Smart Med Records";
  wb.created = new Date();
  for (const s of Array.isArray(sheets) ? sheets : [sheets]) addSheet(wb, s);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
