import type { IndexEntry, ServiceCode } from "@prisma/client";
import { formatUsDate } from "../workflow/formatting";
import type { DeliverableContent, Row, TableSection } from "./content";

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
