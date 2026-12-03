import type { IndexEntry, ServiceCode } from "@prisma/client";
import { formatLongDate, formatUsDate } from "../workflow/formatting";
import type { DeliverableContent, Para, Row, Section, TableSection } from "./content";
import {
  ageOn,
  encounterLabel,
  factsOpener,
  isStudyRecord,
  recordKind,
  recordLine,
  salutation,
  historyOpener,
  insertByDate,
  isAccidentRecord,
  visitOpener,
  type NarrativePerson,
} from "./narrative";
import { DL_CONCLUSION, DL_FUTURE_SECTION, IME_BACKGROUND_SECTIONS } from "./templates";

// "Fill from index": turns the case's Indexing rows (sorted by date) into the
// fixed rows of a deliverable template, so producers only type the clinical
// content. Pure function — no DB — so it is unit-tested directly.
//
// Rules shared by every service:
// - duplicates and non-focus (NF) documents are skipped, as are paperwork
//   types that never become chronology rows (cover pages, bills, insurance…);
// - index rows from the same visit (same date + provider) merge into one row
//   whose PDF REF covers all their pages;
// - rows are only ever ADDED (stable ids `ix-…`), never overwritten, so it is
//   safe to run again after more pages are indexed.

export const PREFILL_SERVICES = new Set<ServiceCode>([
  "MC",
  "NS",
  "DL",
  "IME",
  "MO",
  "AT",
  "EXH",
  "IDX",
  "LOI",
  "TC",
  "PRE",
  "PAIN",
  "RAD",
  "PL",
]);

/** Document types that are paperwork, not clinical encounters. */
const NON_CLINICAL = new Set([
  "Acknowledgement",
  "Affidavit",
  "Claim Documents/Claim Form",
  "Cover Pages",
  "Declarations",
  "E-mail Conversation",
  "Fax Sheets",
  "General Information/Article",
  "Insurance Details",
  "Legal Documents",
  "Medical Bills",
  "Medical Record Certification",
  "Patient's Information",
  "Permits & Releases",
  "Product Label",
  "Surveillance Report",
]);

const IMAGING = new Set([
  "CT",
  "MRI",
  "MRA",
  "X-Ray Reports",
  "Ultrasound",
  "Mammogram",
  "Echocardiogram",
  "EEG",
  "EKG",
  "EMG/Nerve Conduction Study",
  "Diagnostic Test-Others",
  "Graph Report",
  "Rhythm Strips",
  "Fetal Monitoring Strip",
]);
const THERAPY = new Set([
  "Physical Therapy Records",
  "Occupational Therapy Records",
  "Speech Therapy Records",
  "Respiratory Therapy",
  "Restorative Programs",
]);
const OPERATIVE = new Set([
  "Operative Report",
  "Procedure Report",
  "PACU Record",
  "Perfusionist Record",
]);
const RESULTS = new Set([
  "Labs",
  "Pathology Report",
  "Culture and Sensitivity Test",
  "Transfusion Record",
]);

/** Block labels a chronology entry opens with, by document kind (Build Spec §8.5). */
export function blockLabels(occurrence: string): string[] {
  if (IMAGING.has(occurrence)) return ["Indication", "Findings", "Impression"];
  if (THERAPY.has(occurrence)) return ["Subjective", "Objective", "Assessment", "Plan", "Goals"];
  if (OPERATIVE.has(occurrence))
    return [
      "Pre-operative Diagnosis",
      "Post-operative Diagnosis",
      "Procedure",
      "Findings",
      "Anesthesia",
    ];
  if (RESULTS.has(occurrence)) return ["Results"];
  return [
    "Chief Complaint",
    "History of Present Illness",
    "Physical Examination",
    "Assessment",
    "Plan",
  ];
}

export interface Visit {
  id: string; // stable: ix-<sorted entry ids>
  iso: string | null; // YYYY-MM-DD, null = unknown
  date: string; // MM/DD/YYYY or 00/00/0000
  provider: string;
  entries: IndexEntry[];
  pageRefs: number[];
}

const isoOf = (e: IndexEntry) =>
  e.dateUnknown || !e.date ? null : e.date.toISOString().slice(0, 10);
