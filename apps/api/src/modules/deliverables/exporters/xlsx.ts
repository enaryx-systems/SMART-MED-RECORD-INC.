import ExcelJS from "exceljs";
import type { DeliverableContent, Section, TableSection } from "../content";
import { formatPdfRef, parseMoney } from "../../workflow/formatting";
import { parseRowDate } from "../qa";
import { BS_FILL, fieldsOf, SHEET_STYLE, type SheetStyle } from "./render-model";
import {
  calculateEstimate,
  type EstimateInputs,
  type EstimateRates,
} from "../../workflow/estimate";

// Excel export (Build Spec §8.9/§8.11/§8.3): title row "<Patient> - <Title>"
// (bold TNR 14), blank row, blue bold header, bordered wrapped rows, S.NO
// first. Billing Summary and Indexing get their sample layouts with live
// formulas so edits in Excel still recalculate.

const FONT = "Times New Roman";

// One palette for every service workbook (Excel only — DOCX/PDF keep the
// reference colours from render-model): soft mint title bars with dark-green
// text, a brand-green header row with white text, light mint banner rows.
const BRAND = "FF00453A";
const TITLE_FILL = "FFDCEFE7";
const BAND_FILL = "FFEEF6F2";
const HEADER_FILL = BRAND;
const IDX_HEADER_FILL = BRAND;
const MONEY_FMT = '"$"#,##0.00';
const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin" },
  left: { style: "thin" },
  bottom: { style: "thin" },
  right: { style: "thin" },
};

const TABULAR_START_COL = new Set(["LOI", "TC", "PRE", "PAIN", "RAD"]);

function styleHeader(cell: ExcelJS.Cell, fill = HEADER_FILL) {
  cell.font = { name: FONT, size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
  cell.border = BORDER;
  cell.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
}

function styleBody(cell: ExcelJS.Cell, center = false) {
  cell.font = { name: FONT, size: 11 };
  cell.border = BORDER;
  cell.alignment = center
    ? { wrapText: true, vertical: "middle", horizontal: "center" }
    : { wrapText: true, vertical: "top" };
}

/** Real Excel date when the text is a single valid date; else the text. */
function dateValue(text: string): Date | string {
  const p = parseRowDate(text);
  if (p.iso && !/[-–]\s*\d{1,2}\//.test(text)) return new Date(`${p.iso}T00:00:00Z`);
  return text;
}

function writeTable(
  ws: ExcelJS.Worksheet,
  content: DeliverableContent,
  s: TableSection,
  startRow: number,
  startCol: number,
  style?: SheetStyle,
) {
  const headers = [
    ...(s.serial ? ["S.NO"] : []),
    ...s.columns.map((c) => c.header),
    ...(s.pdfRefHeader ? [s.pdfRefHeader] : []),
  ];
  const widths = [
    ...(s.serial ? [7] : []),
    ...s.columns.map((c) => c.width ?? 20),
    ...(s.pdfRefHeader ? [14] : []),
  ];
  widths.forEach((w, i) => (ws.getColumn(startCol + i).width = w));

  let r = startRow;
  headers.forEach((h, i) => {
    const cell = ws.getCell(r, startCol + i);
    cell.value = h;
    styleHeader(cell);
  });
  r++;
  const firstData = r;
  let n = 0;
  for (const row of s.rows) {
    if (row.banner) {
      ws.mergeCells(r, startCol, r, startCol + headers.length - 1);
      const cell = ws.getCell(r, startCol);
      cell.value = row.banner;
      cell.font = { name: FONT, size: 11, bold: true, italic: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND_FILL } };
      cell.alignment = { wrapText: true, horizontal: "center" };
      cell.border = BORDER;
      r++;
      continue;
    }
    n++;
    let c = startCol;
    const center = !!style?.center || content.service === "PL";
    if (s.serial) {
      ws.getCell(r, c).value = n;
      styleBody(ws.getCell(r, c++), true);
    }
    s.columns.forEach((col, i) => {
      const cell = ws.getCell(r, c++);
      let raw = row.cells[col.key] ?? "";
      if (i === s.columns.length - 1 && row.comment?.trim())
        raw = `${raw}\n*Comments: ${row.comment}`;
      if (col.type === "money") {
        const cents = parseMoney(raw);
        cell.value = cents === null ? raw : cents / 100;
        cell.numFmt = MONEY_FMT;
      } else if (col.type === "date") {
        const v = dateValue(raw);
        cell.value = v;
        if (v instanceof Date) cell.numFmt = "mm/dd/yyyy";
      } else if (col.type === "number" && /^\d+(\.\d+)?$/.test(raw.trim())) {
        cell.value = Number(raw);
      } else {
        cell.value = raw;
      }
      styleBody(cell, center || col.type === "date");
    });
    if (s.pdfRefHeader) {
      const cell = ws.getCell(r, c);
      cell.value = formatPdfRef(row.pageRefs);
      styleBody(cell, true);
    }
    r++;
  }
  // Live totals under money columns.
  const moneyIdx = s.columns.map((col, i) => (col.type === "money" ? i : -1)).filter((i) => i >= 0);
  if (moneyIdx.length && r > firstData && content.service !== "DL") {
    ws.getCell(r, startCol).value = "Total";
    ws.getCell(r, startCol).font = { name: FONT, bold: true };
    for (const i of moneyIdx) {
      const colNo = startCol + (s.serial ? 1 : 0) + i;
      const letter = ws.getColumn(colNo).letter;
      const cell = ws.getCell(r, colNo);
      cell.value = { formula: `SUM(${letter}${firstData}:${letter}${r - 1})` };
      cell.numFmt = MONEY_FMT;
      cell.font = { name: FONT, bold: true };
      cell.border = BORDER;
    }
    r++;
  }
  ws.views = [{ state: "frozen", ySplit: startRow }];
  return r;
}

function titleRow(
  ws: ExcelJS.Worksheet,
  text: string,
  col: number,
  span: number,
  fill?: string,
  row = 1,
) {
  void fill; // per-service colours retired: every workbook uses the same title bar
  const cell = ws.getCell(row, col);
  cell.value = text;
  cell.font = { name: FONT, size: 14, bold: true, color: { argb: BRAND } };
  if (span > 1) ws.mergeCells(row, col, row, col + span - 1);
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TITLE_FILL } };
  cell.border = BORDER;
}

