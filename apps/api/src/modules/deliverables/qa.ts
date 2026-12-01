import type { DeliverableContent, Row } from "./content";
import { parseMoney } from "../workflow/formatting";

// Automated final-audit checks (Build Spec §7.6.3 / Functional Spec M5).
// Each check is blocking unless marked as a warning.

export interface QaCheck {
  key: string;
  label: string;
  passed: boolean;
  blocking: boolean;
  detail?: string;
}

export interface QaContext {
  patientName: string;
  patientSex: "M" | "F" | "X" | null;
  dateOfInjury: string | null; // ISO
  mmrPageCount: number;
  approvedAt: Date | null;
  reviewerPassed: boolean;
  /** Billing Summary total, when the case also orders BS (for DL totals). */
  billingTotalCents: number | null;
  /** The MMR line itself has nothing to cite. */
  requiresPdfRefs: boolean;
}

const US_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** "MM/DD/YYYY" or "MM/DD/YYYY-MM/DD/YYYY" → sortable "YYYY-MM-DD" (start). */
export function parseRowDate(text: string): {
  iso: string | null;
  valid: boolean;
  unknown: boolean;
} {
  const first =
    text
      .trim()
      .split(/\s*[-–]\s*(?=\d{1,2}\/)/)[0]
      ?.trim() ?? "";
  if (!first) return { iso: null, valid: false, unknown: false };
  if (first === "00/00/0000") return { iso: null, valid: true, unknown: true };
  const m = US_DATE.exec(first);
  if (!m) return { iso: null, valid: false, unknown: false };
  const [mm, dd, yyyy] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(yyyy, mm - 1, dd));
  const valid = d.getUTCMonth() === mm - 1 && d.getUTCDate() === dd;
  return { iso: valid ? d.toISOString().slice(0, 10) : null, valid, unknown: false };
}

const dataRows = (rows: Row[]) => rows.filter((r) => !r.banner);