const title = (e: IndexEntry) => e.occurrenceDetail?.trim() || e.occurrence;

/** Clinical index rows grouped into visits, oldest first (unknown dates last). */
export function visitsFromIndex(entries: IndexEntry[]): Visit[] {
  const clinical = entries.filter(
    (e) => e.focus && !e.duplicateOf && !NON_CLINICAL.has(e.occurrence),
  );
  const groups = new Map<string, IndexEntry[]>();
  for (const e of clinical) {
    // Unknown dates never merge — each stays its own row.
    const key = isoOf(e) ? `${isoOf(e)}|${e.provider.trim().toLowerCase()}` : `?|${e.id}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const visits = [...groups.values()].map((list): Visit => {
    list.sort((a, b) => (a.pageRefs[0] ?? 0) - (b.pageRefs[0] ?? 0));
    const iso = isoOf(list[0]);
    return {
      id: `ix-${list
        .map((e) => e.id)
        .sort()
        .join("-")}`,
      iso,
      date: iso ? formatUsDate(iso) : "00/00/0000",
      provider: list[0].provider,
      entries: list,
      pageRefs: [...new Set(list.flatMap((e) => e.pageRefs))].sort((a, b) => a - b),
    };
  });
  return visits.sort(
    (a, b) =>
      (a.iso ?? "9999-99-99").localeCompare(b.iso ?? "9999-99-99") ||
      (a.pageRefs[0] ?? 0) - (b.pageRefs[0] ?? 0),
  );
}

/** MEDICAL EVENTS cell skeleton: visit title, then empty labelled blocks. */
export function eventsSkeleton(v: Visit): string {
  return v.entries
    .map((e) => [`${title(e)}:`, ...blockLabels(e.occurrence).map((l) => `${l}:\n`)].join("\n"))
    .join("\n\n");
}

// ------------------------------------------------------------- helpers

const rowDateIso = (r: Row, key = "date") => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(r.cells[key] ?? "");
  return m && m[3] !== "0000"
    ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`
    : "9999-99-99";
};
const byDate =
  (key = "date") =>
  (a: Row, b: Row) =>
    rowDateIso(a, key).localeCompare(rowDateIso(b, key)) ||
    (a.pageRefs[0] ?? 0) - (b.pageRefs[0] ?? 0);

/** Adds rows whose id isn't present yet, then keeps the table in date order. */
function mergeRows(table: TableSection, incoming: Row[], sortKey = "date") {
  const have = new Set(table.rows.map((r) => r.id));
  const added = incoming.filter((r) => !have.has(r.id));
  table.rows = [...table.rows, ...added].sort(byDate(sortKey));
  return added.length;
}

export interface PrefillContext {
  dateOfInjury: string | null; // ISO
  eventLabel: string; // "Motor Vehicle Accident"
  chronologyFocus?: "POST_INJURY" | "PRIOR_AND_POST";
  coderName: (id: string | null) => string;
  /** Narrative Summary wording ("Mr. Rangaves", age, his/her). */
  patient?: { name: string; sex: "M" | "F" | "X" | null; dob: string | null };
  todayIso?: string;
}

export interface PrefillResult {
  content: DeliverableContent;
  added: number;
  skippedPrior: number;
}

/** Fills a deliverable's template rows from the index. Never edits existing rows. */
export function prefillFromIndex(
  original: DeliverableContent,
  entries: IndexEntry[],
  ctx: PrefillContext,
): PrefillResult {
  const content: DeliverableContent = structuredClone(original);
  const doi = ctx.dateOfInjury?.slice(0, 10) ?? null;
  const visits = visitsFromIndex(entries);
  const isPrior = (v: Visit) => !!doi && !!v.iso && v.iso < doi;
  const table = (id?: string) =>
    content.sections.find((s): s is TableSection => s.kind === "table" && (!id || s.id === id));
  let added = 0;
  let skippedPrior = 0;

  switch (content.service) {
    case "MC": {
      const t = table("detailed");
      if (!t) break;
      const withPrior = ctx.chronologyFocus === "PRIOR_AND_POST";
      const toRow = (v: Visit): Row => ({
        id: v.id,
        cells: { date: v.date, facility: v.provider, events: eventsSkeleton(v) },
        pageRefs: v.pageRefs,
      });
      // Split current rows into the prior / post sections by their banners.
      const isPriorBanner = (r: Row) => /prior/i.test(r.banner ?? "");
      let priorBanner = t.rows.find(isPriorBanner);
      let postBanner = t.rows.find((r) => r.banner !== undefined && !isPriorBanner(r));
      const priorRows: Row[] = [];
      const postRows: Row[] = [];
      let section: "prior" | "post" = "post";
      for (const r of t.rows) {
        if (r.banner !== undefined) {
          section = isPriorBanner(r) ? "prior" : "post";
          continue;
        }
        (section === "prior" ? priorRows : postRows).push(r);
      }
      const have = new Set([...priorRows, ...postRows].map((r) => r.id));
      for (const v of visits) {
        if (have.has(v.id)) continue;
        if (isPrior(v)) {
          if (!withPrior) {
            skippedPrior++;
            continue;
          }
          priorRows.push(toRow(v));
        } else postRows.push(toRow(v));
        added++;
      }
      const doiUs = doi ? formatUsDate(doi) : "";
      if (priorRows.length && !priorBanner)
        priorBanner = {
          id: "ix-banner-prior",
          cells: {},
          pageRefs: [],
          banner: "Summary of prior injury records",
        };
      if (!postBanner)
        postBanner = {
          id: "ix-banner-post",
          cells: {},
          pageRefs: [],
          banner: `Summary of post ${ctx.eventLabel}${doiUs ? `\nDate of injury: ${doiUs}` : ""}`,
        };
      t.rows = [
        ...(priorBanner ? [priorBanner, ...priorRows.sort(byDate())] : []),
        postBanner,
        ...postRows.sort(byDate()),
      ];
      break;
    }

    case "NS": {
      added = prefillNarrative(content, visits, ctx);
      break;
    }

    case "IME":
    case "MO":
    case "AT":
    case "EXH": {
      const r = PROSE_FILL[content.service](content, visits, entries, ctx);
      added = r.added;
      skippedPrior = r.skippedPrior;
      break;
    }

    case "DL": {
      const r = prefillDemand(content, visits, entries, ctx);
      added = r.added;
      skippedPrior = r.skippedPrior;
      break;
    }

    case "IDX": {
      // The Indexing deliverable mirrors the index itself, in MMR order.
      const t = table("index");
      if (!t) break;
      const rows = [...entries]
        .sort((a, b) => (a.pageRefs[0] ?? 0) - (b.pageRefs[0] ?? 0))
        .map((e): Row => ({
          id: `ix-${e.id}`,
          pageRefs: e.pageRefs,
          cells: {
            date: e.dateUnknown || !e.date ? "00/00/0000" : formatUsDate(e.date),
            provider: e.provider,
            occurrence: e.occurrenceDetail
              ? `${e.occurrence} — ${e.occurrenceDetail}`
              : e.occurrence,
            pageCount: String(e.pageCount),
            focus: e.focus ? "F" : "NF",
            commentsHW: e.handwritten ?? "",
            commentsDuplicate: e.duplicateOf ? `Duplicate of ${e.duplicateOf}` : "",
            generalComments: e.generalComment ?? "",
            codedBy: ctx.coderName(e.codedById),
          },
        }));
      const have = new Set(t.rows.map((r) => r.id));
      added = rows.filter((r) => !have.has(r.id)).length;
      // Index rows are owned by the index: refresh them, keep any manual rows.
      t.rows = [...t.rows.filter((r) => !r.id.startsWith("ix-")), ...rows].sort(
        (a, b) => (a.pageRefs[0] ?? 0) - (b.pageRefs[0] ?? 0),
      );
      break;
    }

    case "LOI":
    case "PAIN": {
      const t = table();
      if (!t) break;
      const rows = visits
        .filter((v) => !isPrior(v))
        .map((v): Row => ({ id: v.id, cells: { date: v.date }, pageRefs: v.pageRefs }));
      skippedPrior = visits.length - rows.length;
      added = mergeRows(t, rows);
      break;
    }

    case "PRE": {
      const t = table();
      if (!t) break;
      const rows = visits
        .filter(isPrior)
        .map((v): Row => ({ id: v.id, cells: { date: v.date }, pageRefs: v.pageRefs }));
      added = mergeRows(t, rows);
      break;
    }

    case "TC": {
      const t = table();
      if (!t) break;
      added = mergeRows(
        t,
        visits.map((v): Row => ({ id: v.id, cells: { date: v.date }, pageRefs: v.pageRefs })),
      );
      break;
    }

    case "RAD": {
      const t = table();
      if (!t) break;
      const rows = visits.flatMap((v) =>
        v.entries
          .filter((e) => IMAGING.has(e.occurrence))
          .map((e): Row => ({
            id: `ix-${e.id}`,
            cells: { date: v.date, findings: `${title(e)}: ` },
            pageRefs: e.pageRefs,
          })),
      );
      added = mergeRows(t, rows);
      break;
    }

    case "PL": {
      const t = table();
      if (!t) break;
      const byProvider = new Map<string, Visit[]>();
      for (const v of visits) {
        const k = v.provider.trim().toLowerCase();
        byProvider.set(k, [...(byProvider.get(k) ?? []), v]);
      }
      const rows = [...byProvider.values()].map((list): Row => {
        const dated = list.filter((v) => v.iso);
        const first = dated[0]?.date ?? "00/00/0000";
        const last = dated[dated.length - 1]?.date ?? first;
        return {
          id: `ix-pl-${list[0].provider
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 40)}`,
          cells: {
            dateRange: first === last ? first : `${first}-${last}`,
            visits: String(list.length),
            provider: list[0].provider,
          },
          pageRefs: [...new Set(list.flatMap((v) => v.pageRefs))].sort((a, b) => a - b),
        };
      });
      // Provider List is sorted by first visit (the date range starts with it).
      added = mergeRows(
        t,
        rows.map((r) => ({ ...r, cells: { ...r.cells, date: r.cells.dateRange.slice(0, 10) } })),
      );
      t.rows = t.rows.map((r) => {
        const { date: _d, ...cells } = r.cells;
        void _d;
        return { ...r, cells };
      });
      break;
    }
  }
  return { content, added, skippedPrior };
}

type ParaSection = Extract<Section, { kind: "paragraphs" }>;

/**
 * Narrative Summary: the history paragraph, then one "On <date>, Mr. X …"
 * paragraph per visit — prior visits under Prior Medical Records, the rest
 * under the post-injury banner — each carrying its PDF REF. Only adds.
 */
function prefillNarrative(content: DeliverableContent, visits: Visit[], ctx: PrefillContext) {
  const doi = ctx.dateOfInjury?.slice(0, 10) ?? null;
  const person: NarrativePerson = {
    patientName: ctx.patient?.name || content.patient,
    patientSex: ctx.patient?.sex ?? null,
    patientDob: ctx.patient?.dob ?? null,
    dateOfInjury: ctx.dateOfInjury,
    eventLabel: ctx.eventLabel,
  };
  const find = (id: string) =>
    content.sections.find((s): s is ParaSection => s.kind === "paragraphs" && s.id === id);
  // Drafts made before the history section existed get it added in front.
  let history = find("history");
  if (!history) {
    history = { id: "history", kind: "paragraphs", title: "Prior Medical Records", items: [] };
    const prior = find("prior");
    if (prior) prior.title = "";
    content.sections.unshift(history);
  }
  const prior = find("prior");
  const post = find("post");
  if (!prior || !post) return 0;

  let added = 0;
  if (!history.items.length) {
    history.items.push({
      id: "ix-ns-history",
      text: historyOpener(person, ctx.todayIso ?? new Date().toISOString()),
      pageRefs: [],
    });
    added++;
  }
  const have = new Set([...history.items, ...prior.items, ...post.items].map((p) => p.id));
  const seen = new Set<string>();
  const toPrior: { para: Para; iso: string | null }[] = [];
  const toPost: { para: Para; iso: string | null }[] = [];
  for (const v of visits) {
    const key = v.provider.trim().toLowerCase();
    const before = seen.has(key);
    seen.add(key);
    if (have.has(v.id)) continue;
    const para: Para = { id: v.id, text: visitOpener(v, person, before), pageRefs: v.pageRefs };
    (doi && v.iso && v.iso < doi ? toPrior : toPost).push({ para, iso: v.iso });
    added++;
  }
  prior.items = insertByDate(prior.items, toPrior);
  post.items = insertByDate(post.items, toPost);
  return added;
}

const slug = (t: string) =>
  t
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40);