function billingSummary(wb: ExcelJS.Workbook, content: DeliverableContent) {
  const ws = wb.addWorksheet("Billing Summary");
  const charges = content.sections.find((s) => s.id === "charges") as TableSection | undefined;
  const event = fieldsOf(content, "header").event?.value ?? "";
  [4, 34, 40, 16, 12].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  titleRow(ws, `${content.patient} - Billing Summary`, 2, 3, BS_FILL.title, 2);
  titleRow(ws, event, 2, 3, BS_FILL.title, 4);
  ws.getRow(4).height = 32;
  ws.getCell("B4").font = { name: FONT, size: 12, bold: true, underline: true };
  titleRow(ws, "Total Medical Expenses", 2, 3, BS_FILL.totals, 6);
  ws.getCell("B6").font = { name: FONT, size: 12, bold: true };

  const rows = (charges?.rows ?? []).filter((r) => !r.banner);
  const providers = [...new Set(rows.map((r) => r.cells.provider?.trim() || "Unknown provider"))];
  // Summary block first (rows 7..), referencing per-provider totals below.
  const summaryStart = 7;
  ["Provider", "Services", "Amount"].forEach((h, i) =>
    styleHeader(Object.assign(ws.getCell(summaryStart, i + 2), { value: h })),
  );
  let r = summaryStart + providers.length + 4; // detail blocks start after summary + total + gap
  const providerTotalCell: Record<string, string> = {};
  for (const p of providers) {
    titleRow(ws, p, 2, 4, BS_FILL.provider, r);
    ws.getCell(r, 2).font = { name: FONT, size: 11, bold: true };
    r++;
    ["Date", "Service", "Amount", "PDF REF"].forEach((h, i) =>
      styleHeader(Object.assign(ws.getCell(r, i + 2), { value: h })),
    );
    r++;
    const first = r;
    for (const row of rows.filter((x) => (x.cells.provider?.trim() || "Unknown provider") === p)) {
      const d = dateValue(row.cells.date ?? "");
      ws.getCell(r, 2).value = d;
      if (d instanceof Date) ws.getCell(r, 2).numFmt = "mm/dd/yyyy";
      ws.getCell(r, 3).value = row.cells.service ?? "";
      const cents = parseMoney(row.cells.amount ?? "");
      ws.getCell(r, 4).value = cents === null ? 0 : cents / 100;
      ws.getCell(r, 4).numFmt = MONEY_FMT;
      ws.getCell(r, 5).value = formatPdfRef(row.pageRefs);
      for (let c = 2; c <= 5; c++) styleBody(ws.getCell(r, c));
      r++;
    }
    ws.getCell(r, 3).value = "Total";
    ws.getCell(r, 3).font = { name: FONT, bold: true };
    ws.getCell(r, 4).value = { formula: `SUM(D${first}:D${Math.max(first, r - 1)})` };
    ws.getCell(r, 4).numFmt = MONEY_FMT;
    ws.getCell(r, 4).font = { name: FONT, bold: true };
    providerTotalCell[p] = `D${r}`;
    r += 3;
  }
  providers.forEach((p, i) => {
    const row = summaryStart + 1 + i;
    ws.getCell(row, 2).value = p;
    const services = [
      ...new Set(
        rows
          .filter((x) => (x.cells.provider?.trim() || "Unknown provider") === p)
          .map((x) => x.cells.service?.trim())
          .filter(Boolean),
      ),
    ];
    ws.getCell(row, 3).value = services.join(", ");
    ws.getCell(row, 4).value = { formula: providerTotalCell[p] };
    ws.getCell(row, 4).numFmt = MONEY_FMT;
    for (let c = 2; c <= 4; c++) styleBody(ws.getCell(row, c));
  });
  const totalRow = summaryStart + 1 + providers.length;
  ws.getCell(totalRow, 3).value = "Total";
  ws.getCell(totalRow, 3).font = { name: FONT, bold: true };
  ws.getCell(totalRow, 4).value = providers.length
    ? { formula: `SUM(D${summaryStart + 1}:D${totalRow - 1})` }
    : 0;
  ws.getCell(totalRow, 4).numFmt = MONEY_FMT;
  ws.getCell(totalRow, 4).font = { name: FONT, bold: true };
}

