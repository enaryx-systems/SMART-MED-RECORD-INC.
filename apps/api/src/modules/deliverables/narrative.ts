import type { IndexEntry } from "@prisma/client";
import { formatLongDate } from "../workflow/formatting";
import type { Para } from "./content";

// Narrative Summary prose skeletons (the firm's "Narrative Summary" template):
// one paragraph per visit that opens the way the reference does —
// "On May 28, 2025, Mr. Rangaves presented to <provider> for complaints of …"
// — worded by document type, with "___" where the producer types the clinical
// facts from the record. Never invents clinical content.

export interface NarrativePerson {
  patientName: string;
  patientSex: "M" | "F" | "X" | null;
  patientDob: string | null; // ISO
  dateOfInjury: string | null; // ISO
  eventLabel: string; // "Motor Vehicle Accident"
}

export interface NarrativeVisit {
  iso: string | null;
  provider: string;
  entries: IndexEntry[];
}

const surname = (name: string) => name.trim().split(/\s+/).slice(-1)[0] ?? "";

/** "Mr. Rangaves" / "Ms. Garrett" / full name when sex is unknown. */
export function salutation(p: NarrativePerson) {
  if (p.patientSex === "M") return `Mr. ${surname(p.patientName)}`;
  if (p.patientSex === "F") return `Ms. ${surname(p.patientName)}`;
  return p.patientName.trim();
}

const possessive = (p: NarrativePerson) =>
  p.patientSex === "M" ? "his" : p.patientSex === "F" ? "her" : "their";

const article = (word: string) => (/^[aeiou]/i.test(word) || /^MR|^X-/.test(word) ? "an" : "a");