/** Brings a demand letter drafted on an older template up to the firm's layout. */
function upgradeDemand(content: DeliverableContent) {
  const i = content.sections.findIndex((s) => s.id === "future");
  if (i >= 0 && !content.sections.some((s) => s.id === "futureText")) {
    content.sections.splice(i, 0, { ...DL_FUTURE_SECTION, items: [] });
    const fut = content.sections[i + 1];
    if (fut.kind === "table") fut.title = "Future medical expense estimates";
  }
  const c = content.sections.find((s) => s.id === "conclusion");
  if (c?.kind === "static" && c.text.startsWith("In an effort to resolve")) c.text = DL_CONCLUSION;
}

/**
 * Demand letter from the index: the Facts and Liability opener (citing the
 * police report), one "On <date>, Ms. X presented to <provider> (Exhibit N)…"
 * paragraph per post-injury visit, the Table of Exhibits (providers in order
 * of first visit, then Medical Expenses) and one Medical Expenses row per
 * billing provider. Amounts, injuries and every human input stay blank.
 */
function prefillDemand(
  content: DeliverableContent,
  visits: Visit[],
  entries: IndexEntry[],
  ctx: PrefillContext,
) {
  upgradeDemand(content);
  const doi = ctx.dateOfInjury?.slice(0, 10) ?? null;
  const person: NarrativePerson = {
    patientName: ctx.patient?.name || content.patient,
    patientSex: ctx.patient?.sex ?? null,
    patientDob: ctx.patient?.dob ?? null,
    dateOfInjury: ctx.dateOfInjury,
    eventLabel: ctx.eventLabel,
  };
  const para = (id: string) =>
    content.sections.find((s): s is ParaSection => s.kind === "paragraphs" && s.id === id);
  const tbl = (id: string) =>
    content.sections.find((s): s is TableSection => s.kind === "table" && s.id === id);
  const facts = para("facts");
  const treatment = para("treatment");
  const exhibits = tbl("exhibits");
  const expenses = tbl("expenses");
  if (!facts || !treatment || !exhibits) return { added: 0, skippedPrior: 0 };

  let added = 0;
  const isPrior = (v: Visit) => !!doi && !!v.iso && v.iso < doi;
  const accident = visits.filter((v) => v.entries.some((e) => isAccidentRecord(e.occurrence)));
  if (!facts.items.length) {
    facts.items.push({
      id: "ix-dl-facts",
      text: factsOpener(person),
      pageRefs: [...new Set(accident.flatMap((v) => v.pageRefs))].sort((a, b) => a - b),
    });
    added++;
  }

  // Exhibits: existing rows keep their numbers; new providers go before
  // the closing "Medical Expenses" exhibit.
  const billsRow = (): Row => ({
    id: "ix-ex-bills",
    cells: { label: "Medical Expenses" },
    pageRefs: [],
  });
  const isBills = (r: Row) =>
    r.id === "ix-ex-bills" || /^medical expenses$/i.test(r.cells.label ?? "");
  const exhibitNo = new Map<string, number>();
  const refreshNumbers = () => {
    exhibitNo.clear();
    exhibits.rows
      .filter((r) => !r.banner)
      .forEach((r, i) => exhibitNo.set((r.cells.label ?? "").trim().toLowerCase(), i + 1));
  };
  const addExhibit = (label: string) => {
    const at = exhibits.rows.findIndex(isBills);
    const row: Row = { id: `ix-ex-${slug(label)}`, cells: { label }, pageRefs: [] };
    if (at < 0) exhibits.rows.push(row);
    else exhibits.rows.splice(at, 0, row);
    refreshNumbers();
  };
  refreshNumbers();

  const treated = visits.filter(
    (v) => !isPrior(v) && !v.entries.every((e) => isAccidentRecord(e.occurrence)),
  );
  const skippedPrior = visits.filter(isPrior).length;
  const have = new Set(treatment.items.map((p) => p.id));
  const seen = new Set<string>();
  const incoming: { para: Para; iso: string | null }[] = [];
  for (const v of treated) {
    const prov = v.provider.trim();
    const key = prov.toLowerCase();
    const first = !seen.has(key);
    seen.add(key);
    if (prov && !exhibitNo.has(key)) {
      addExhibit(prov);
      added++;
    }
    if (have.has(v.id)) continue;
    let text = visitOpener(v, person, !first);
    const n = exhibitNo.get(key);
    // The first visit to each provider cites its exhibit, as in the reference.
    if (first && n && prov) text = text.replace(prov, `${prov} (Exhibit ${n})`);
    incoming.push({ para: { id: v.id, text, pageRefs: v.pageRefs }, iso: v.iso });
    added++;
  }
  treatment.items = insertByDate(treatment.items, incoming);
  if (!exhibits.rows.some(isBills)) exhibits.rows.push(billsRow());

  // One Medical Expenses row per billing provider; the amount is typed from the bill.
  if (expenses) {
    const bills = entries.filter((e) => e.occurrence === "Medical Bills" && !e.duplicateOf);
    const byProvider = new Map<string, IndexEntry[]>();
    for (const e of bills) {
      const k = e.provider.trim().toLowerCase();
      if (k) byProvider.set(k, [...(byProvider.get(k) ?? []), e]);
    }
    const haveRow = new Set(expenses.rows.map((r) => r.id));
    for (const list of byProvider.values()) {
      const id = `ix-bill-${slug(list[0].provider)}`;
      if (haveRow.has(id)) continue;
      expenses.rows.push({
        id,
        cells: { provider: list[0].provider.trim(), amount: "" },
        pageRefs: [...new Set(list.flatMap((e) => e.pageRefs))].sort((a, b) => a - b),
      });
      added++;
    }
  }
  return { added, skippedPrior };
}