function indexing(
  wb: ExcelJS.Workbook,
  content: DeliverableContent,
  estimate: { inputs: EstimateInputs; rates: EstimateRates; caseType: string } | null,
) {
  const s = content.sections.find((x) => x.id === "index") as TableSection;
  const headers = [
    "Date",
    "Provider",
    "Occurrence",
    "PDF REF",
    "Page Count",
    "F/NF",
    "Comments (HW)",
    "Comments (Duplicate)",
    "General Comments",
    "Coded By",
  ];
  const keys = [
    "date",
    "provider",
    "occurrence",
    "__ref",
    "pageCount",
    "focus",
    "commentsHW",
    "commentsDuplicate",
    "generalComments",
    "codedBy",
  ];
  const rows = s.rows.filter((r) => !r.banner);

  // 1. Estimate Calculator
  const est = wb.addWorksheet("Estimate Calculator");
  [34, 18, 14, 16, 16, 18, 16, 16].forEach((w, i) => (est.getColumn(i + 1).width = w));
  const result = estimate ? calculateEstimate(estimate.inputs, estimate.rates) : null;
  const lines: [string, string | number][] = [
    ["CLIENT INSTRUCTIONS", ""],
    ["Number of issues to be reviewed", estimate?.inputs.issuesToReview ?? ""],
    [
      "Time Taken for Analyzing (HH:MM)",
      estimate
        ? `${String(Math.floor(estimate.inputs.analysisMinutes / 60)).padStart(2, "0")}:${String(estimate.inputs.analysisMinutes % 60).padStart(2, "0")}`
        : "",
    ],
    ["PHASE I", ""],
    ["Case Type ---->", estimate?.caseType ?? ""],
    ["Total Pages ---->", result?.totalPages ?? ""],
    ["PHASE III", ""],
    ["Quality of Image (Pages) ---->", estimate?.inputs.poorQualityPages ?? ""],
    ["Quality of Image (% Level) ---->", result ? `${result.poorQualityPct}%` : ""],
    ["Handwritten Notes (Pages) ---->", estimate?.inputs.handwrittenPages ?? ""],
    ["Handwritten (% Level) ---->", result ? `${result.handwrittenPct}%` : ""],
    ["Comments:", estimate?.inputs.comments ?? ""],
  ];
  lines.forEach(([k, v], i) => {
    est.getCell(i + 1, 1).value = k;
    est.getCell(i + 1, 1).font = { name: FONT, bold: /^(PHASE|CLIENT)/.test(k) };
    est.getCell(i + 1, 2).value = v;
  });
  const p4 = lines.length + 2;
  est.getCell(p4, 1).value = "PHASE IV";
  est.getCell(p4, 1).font = { name: FONT, bold: true };
  const h4 = [
    "Records Involved",
    "Sum of Page count",
    "Case Focus",
    "Focus Pages/Hour",
    "Hrs Needed (HH:MM)",
    "Non-Focus Pages/Hour",
    "Hrs Needed",
    "Total Hrs Needed",
  ];
  h4.forEach((h, i) =>
    styleHeader(Object.assign(est.getCell(p4 + 1, i + 1), { value: h }), IDX_HEADER_FILL),
  );
  const byType = new Map<string, { pages: number; focus: boolean }>();
  for (const r of rows) {
    const k = r.cells.occurrence?.trim() || "Others";
    const cur = byType.get(k) ?? { pages: 0, focus: false };
    cur.pages += Number(r.cells.pageCount) || r.pageRefs.length || 0;
    cur.focus = cur.focus || (r.cells.focus ?? "F").trim().toUpperCase() !== "NF";
    byType.set(k, cur);
  }
  let er = p4 + 2;
  const fRate = estimate?.rates.focusPagesPerHour ?? 40;
  const nfRate = estimate?.rates.nonFocusPagesPerHour ?? 60;
  const firstEr = er;
  for (const [type, v] of [...byType.entries()].sort()) {
    est.getCell(er, 1).value = type;
    est.getCell(er, 2).value = v.pages;
    est.getCell(er, 3).value = v.focus ? "Y" : "N";
    est.getCell(er, 4).value = fRate;
    // Hours as an Excel time (days), formatted [h]:mm; IFERROR guards ÷0.
    est.getCell(er, 5).value = { formula: `IFERROR(IF(C${er}="Y",B${er}/D${er},0)/24,0)` };
    est.getCell(er, 5).numFmt = "[h]:mm";
    est.getCell(er, 6).value = nfRate;
    est.getCell(er, 7).value = { formula: `IFERROR(IF(C${er}="N",B${er}/F${er},0)/24,0)` };
    est.getCell(er, 7).numFmt = "[h]:mm";
    est.getCell(er, 8).value = { formula: `E${er}+G${er}` };
    est.getCell(er, 8).numFmt = "[h]:mm";
    for (let c = 1; c <= 8; c++) styleBody(est.getCell(er, c));
    er++;
  }
  est.getCell(er, 1).value = "Total";
  est.getCell(er, 1).font = { name: FONT, bold: true };
  for (const [c, fmt] of [
    [2, "0"],
    [5, "[h]:mm"],
    [7, "[h]:mm"],
    [8, "[h]:mm"],
  ] as const) {
    const L = est.getColumn(c).letter;
    est.getCell(er, c).value = {
      formula: er > firstEr ? `SUM(${L}${firstEr}:${L}${er - 1})` : "0",
    };
    est.getCell(er, c).numFmt = fmt;
    est.getCell(er, c).font = { name: FONT, bold: true };
  }

  // 3 & 4 are written before the pivot so it can reference them.
  const writeIndex = (name: string, ordered: typeof rows) => {
    const ws = wb.addWorksheet(name);
    [12, 26, 26, 12, 10, 7, 18, 18, 24, 14].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    headers.forEach((h, i) =>
      styleHeader(Object.assign(ws.getCell(1, i + 1), { value: h }), IDX_HEADER_FILL),
    );
    ordered.forEach((r, idx) => {
      keys.forEach((k, i) => {
        const cell = ws.getCell(idx + 2, i + 1);
        if (k === "__ref") cell.value = formatPdfRef(r.pageRefs);
        else if (k === "pageCount")
          cell.value = Number(r.cells.pageCount) || r.pageRefs.length || 0;
        else if (k === "date") {
          const v = dateValue(r.cells.date || "00/00/0000");
          cell.value = v;
          if (v instanceof Date) cell.numFmt = "mm/dd/yyyy";
        } else cell.value = r.cells[k] ?? "";
        styleBody(cell);
      });
    });
    ws.views = [{ state: "frozen", ySplit: 1 }];
    // Data validation on F/NF.
    for (let i = 2; i <= ordered.length + 1; i++) {
      ws.getCell(i, 6).dataValidation = { type: "list", allowBlank: true, formulae: ['"F,NF"'] };
    }
    return ws;
  };

  const pivot = wb.addWorksheet("Pivot Table - Consolidated");
  writeIndex("Indexing", rows);
  const sortKey = (r: (typeof rows)[number]) =>
    parseRowDate(r.cells.date ?? "").iso ?? "9999-99-99";
  writeIndex(
    "Sorted",
    [...rows].sort((a, b) => sortKey(a).localeCompare(sortKey(b))),
  );

  // 2. Pivot as SUMIFS over the Indexing sheet (no pivot cache).
  [36, 12, 12, 14].forEach((w, i) => (pivot.getColumn(i + 1).width = w));
  pivot.getCell(1, 1).value = "Sum of Page count";
  pivot.getCell(1, 1).font = { name: FONT, bold: true };
  ["Row Labels", "F", "NF", "Grand Total"].forEach((h, i) =>
    styleHeader(Object.assign(pivot.getCell(2, i + 1), { value: h }), IDX_HEADER_FILL),
  );
  const types = [...byType.keys()].sort();
  const last = rows.length + 1;
  types.forEach((t, i) => {
    const pr = i + 3;
    pivot.getCell(pr, 1).value = t;
    pivot.getCell(pr, 2).value = {
      formula: `SUMIFS(Indexing!$E$2:$E$${last},Indexing!$C$2:$C$${last},A${pr},Indexing!$F$2:$F$${last},"F")`,
    };
    pivot.getCell(pr, 3).value = {
      formula: `SUMIFS(Indexing!$E$2:$E$${last},Indexing!$C$2:$C$${last},A${pr},Indexing!$F$2:$F$${last},"NF")`,
    };
    pivot.getCell(pr, 4).value = { formula: `B${pr}+C${pr}` };
    for (let c = 1; c <= 4; c++) styleBody(pivot.getCell(pr, c));
  });
  const gt = types.length + 3;
  pivot.getCell(gt, 1).value = "Grand Total";
  for (const c of [2, 3, 4]) {
    const L = pivot.getColumn(c).letter;
    pivot.getCell(gt, c).value = { formula: types.length ? `SUM(${L}3:${L}${gt - 1})` : "0" };
  }
  pivot.getRow(gt).font = { name: FONT, bold: true };
  // Reorder so sheets read Estimate, Pivot, Indexing, Sorted (already in that order).
}

