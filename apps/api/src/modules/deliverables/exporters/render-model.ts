import type { DeliverableContent, Field, Section } from "../content";
import { formatMoney, formatPdfRef, parseMoney } from "../../workflow/formatting";

// Helpers shared by the DOCX, XLSX and PDF exporters so every format writes
// the same words: merge fields in fixed template text, PDF REF labels, and
// computed totals.

export function fieldsOf(content: DeliverableContent, sectionId: string): Record<string, Field> {
  const s = content.sections.find((x) => x.id === sectionId);
  return s?.kind === "fields" ? Object.fromEntries(s.fields.map((f) => [f.key, f])) : {};
}

const money = (v: string | undefined) => {
  const cents = v ? parseMoney(v) : null;
  return cents === null ? (v?.trim() ? v : "") : formatMoney(cents);
};

/** Fills [Demand], [Deadline]… in a DL/IME static block from human inputs. */
export function staticText(
  content: DeliverableContent,
  section: Extract<Section, { kind: "static" }>,
) {
  if (content.service !== "DL") return section.text;
  const inputs = fieldsOf(content, "inputs");
  const blank = "________";
  const map: Record<string, string> = {
    Demand: money(inputs.demand?.value) || blank,
    "Policy Limit": money(inputs.policyLimit?.value) || blank,
    Deadline: inputs.deadline?.value || blank,
    "Open Days": inputs.openDays?.value || "30",
    Statute: inputs.statute?.value || blank,
  };
  return section.text.replace(/\[([A-Za-z ]+)\]/g, (m, k: string) => map[k] ?? m);
}

/** " (PDF REF: 4-6)" suffix for prose. */
export function proseRef(pageRefs: number[], label = "PDF REF") {
  const ref = formatPdfRef(pageRefs);
  return ref ? ` (${label}: ${ref})` : "";
}

/** Rows of a money column as cents, ignoring blanks/banners. */
export function columnTotal(section: Extract<Section, { kind: "table" }>, key: string) {
  return section.rows
    .filter((r) => !r.banner)
    .reduce((sum, r) => sum + (parseMoney(r.cells[key] ?? "") ?? 0), 0);
}

/** "Summary of damages" block for the demand letter, computed not typed. */
export function demandDamages(content: DeliverableContent): [string, string][] {
  const inputs = fieldsOf(content, "inputs");
  const exp = content.sections.find((s) => s.id === "expenses");
  const fut = content.sections.find((s) => s.id === "future");
  const medical = exp?.kind === "table" ? columnTotal(exp, "amount") : 0;
  const low = fut?.kind === "table" ? columnTotal(fut, "low") : 0;
  const high = fut?.kind === "table" ? columnTotal(fut, "high") : 0;
  return [
    ["Medical expenses", formatMoney(medical)],
    ["Future medical expenses", `${formatMoney(low)}-${formatMoney(high)}`],
    ["Loss of income", money(inputs.lossOfIncome?.value)],
    ["Future loss of income", money(inputs.futureLossOfIncome?.value)],
    ["Lifestyle impact/loss of activities", money(inputs.lifestyle?.value)],
  ];
}

/** Display value of a table cell for exports (money normalised). */
export function cellText(type: string | undefined, value: string | undefined) {
  if (!value) return "";
  return type === "money" ? money(value) : value;
}

export function fileBaseName(content: DeliverableContent, serviceName: string) {
  const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").trim();
  return content.service === "DS"
    ? `Deposition Summary of ${safe(fieldsOf(content, "caption").deponent?.value || content.patient)}`
    : `${safe(serviceName)} - ${safe(content.patient)}`;
}

/** Block labels the chronology's MEDICAL EVENTS cell uses (Build Spec §8.5). */
const EVENT_LABELS = new Set([
  "Chief Complaint",
  "History of Present Illness",
  "Physical Examination",
  "Assessment",
  "Plan",
  "Vitals",
  "Review of Systems",
  "Medications",
  "Procedure",
  "Disposition",
  "Indication",
  "Findings",
  "Impression",
  "Technique",
  "Subjective",
  "Objective",
  "Goals",
  "Pre-operative Diagnosis",
  "Post-operative Diagnosis",
  "Anesthesia",
  "Results",
  "Diagnosis",
  "Illegible Notes",
]);