// ------------------------------------------- IME, opinion, timeline, exhibits

type Fill = (
  content: DeliverableContent,
  visits: Visit[],
  entries: IndexEntry[],
  ctx: PrefillContext,
) => { added: number; skippedPrior: number };

const personOf = (content: DeliverableContent, ctx: PrefillContext): NarrativePerson => ({
  patientName: ctx.patient?.name || content.patient,
  patientSex: ctx.patient?.sex ?? null,
  patientDob: ctx.patient?.dob ?? null,
  dateOfInjury: ctx.dateOfInjury,
  eventLabel: ctx.eventLabel,
});

const sideOf = (ctx: PrefillContext) => {
  const doi = ctx.dateOfInjury?.slice(0, 10) ?? null;
  return (v: Visit) => !!doi && !!v.iso && v.iso < doi;
};

const isAccidentVisit = (v: Visit) => v.entries.every((e) => isAccidentRecord(e.occurrence));

const findPara = (c: DeliverableContent, id: string) =>
  c.sections.find((s): s is ParaSection => s.kind === "paragraphs" && s.id === id);
const findList = (c: DeliverableContent, id: string) =>
  c.sections.find((s): s is Extract<Section, { kind: "list" }> => s.kind === "list" && s.id === id);
const findTable = (c: DeliverableContent, id?: string) =>
  c.sections.find((s): s is TableSection => s.kind === "table" && (!id || s.id === id));

