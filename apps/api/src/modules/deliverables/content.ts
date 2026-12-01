import { z } from "zod";

// Every deliverable is a structured document: an ordered list of sections
// whose *structure* (ids, kinds, columns, fixed text) comes from the service
// template and is locked, and whose *values* (paragraphs, rows, field values)
// are edited by staff. Exports (XLSX/DOCX/PDF) and the portal viewer all
// render this one shape, so the formats never disagree (Build Spec §10).

const MAX_TEXT = 50_000;
const id = z.string().min(1).max(64);
const text = z.string().max(MAX_TEXT);
const pageRefs = z.array(z.number().int().positive().max(1_000_000)).max(2000);

export const paraSchema = z.object({
  id,
  text,
  pageRefs: pageRefs.default([]),
  /** Reviewer comment, exported in red italics as "*Comments: …". */
  comment: z.string().max(5000).optional(),
  verified: z.boolean().optional(),
});

export const rowSchema = z.object({
  id,
  cells: z.record(z.string().max(64), text),
  pageRefs: pageRefs.default([]),
  /** Full-width banner row ("Summary of post MVA…", "Examination by…"). */
  banner: z.string().max(500).optional(),
  comment: z.string().max(5000).optional(),
  verified: z.boolean().optional(),
});

export const columnSchema = z.object({
  key: z.string().max(64),
  header: z.string().max(200),
  /** Relative width (Excel character units). */
  width: z.number().positive().max(200).optional(),
  type: z.enum(["text", "multiline", "date", "money", "number"]).optional(),
  /** Column holds a human-only value the AI must never fill. */
  humanInput: z.boolean().optional(),
});

export const fieldSchema = z.object({
  key: z.string().max(64),
  label: z.string().max(200),
  value: text,
  multiline: z.boolean().optional(),
  /** Human-only input (damages, policy limits, physician findings…). */
  humanInput: z.boolean().optional(),
  /** Human input deliberately left blank (Build Spec §8.12). */
  blankOk: z.boolean().optional(),
});

export const sectionSchema = z.discriminatedUnion("kind", [
  z.object({ id, kind: z.literal("static"), title: z.string().max(200).optional(), text }),
  z.object({
    id,
    kind: z.literal("paragraphs"),
    title: z.string().max(200),
    items: z.array(paraSchema).max(5000),
    /** Every paragraph must cite a page (chronology-family prose). */
    requirePdfRef: z.boolean().optional(),
    /** How a paragraph's PDF REF is written: "(PDF REF: n)" or "(Pdf Ref: n)". */
    refLabel: z.string().max(40).optional(),
  }),
  z.object({
    id,
    kind: z.literal("list"),
    title: z.string().max(200),
    items: z.array(paraSchema).max(5000),
    humanInput: z.boolean().optional(),
  }),
  z.object({
    id,
    kind: z.literal("fields"),
    title: z.string().max(200).optional(),
    fields: z.array(fieldSchema).max(200),
  }),
  z.object({
    id,
    kind: z.literal("table"),
    title: z.string().max(200).optional(),
    columns: z.array(columnSchema).min(1).max(20),
    rows: z.array(rowSchema).max(10_000),
    /** Header of the PDF REF column, or null for tables without one. */
    pdfRefHeader: z.string().max(60).nullable(),
    /** Prefix rows with S.NO (tabular extracts). */
    serial: z.boolean().optional(),
    /** Fixed rows (e.g. Injury Report labels): rows can't be added/removed. */
    fixedRows: z.boolean().optional(),
  }),
]);

export const contentSchema = z.object({
  /** Template revision, so old content can be migrated if a template changes. */
  schema: z.literal(1),
  service: z.string(),
  title: z.string().max(300),
  /** Patient name as rendered in titles/headers (checked by QA). */
  patient: z.string().max(300),
  confidential: z.boolean().optional(),
  sections: z.array(sectionSchema).max(100),
});

export type Para = z.infer<typeof paraSchema>;
export type Row = z.infer<typeof rowSchema>;
export type Column = z.infer<typeof columnSchema>;
export type Field = z.infer<typeof fieldSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type DeliverableContent = z.infer<typeof contentSchema>;
export type TableSection = Extract<Section, { kind: "table" }>;

/**
 * Applies an edited document onto the stored one, keeping the template's
 * structure: section order/kinds/ids, table columns, fixed text and fixed
 * rows come from `stored`; only values come from `edited`.
 */
export function mergeEditable(
  stored: DeliverableContent,
  edited: DeliverableContent,
): DeliverableContent {
  const byId = new Map(edited.sections.map((s) => [s.id, s]));
  const sections = stored.sections.map((orig): Section => {
    const next = byId.get(orig.id);
    if (!next || next.kind !== orig.kind) return orig;
    switch (orig.kind) {
      case "static":
        return orig;
      case "paragraphs":
      case "list":
        return { ...orig, items: (next as typeof orig).items };
      case "fields": {
        const vals = new Map((next as typeof orig).fields.map((f) => [f.key, f]));
        return {
          ...orig,
          fields: orig.fields.map((f) => {
            const v = vals.get(f.key);
            return v ? { ...f, value: v.value, blankOk: v.blankOk } : f;
          }),
        };
      }
      case "table": {
        const nextRows = (next as typeof orig).rows;
        const keys = new Set(orig.columns.map((c) => c.key));
        const clean = (r: Row): Row => ({
          ...r,
          cells: Object.fromEntries(Object.entries(r.cells).filter(([k]) => keys.has(k))),
        });
        if (orig.fixedRows) {
          const vals = new Map(nextRows.map((r) => [r.id, r]));
          return {
            ...orig,
            rows: orig.rows.map((r) => {
              const v = vals.get(r.id);
              // Fixed rows keep their label column (first column) from the template.
              const label = orig.columns[0].key;
              return v ? clean({ ...v, cells: { ...v.cells, [label]: r.cells[label] ?? "" } }) : r;
            }),
          };
        }
        return { ...orig, rows: nextRows.map(clean) };
      }
    }
  });
  return { ...stored, sections };
}

/** True when any section carries real (non-template) content. */
export function hasContent(content: DeliverableContent): boolean {
  return content.sections.some((s) => {
    switch (s.kind) {
      case "paragraphs":
      case "list":
        return s.items.some((p) => p.text.trim());
      case "fields":
        return s.fields.some((f) => !f.humanInput && f.value.trim());
      case "table":
        return s.fixedRows
          ? s.rows.some((r) =>
              Object.entries(r.cells).some(([k, v]) => k !== s.columns[0].key && v.trim()),
            )
          : s.rows.some((r) => !r.banner && Object.values(r.cells).some((v) => v.trim()));
      default:
        return false;
    }
  });
}

let counter = 0;
/** Short, collision-resistant id for rows/paragraphs created server-side. */
export function newId(prefix = "r"): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