export type EventLine =
  | { kind: "title"; text: string }
  | { kind: "label"; label: string; rest: string }
  | { kind: "text"; text: string };

/**
 * Splits a MEDICAL EVENTS cell into styled lines: the visit title opening each
 * entry ("Emergency Room Visit:") is bold + underlined, block labels
 * ("Chief Complaint:") are bold, everything else is the verbatim text.
 */
export function eventLines(cell: string): EventLine[] {
  const out: EventLine[] = [];
  let startOfEntry = true;
  for (const raw of cell.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      out.push({ kind: "text", text: "" });
      startOfEntry = out.length < 2 || out[out.length - 2]?.kind === "text";
      continue;
    }
    const m = /^([A-Za-z][A-Za-z /()-]{1,60}):(.*)$/.exec(line);
    if (m && EVENT_LABELS.has(m[1].trim())) {
      out.push({ kind: "label", label: m[1].trim(), rest: m[2].trim() });
    } else if (startOfEntry && line.endsWith(":") && line.length <= 120) {
      out.push({ kind: "title", text: line });
    } else {
      out.push({ kind: "text", text: line });
    }
    startOfEntry = false;
  }
  return out;
}

// ------------------------------------------------- chronology look & feel
// Matches the firm's Medical Chronology/Summary template: patient name top
// left, DOB / DOI top right, guideline labels in bold underlined navy,
// "*Comments" and "Illegible Notes" in red bold italic, and the focus line
// with the case type and date in bold and the patient name bold underlined.

export interface CaseHeader {
  patient: string;
  dob: string | null; // MM/DD/YYYY
  doi: string | null; // MM/DD/YYYY
  event: string; // "Motor Vehicle Accident"
}

export interface Seg {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
}

export const NAVY = "1F3864";
export const RED = "FF0000";

/** Splits `text` on any of the `marks`, styling each match. */
function markSegments(
  text: string,
  marks: { find: string; style: Omit<Seg, "text"> }[],
  base: Omit<Seg, "text"> = {},
): Seg[] {
  const active = marks.filter((m) => m.find.trim());
  if (!active.length) return [{ text, ...base }];
  const out: Seg[] = [];
  let rest = text;
  while (rest) {
    let best: { i: number; m: (typeof active)[number] } | null = null;
    for (const m of active) {
      const i = rest.indexOf(m.find);
      if (i >= 0 && (!best || i < best.i || (i === best.i && m.find.length > best.m.find.length)))
        best = { i, m };
    }
    if (!best) {
      out.push({ text: rest, ...base });
      break;
    }
    if (best.i > 0) out.push({ text: rest.slice(0, best.i), ...base });
    out.push({ text: best.m.find, ...base, ...best.m.style });
    rest = rest.slice(best.i + best.m.find.length);
  }
  return out;
}

/** One guideline line ("*Verbatim summary: …") as styled segments. */
export function guidelineLine(line: string): Seg[] {
  const m = /^(\*[^:]+:)(.*)$/.exec(line);
  const special = [
    { find: "*Comments", style: { bold: true, italic: true, color: RED } },
    { find: "Illegible Notes", style: { bold: true, italic: true, color: RED } },
  ];
  if (!m) return markSegments(line, special);
  return [{ text: m[1], bold: true, underline: true, color: NAVY }, ...markSegments(m[2], special)];
}

/** A General Instructions bullet: italic, with case type/date bold and the name bold underlined. */
export function focusLine(line: string, header?: CaseHeader): Seg[] {
  if (!header) return [{ text: line, italic: true }];
  return markSegments(
    line,
    [
      { find: header.patient, style: { bold: true, underline: true } },
      { find: header.event, style: { bold: true } },
      ...(header.doi ? [{ find: header.doi, style: { bold: true } }] : []),
    ],
    { italic: true },
  );
}

export function generalInstructionLines(content: DeliverableContent): string[] {
  const g = fieldsOf(content, "general");
  return [g.focusLine?.value, ...(g.extra?.value ?? "").split("\n")].filter((l) =>
    l?.trim(),
  ) as string[];
}