/** Adds visit-opener paragraphs (date order) for visits not yet present. */
function addVisitParas(sec: ParaSection, visits: Visit[], person: NarrativePerson, all: Visit[]) {
  const have = new Set(sec.items.map((p) => p.id));
  const seenBefore = new Map<string, number>();
  all.forEach((v, i) => {
    const k = v.provider.trim().toLowerCase();
    if (!seenBefore.has(k)) seenBefore.set(k, i);
  });
  const incoming = visits
    .filter((v) => !have.has(v.id))
    .map((v) => ({
      para: {
        id: v.id,
        text: visitOpener(
          v,
          person,
          seenBefore.get(v.provider.trim().toLowerCase())! < all.indexOf(v),
        ),
        pageRefs: v.pageRefs,
      },
      iso: v.iso,
    }));
  sec.items = insertByDate(sec.items, incoming);
  return incoming.length;
}

/** "Chiropractic records from X from …, until …" lines, one per provider and record kind. */
function recordLines(visits: Visit[]) {
  const groups = new Map<
    string,
    { kind: string; provider: string; isos: (string | null)[]; first: string }
  >();
  for (const v of visits)
    for (const e of v.entries) {
      const kind = recordKind(e);
      const key = `${v.provider.trim().toLowerCase()}|${kind.toLowerCase()}`;
      const g = groups.get(key) ?? { kind, provider: v.provider, isos: [], first: v.iso ?? "9999" };
      g.isos.push(v.iso);
      groups.set(key, g);
    }
  return [...groups.entries()]
    .sort((a, b) => a[1].first.localeCompare(b[1].first))
    .map(([key, g]) => ({
      id: `ix-rec-${slug(key)}`,
      text: recordLine(g.kind, g.provider, g.isos),
    }));
}