export function runQa(content: DeliverableContent, ctx: QaContext): QaCheck[] {
  const checks: QaCheck[] = [];
  const add = (c: QaCheck) => checks.push(c);

  add({
    key: "identifiers",
    label: "Patient name in the header matches the case",
    passed: content.patient.trim().toLowerCase() === ctx.patientName.trim().toLowerCase(),
    blocking: true,
    detail: content.patient === ctx.patientName ? undefined : `Header shows "${content.patient}".`,
  });

  // PDF REF on every cited row/paragraph, and every ref points to a real page.
  let missingRefs = 0;
  let outOfRange = 0;
  let anyRefs = 0;
  const countRefs = (refs: number[], required: boolean) => {
    if (refs.length === 0) {
      if (required) missingRefs++;
      return;
    }
    anyRefs++;
    if (refs.some((p) => p > ctx.mmrPageCount)) outOfRange++;
  };
  for (const s of content.sections) {
    if (s.kind === "table" && s.pdfRefHeader)
      dataRows(s.rows).forEach((r) => countRefs(r.pageRefs, true));
    if (s.kind === "paragraphs") s.items.forEach((p) => countRefs(p.pageRefs, !!s.requirePdfRef));
  }
  if (ctx.requiresPdfRefs) {
    add({
      key: "pdfRefs",
      label: "Every row and paragraph has a PDF REF",
      passed: missingRefs === 0,
      blocking: true,
      detail: missingRefs ? `${missingRefs} item(s) without a page reference.` : undefined,
    });
    add({
      key: "pdfRefRange",
      label: "Every PDF REF points to a page in the merged records",
      passed: anyRefs === 0 || (ctx.mmrPageCount > 0 && outOfRange === 0),
      blocking: true,
      detail:
        ctx.mmrPageCount === 0 && anyRefs > 0
          ? "Generate the Merged Medical Records first."
          : outOfRange
            ? `${outOfRange} reference(s) beyond page ${ctx.mmrPageCount}.`
            : undefined,
    });
  }

  // Dates valid and in order, and the prior/post-injury split is right.
  let badDates = 0;
  let outOfOrder = 0;
  let splitErrors = 0;
  const doi = ctx.dateOfInjury?.slice(0, 10) ?? null;
  for (const s of content.sections) {
    if (s.kind !== "table") continue;
    const dateCol = s.columns.find((c) => c.type === "date");
    if (!dateCol) continue;
    let prev: string | null = null;
    let segment: "prior" | "post" | null =
      content.service === "PRE" ? "prior" : content.service === "LOI" ? "post" : null;
    for (const r of s.rows) {
      if (r.banner) {
        prev = null;
        const b = r.banner.toLowerCase();
        segment = b.includes("prior") ? "prior" : b.includes("post") ? "post" : segment;
        continue;
      }
      const raw = r.cells[dateCol.key] ?? "";
      if (!raw.trim()) {
        badDates++;
        continue;
      }
      const parsed = parseRowDate(raw);
      if (!parsed.valid) {
        badDates++;
        continue;
      }
      if (parsed.iso) {
        if (prev && parsed.iso < prev) outOfOrder++;
        prev = parsed.iso;
        if (doi && segment === "post" && parsed.iso < doi) splitErrors++;
        if (doi && segment === "prior" && parsed.iso >= doi) splitErrors++;
      }
    }
  }
  add({
    key: "dates",
    label: "Dates are valid (MM/DD/YYYY or 00/00/0000)",
    passed: badDates === 0,
    blocking: true,
    detail: badDates ? `${badDates} row(s) with a missing or invalid date.` : undefined,
  });
  add({
    key: "chronology",
    label: "Rows are in date order",
    passed: outOfOrder === 0,
    blocking: true,
    detail: outOfOrder ? `${outOfOrder} row(s) out of order.` : undefined,
  });
  if (doi) {
    add({
      key: "prePost",
      label: "Prior / post-injury split is correct",
      passed: splitErrors === 0,
      blocking: true,
      detail: splitErrors
        ? `${splitErrors} row(s) on the wrong side of the date of injury.`
        : undefined,
    });
  }

  // Money columns parse, and the demand letter's expenses match the Billing Summary.
  let badMoney = 0;
  let expensesTotal: number | null = null;
  for (const s of content.sections) {
    if (s.kind !== "table") continue;
    for (const c of s.columns.filter((col) => col.type === "money")) {
      for (const r of dataRows(s.rows)) {
        const v = r.cells[c.key] ?? "";
        if (v.trim() && parseMoney(v) === null) badMoney++;
      }
    }
    if (content.service === "DL" && s.id === "expenses") {
      expensesTotal = dataRows(s.rows).reduce(
        (sum, r) => sum + (parseMoney(r.cells.amount ?? "") ?? 0),
        0,
      );
    }
  }
  add({
    key: "money",
    label: "Amounts are valid currency",
    passed: badMoney === 0,
    blocking: true,
    detail: badMoney ? `${badMoney} amount(s) can't be read as dollars.` : undefined,
  });
  if (content.service === "DL" && ctx.billingTotalCents !== null && expensesTotal !== null) {
    add({
      key: "totals",
      label: "Medical expenses total matches the Billing Summary",
      passed: expensesTotal === ctx.billingTotalCents,
      blocking: true,
    });
  }

  // Human-only inputs are filled or explicitly left blank.
  let openInputs = 0;
  for (const s of content.sections) {
    if (s.kind === "fields")
      openInputs += s.fields.filter((f) => f.humanInput && !f.value.trim() && !f.blankOk).length;
    if (s.kind === "list" && s.humanInput && s.items.every((i) => !i.text.trim())) openInputs++;
  }
  add({
    key: "humanInputs",
    label: "Human-only fields are filled or marked “leave blank”",
    passed: openInputs === 0,
    blocking: true,
    detail: openInputs ? `${openInputs} field(s) still need input.` : undefined,
  });

  // Mr./Ms. matches the patient's sex (warning only — prose can mention others).
  if (ctx.patientSex === "M" || ctx.patientSex === "F") {
    const surname = ctx.patientName.trim().split(/\s+/).slice(-1)[0] ?? "";
    const wrong = ctx.patientSex === "M" ? `Ms. ${surname}` : `Mr. ${surname}`;
    const prose = JSON.stringify(content.sections);
    add({
      key: "pronouns",
      label: "Titles match the patient (Mr./Ms.)",
      passed: !surname || !prose.includes(wrong),
      blocking: false,
      detail: prose.includes(wrong) ? `Found "${wrong}".` : undefined,
    });
  }

  add({
    key: "approval",
    label: "Client approval on record",
    passed: !!ctx.approvedAt,
    blocking: true,
  });
  add({
    key: "reviewer",
    label: "Reviewer passed this service",
    passed: ctx.reviewerPassed,
    blocking: true,
  });
  return checks;
}

export function qaPassed(checks: QaCheck[], manualReadThrough: boolean) {
  return manualReadThrough && checks.every((c) => c.passed || !c.blocking);
}