export async function renderXlsx(
  content: DeliverableContent,
  opts: {
    estimate?: { inputs: EstimateInputs; rates: EstimateRates; caseType: string } | null;
  } = {},
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Smart Med Records";

  if (content.service === "BS") billingSummary(wb, content);
  else if (content.service === "IDX") indexing(wb, content, opts.estimate ?? null);
  else {
    const tables = content.sections.filter((s): s is TableSection => s.kind === "table");
    // Narrative services export their main table (e.g. MC's Detailed Summary).
    const main = content.service === "MC" ? tables.filter((t) => t.id === "detailed") : tables;
    if (main.length === 0) {
      const ws = wb.addWorksheet(content.title.slice(0, 31));
      ws.getCell(1, 1).value = `${content.patient} - ${content.title}`;
      writeTextSections(ws, content.sections);
    }
    for (const t of main) {
      const name = (content.service === "MC" ? "Detailed Summary" : t.title || content.title)
        .replace(/[\\/?*[\]:]/g, " ")
        .slice(0, 31);
      const ws = wb.addWorksheet(name);
      const startCol = TABULAR_START_COL.has(content.service) ? 3 : 1;
      if (startCol === 3) [4, 4].forEach((w, i) => (ws.getColumn(i + 1).width = w));
      const span = t.columns.length + (t.serial ? 1 : 0) + (t.pdfRefHeader ? 1 : 0);
      const style = SHEET_STYLE[content.service];
      titleRow(ws, `${content.patient} - ${content.title}`, startCol, span, style?.title);
      writeTable(ws, content, { ...t, serial: content.service !== "PL" }, 3, startCol, style);
    }
  }
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

function writeTextSections(ws: ExcelJS.Worksheet, sections: Section[]) {
  let r = 3;
  ws.getColumn(1).width = 100;
  for (const s of sections) {
    if (s.kind === "paragraphs" || s.kind === "list") {
      ws.getCell(r++, 1).value = s.title;
      for (const p of s.items) {
        ws.getCell(r, 1).value = p.text;
        ws.getCell(r++, 1).alignment = { wrapText: true };
      }
      r++;
    }
  }
}