/** IME: history opener, pre/post-injury record lists, record review, diagnostic studies. */
const fillIme: Fill = (content, visits, _entries, ctx) => {
  // Drafts made before the history block existed get it after the record lists.
  if (!content.sections.some((s) => s.id === "background")) {
    const at = content.sections.findIndex((s) => s.id === "postInjury");
    content.sections.splice(
      at < 0 ? content.sections.length : at + 1,
      0,
      ...IME_BACKGROUND_SECTIONS(),
    );
  }
  const person = personOf(content, ctx);
  const isPrior = sideOf(ctx);
  const clinical = visits.filter((v) => !isAccidentVisit(v));
  let added = 0;

  const history = findPara(content, "history");
  if (history && !history.items.length) {
    const on = ctx.dateOfInjury ? `On ${formatLongDate(ctx.dateOfInjury)}, ` : "";
    history.items.push({
      id: "ix-ime-history",
      text: `History: ${on}${salutation(person)} reported that ___.`,
      pageRefs: [],
    });
    added++;
  }
  for (const [id, list] of [
    ["preInjury", clinical.filter(isPrior)],
    ["postInjury", clinical.filter((v) => !isPrior(v))],
  ] as const) {
    const sec = findList(content, id);
    if (!sec) continue;
    const have = new Set(sec.items.map((p) => p.id));
    for (const line of recordLines(list))
      if (!have.has(line.id)) {
        sec.items.push({ id: line.id, text: line.text, pageRefs: [] });
        added++;
      }
  }
  const post = clinical.filter((v) => !isPrior(v));
  const isStudy = (v: Visit) => v.entries.every((e) => isStudyRecord(e.occurrence));
  const review = findPara(content, "review");
  if (review)
    added += addVisitParas(
      review,
      post.filter((v) => !isStudy(v)),
      person,
      visits,
    );
  const studies = findPara(content, "studies");
  if (studies) added += addVisitParas(studies, post.filter(isStudy), person, visits);
  return { added, skippedPrior: 0 };
};