/** Whole years between two ISO dates. */
export function ageOn(dobIso: string, onIso: string) {
  const [by, bm, bd] = dobIso.slice(0, 10).split("-").map(Number);
  const [y, m, d] = onIso.slice(0, 10).split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** Opening history paragraph: "<Name> is a 64-year-old male with a history of ___." */
export function historyOpener(p: NarrativePerson, todayIso: string) {
  const at = p.dateOfInjury ?? todayIso;
  const age = p.patientDob ? ageOn(p.patientDob, at) : null;
  const sex = p.patientSex === "M" ? "male" : p.patientSex === "F" ? "female" : "patient";
  const who = age !== null && age >= 0 ? `a ${age}-year-old ${sex}` : `a ${sex}`;
  const verb = p.patientSex === "M" || p.patientSex === "F" ? "is" : "are";
  return `${p.patientName.trim()} is ${who} with a history of ___. ${capital(possessive(p))} surgical history includes ___. ${capital(pronoun(p))} ${verb} allergic to ___.`;
}

function pronoun(p: NarrativePerson) {
  return p.patientSex === "M" ? "he" : p.patientSex === "F" ? "she" : "they";
}
function capital(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const IMAGING_NAME: Record<string, string> = {
  "X-Ray Reports": "X-ray",
  MRI: "MRI",
  MRA: "MRA",
  CT: "CT",
  Ultrasound: "ultrasound",
  Mammogram: "mammogram",
};
const TEST_NAME: Record<string, string> = {
  Echocardiogram: "an echocardiogram",
  EEG: "an electroencephalogram (EEG)",
  EKG: "an electrocardiogram (EKG)",
  "EMG/Nerve Conduction Study": "an electromyography/nerve conduction study",
  "Diagnostic Test-Others": "a diagnostic test",
};
const THERAPY_NAME: Record<string, string> = {
  "Physical Therapy Records": "physical therapy",
  "Occupational Therapy Records": "occupational therapy",
  "Speech Therapy Records": "speech therapy",
  "Respiratory Therapy": "respiratory therapy",
  "Restorative Programs": "restorative therapy",
};
const OPERATIVE = new Set(["Operative Report", "Procedure Report", "PACU Record"]);
const RESULTS = new Set(["Labs", "Pathology Report", "Culture and Sensitivity Test"]);
const ACCIDENT = new Set(["Police Report", "Accident Scene Investigation Report"]);
const ER = new Set(["ER Record", "Triage Record", "EMS/Ambulance Report"]);

/** "MRI Cervical Spine" / "X-Ray of the Right Shoulder" → "cervical spine" / "right shoulder". */
export function bodyPart(detail: string | undefined) {
  const part = (detail ?? "")
    .replace(/\b(MRI|MRA|CT|scan|X-?rays?|ultrasound|mammogram|imaging|study|report)\b/gi, "")
    .replace(/[\s,:-]+$/, "")
    .trim()
    .replace(/^of\s+/i, "")
    .replace(/^the\s+/i, "")
    .toLowerCase();
  return part || "___";
}

/** Which entry of a merged visit sets the paragraph's wording. */
function rank(occurrence: string) {
  if (ACCIDENT.has(occurrence)) return 0;
  if (OPERATIVE.has(occurrence)) return 1;
  if (ER.has(occurrence)) return 2;
  if (occurrence === "Discharge Summary") return 3;
  if (IMAGING_NAME[occurrence] || TEST_NAME[occurrence]) return 6;
  if (THERAPY_NAME[occurrence]) return 5;
  if (RESULTS.has(occurrence)) return 7;
  return 4; // clinic / office / consult notes
}

/**
 * Paragraph opener for one visit. `seenBefore` = this provider already had an
 * earlier visit (then it reads "followed up with").
 */
export function visitOpener(v: NarrativeVisit, p: NarrativePerson, seenBefore: boolean) {
  // "…by Riley Test, M.D.. The study" → "…by Riley Test, M.D. The study"
  return opener(v, p, seenBefore).replace(/\.\.(?=\s|$)/g, ".");
}

function opener(v: NarrativeVisit, p: NarrativePerson, seenBefore: boolean) {
  const on = `On ${v.iso ? formatLongDate(v.iso) : "00/00/0000"}, `;
  const who = salutation(p);
  const his = possessive(p);
  const prov = v.provider.trim() || "___";
  const lead = [...v.entries].sort((a, b) => rank(a.occurrence) - rank(b.occurrence))[0];
  const occ = lead?.occurrence ?? "";
  const detail = lead?.occurrenceDetail?.trim();

  if (ACCIDENT.has(occ))
    return `${on}at ___, ${who}, the ___ driver of ___, was involved in ${article(p.eventLabel)} ${p.eventLabel.toLowerCase()} at ___. `;
  if (OPERATIVE.has(occ))
    return `${on}${who} underwent ${detail ?? "___"} for the management of ___ under ___ anesthesia. The surgery was performed by ${prov}. `;
  if (ER.has(occ))
    return `${on}at ___, ${who} presented to the Emergency Department of ${prov} for complaints of ___. `;
  if (occ === "Discharge Summary")
    return `${on}${who} was examined by ${prov}. ${capital(pronoun(p))} was admitted on ___ and discharged on ${v.iso ? formatLongDate(v.iso) : "___"} with a principal diagnosis of ___. `;
  const img = IMAGING_NAME[occ];
  if (img)
    return `${on}${who} had ${article(img)} ${img} of ${his} ${bodyPart(detail)}, which was obtained by ${prov}. The study revealed `;
  const test = TEST_NAME[occ];
  if (test)
    return `${on}${who} underwent ${detail ? `${article(detail)} ${detail}` : test}, which was performed by ${prov}. The study revealed `;
  const therapy = THERAPY_NAME[occ];
  if (therapy) {
    const d = detail ?? "";
    if (/re-?eval/i.test(d))
      return `${on}${who} had ${therapy} re-evaluation with ${prov} for ${his} ___. `;
    if (/initial|evaluation|\beval\b/i.test(d))
      return `${on}${who} had an initial ${therapy} evaluation with ${prov} for ${his} ___. `;
    return `${on}${who} received ${therapy} from ${prov} for ${his} ___. `;
  }
  if (RESULTS.has(occ))
    return `${on}${who} had ${detail ?? occ.toLowerCase()} obtained by ${prov}. The results revealed `;
  return seenBefore
    ? `${on}${who} followed up with ${prov} for complaints of ___. `
    : `${on}${who} presented to ${prov} for complaints of ___. `;
}

const MONTH =
  /^On (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})/;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** ISO date a narrative paragraph opens with ("On May 28, 2025, …"), or null. */
export function paraDate(p: Para): string | null {
  const m = MONTH.exec(p.text.trim());
  if (!m) return null;
  const mm = String(MONTHS.indexOf(m[1]) + 1).padStart(2, "0");
  return `${m[3]}-${mm}-${m[2].padStart(2, "0")}`;
}

/**
 * Inserts `incoming` paragraphs (each with its ISO date) into `items` in date
 * order. Existing paragraphs never move; a new one goes before the first
 * existing paragraph dated after it.
 */
export function insertByDate(items: Para[], incoming: { para: Para; iso: string | null }[]) {
  const out = [...items];
  for (const { para, iso } of incoming) {
    const key = iso ?? "9999-99-99";
    const at = out.findIndex((x) => {
      const d = paraDate(x);
      return d !== null && d > key;
    });
    if (at < 0) out.push(para);
    else out.splice(at, 0, para);
  }
  return out;
}

/** Police / accident-scene reports (the facts of the incident, not treatment). */
export const isAccidentRecord = (occurrence: string) => ACCIDENT.has(occurrence);

/** Facts and Liability opener: "On June 2, 2023, Ms. Gaipo was involved in a motor vehicle accident in which ___." */
export function factsOpener(p: NarrativePerson) {
  const on = p.dateOfInjury ? `On ${formatLongDate(p.dateOfInjury)}, ` : "On ___, ";
  return `${on}${salutation(p)} was involved in ${article(p.eventLabel)} ${p.eventLabel.toLowerCase()} in which ___.`;
}

/** Imaging and diagnostic tests (they go under IME "Diagnostic Studies"). */
export const isStudyRecord = (occurrence: string) =>
  !!IMAGING_NAME[occurrence] || !!TEST_NAME[occurrence];

/** What kind of record an index row is, as the IME record lists name it. */
export function recordKind(e: Pick<IndexEntry, "occurrence" | "occurrenceDetail">) {
  const o = e.occurrence;
  const detail = e.occurrenceDetail?.trim();
  if (ER.has(o)) return o === "EMS/Ambulance Report" ? "EMS record" : "Emergency Department record";
  if (IMAGING_NAME[o]) return `${detail || IMAGING_NAME[o]} report`;
  if (TEST_NAME[o]) return `${detail || o} report`;
  if (THERAPY_NAME[o]) return `${capital(THERAPY_NAME[o])} records`;
  if (OPERATIVE.has(o)) return detail ? `Operative report (${detail})` : "Operative report";
  if (RESULTS.has(o)) return `${detail || o} results`;
  if (o === "Discharge Summary") return "Discharge summary";
  if (o === "Office Visit/Follow-up Visit") return "Follow-up visits";
  return detail || o;
}

/**
 * One IME record-list line: "Chiropractic records from Preddy Chiropractic
 * from October 23, 2023, until November 1, 2024" or "… dated April 8, 2025".
 */
export function recordLine(kind: string, provider: string, isos: (string | null)[]) {
  const dated = isos.filter((d): d is string => !!d).sort();
  const first = dated[0];
  const last = dated[dated.length - 1];
  const when = !first
    ? ""
    : first === last
      ? ` dated ${formatLongDate(first)}`
      : ` from ${formatLongDate(first)}, until ${formatLongDate(last)}`;
  return `${kind} from ${provider.trim() || "___"}${when}`;
}

/** Accident Timeline encounter label: "Emergency Department visit", "MRI Lumbar Spine"… */
export function encounterLabel(e: Pick<IndexEntry, "occurrence" | "occurrenceDetail">) {
  const o = e.occurrence;
  const detail = e.occurrenceDetail?.trim();
  if (ACCIDENT.has(o)) return detail || "Accident report";
  if (o === "EMS/Ambulance Report") return "EMS / Ambulance";
  if (ER.has(o)) return "Emergency Department visit";
  if (THERAPY_NAME[o]) return detail || capital(THERAPY_NAME[o]);
  if (o === "Office Visit/Follow-up Visit") return detail || "Office visit";
  return detail || o;
}
