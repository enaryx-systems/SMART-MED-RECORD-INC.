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