/** Expert Opinion: "Mr. X a 27-year-old man with previous diagnosis of ___." then one paragraph per visit. */
const fillOpinion: Fill = (content, visits, _entries, ctx) => {
  const summary = findPara(content, "summary");
  if (!summary) return { added: 0, skippedPrior: 0 };
  const person = personOf(content, ctx);
  let added = 0;
  if (!summary.items.length) {
    const at = ctx.dateOfInjury ?? ctx.todayIso ?? new Date().toISOString();
    const age = person.patientDob ? ageOn(person.patientDob, at) : null;
    const noun =
      person.patientSex === "M" ? "man" : person.patientSex === "F" ? "woman" : "patient";
    summary.items.push({
      id: "ix-mo-intro",
      text: `${salutation(person)}${age !== null && age >= 0 ? ` a ${age}-year-old ${noun}` : ""} with previous diagnosis of ___.`,
      pageRefs: [],
    });
    added++;
  }
  added += addVisitParas(
    summary,
    visits.filter((v) => !isAccidentVisit(v)),
    person,
    visits,
  );
  return { added, skippedPrior: 0 };
};

/**
 * Accident Timeline from the post-injury visits (the accident report first).
 * Phased: one row per visit — the producer names the phases. Graphic: one box
 * per provider with its date range, as in the reference.
 */
