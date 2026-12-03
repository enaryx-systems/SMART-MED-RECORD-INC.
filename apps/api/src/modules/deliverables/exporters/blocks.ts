import type { Seg } from "./render-model";

// Page-layout blocks for the letter-style deliverables (Demand Letter, IME,
// Expert Opinion, Accident Timeline). Each service builds a list of blocks
// from its content; html.ts and docx.ts draw them, so the Word view, PDF
// and Word download always agree.

export type Block =
  /** Centred, bold, underlined section heading. `red`: left, red (Expert Opinion labels); `highlight`: yellow, italic. */
  | { t: "heading"; text: string; style?: "red" | "highlight" }
  | { t: "date"; text: string }
  /** Unindented line(s); `tight` drops the space after. */
  | { t: "plain"; segs: Seg[]; tight?: boolean }
  /** Justified paragraph, half-inch first-line indent unless `indent: false`. */
  | { t: "para"; segs: Seg[]; comment?: string; indent?: boolean }
  /** Centred line(s) — Accident Timeline phase headings and summaries. */
  | { t: "center"; segs: Seg[] }
  /** Bold "label : value" rows in a borderless block. */
  | { t: "kv"; rows: { label: string; value: string; underline?: boolean; gapBefore?: boolean }[] }
  /** Bullets: bold and indented (demand injuries) or plain (record lists, MD points). */
  | { t: "bullets"; items: string[]; plain?: boolean }
  | { t: "signoff"; text: string }
  | { t: "pagebreak" }
  /** Accident Timeline (graphic): a rounded box with a bold italic title. */
  | { t: "box"; title: string; segs: Seg[] }
  /** Down arrow between timeline entries; `blue` in the phased layout. */
  | { t: "arrow"; blue?: boolean }
  /** Cover page: big centred title, name/DOB lower right, then a page break. */
  | { t: "cover"; title: string; lines: string[] };

/** "Label: value" with the label in bold. */
export const labelled = (label: string, value: string): Seg[] => [
  { text: `${label}:`, bold: true },
  { text: value.trim() ? ` ${value.trim()}` : "" },
];