const fillTimeline: Fill = (content, visits, _entries, ctx) => {
  const t = findTable(content, "timeline");
  if (!t) return { added: 0, skippedPrior: 0 };
  const isPrior = sideOf(ctx);
  const post = visits.filter((v) => !isPrior(v));
  const header = content.sections.find((s) => s.id === "header");
  const graphic =
    header?.kind === "fields" && header.fields.find((f) => f.key === "layout")?.value === "GRAPHIC";
  const rows: Row[] = [];
  if (graphic) {
    const byProvider = new Map<string, Visit[]>();
    for (const v of post) {
      const k = v.provider.trim().toLowerCase();
      byProvider.set(k, [...(byProvider.get(k) ?? []), v]);
    }
    for (const list of byProvider.values()) {
      const dated = list.filter((v) => v.iso);
      const first = dated[0]?.date ?? "00/00/0000";
      const last = dated[dated.length - 1]?.date ?? first;
      rows.push({
        id: `ix-at-${slug(list[0].provider)}`,
        cells: {
          phase: "",
          date: first === last ? first : `${first}–${last}`,
          encounter: encounterLabel(list[0].entries[0]),
          provider: list[0].provider.trim(),
          facility: "",
          summary: "",
        },
        pageRefs: [...new Set(list.flatMap((v) => v.pageRefs))].sort((a, b) => a - b),
      });
    }
  } else {
    for (const v of post)
      rows.push({
        id: v.id,
        cells: {
          phase: "",
          date: v.date,
          encounter: encounterLabel(
            [...v.entries].sort(
              (a, b) =>
                Number(isAccidentRecord(b.occurrence)) - Number(isAccidentRecord(a.occurrence)),
            )[0],
          ),
          provider: v.provider.trim(),
          facility: "",
          summary: "",
        },
        pageRefs: v.pageRefs,
      });
  }
  return { added: mergeRows(t, rows), skippedPrior: visits.length - post.length };
};

/**
 * Exhibits: one per treating provider (post-injury, in order of first visit)
 * carrying all of that provider's MMR pages, then "Medical Expenses" with the
 * bill pages — the same order the demand letter cites.
 */
const fillExhibits: Fill = (content, visits, entries, ctx) => {
  const t = findTable(content, "exhibits");
  if (!t) return { added: 0, skippedPrior: 0 };
  const isPrior = sideOf(ctx);
  const treated = visits.filter((v) => !isPrior(v) && !isAccidentVisit(v));
  const byProvider = new Map<string, { label: string; pages: Set<number> }>();
  for (const v of treated) {
    const k = v.provider.trim().toLowerCase();
    if (!k) continue;
    const g = byProvider.get(k) ?? { label: v.provider.trim(), pages: new Set<number>() };
    v.pageRefs.forEach((p) => g.pages.add(p));
    byProvider.set(k, g);
  }
  const isBills = (r: Row) => /^medical expenses$/i.test((r.cells.label ?? "").trim());
  const have = new Set(t.rows.map((r) => (r.cells.label ?? "").trim().toLowerCase()));
  let added = 0;
  for (const g of byProvider.values()) {
    if (have.has(g.label.toLowerCase())) continue;
    const row: Row = {
      id: `ix-ex-${slug(g.label)}`,
      cells: { label: g.label },
      pageRefs: [...g.pages].sort((a, b) => a - b),
    };
    const at = t.rows.findIndex(isBills);
    if (at < 0) t.rows.push(row);
    else t.rows.splice(at, 0, row);
    added++;
  }
  const billPages = entries
    .filter((e) => e.occurrence === "Medical Bills" && !e.duplicateOf)
    .flatMap((e) => e.pageRefs);
  if (billPages.length && !t.rows.some(isBills)) {
    t.rows.push({
      id: "ix-ex-bills",
      cells: { label: "Medical Expenses" },
      pageRefs: [...new Set(billPages)].sort((a, b) => a - b),
    });
    added++;
  }
  return { added, skippedPrior: visits.filter(isPrior).length };
};

const PROSE_FILL: Record<string, Fill> = {
  IME: fillIme,
  MO: fillOpinion,
  AT: fillTimeline,
  EXH: fillExhibits,
};
