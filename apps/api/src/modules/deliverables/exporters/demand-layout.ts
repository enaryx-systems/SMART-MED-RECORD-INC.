import type { DeliverableContent, Para, Section } from "../content";
import type { Block } from "./blocks";
import { formatMoney, parseMoney } from "../../workflow/formatting";
import {
  cellText,
  columnTotal,
  demandDamages,
  fieldsOf,
  proseRef,
  staticText,
  type CaseHeader,
  type Seg,
} from "./render-model";

// The firm's Settlement Demand layout (reference: "Demand Letter - Billie Jo
// Gaipo") as a list of blocks. The HTML/PDF and Word renderers both draw these
// blocks, so the two formats always say and emphasise the same things:
// underlined bold headings, a bold "label : value" caption, bold demand
// sentences, "(Exhibit N)" in bold, itemised bills with the last amount
// underlined and a total, damages, the conclusion, and the Table of Exhibits
// on its own page.

export type DemandBlock = Block;

const BLANK = "________";

/** Splits text on `re` (a /g literal), giving each match `style`. */
function mark(segs: Seg[], re: RegExp, style: Omit<Seg, "text">): Seg[] {
  return segs.flatMap((g) => {
    const out: Seg[] = [];
    let last = 0;
    re.lastIndex = 0;
    for (let m = re.exec(g.text); m && m[0]; m = re.exec(g.text)) {
      if (m.index > last) out.push({ ...g, text: g.text.slice(last, m.index) });
      out.push({ ...g, ...style, text: m[0] });
      last = m.index + m[0].length;
    }
    if (last < g.text.length) out.push({ ...g, text: g.text.slice(last) });
    return out.length ? out : [g];
  });
}

const EXHIBIT = /\(Exhibit \d+\)/g;

/** Styles text[from, to) of one plain paragraph. */
function markSpan(text: string, from: number, to: number, style: Omit<Seg, "text">): Seg[] {
  return [
    { text: text.slice(0, from) },
    { text: text.slice(from, to), ...style },
    { text: text.slice(to) },
  ].filter((g) => g.text);
}

function paraSegs(p: Para, refLabel: string): Seg[] {
  const ref = proseRef(p.pageRefs, refLabel);
  return mark([{ text: p.text.trim() + ref }], EXHIBIT, { bold: true });
}

const incident = (h?: CaseHeader) =>
  h?.event === "Motor Vehicle Accident" ? "collision" : (h?.event.toLowerCase() ?? "incident");

const range = (low: number, high: number) => `${formatMoney(low)}-${formatMoney(high)}`;

export function demandBlocks(
  content: DeliverableContent,
  header?: CaseHeader,
  today = new Date(),
): DemandBlock[] {
  const out: DemandBlock[] = [];
  const inputs = fieldsOf(content, "inputs");
  const cap = fieldsOf(content, "caption");
  const exhibits = content.sections.find((s) => s.id === "exhibits");
  const exhibitRows = exhibits?.kind === "table" ? exhibits.rows.filter((r) => !r.banner) : [];
  const billsExhibit =
    exhibitRows.findIndex((r) => /^medical expenses$/i.test((r.cells.label ?? "").trim())) + 1;
  const who = header?.salutation || content.patient;

  out.push({ t: "heading", text: "SETTLEMENT DEMAND" });
  out.push({
    t: "date",
    text: `DATE: ${today.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}`,
  });
  out.push({ t: "plain", segs: [{ text: "Addressee:", bold: true }] });
  out.push({ t: "plain", segs: [{ text: inputs.addressee?.value.trim() || "" }] });
  out.push({
    t: "kv",
    rows: ["ourClient", "yourInsured", "claimNumber", "dateOfLoss"].map((k) => ({
      label: cap[k]?.label ?? k,
      value: cap[k]?.value ?? "",
    })),
  });
  out.push({ t: "plain", segs: [{ text: `Dear ${inputs.salutation?.value.trim() || "____"}:` }] });

  const conclusionAt = content.sections.findIndex((s) => s.id === "conclusion");
  let damagesDone = false;
  const damages = () => {
    if (damagesDone) return;
    damagesDone = true;
    out.push({ t: "heading", text: "SUMMARY OF DAMAGES" });
    out.push({
      t: "kv",
      rows: demandDamages(content).map(([label, value]) => ({
        label,
        value: /^\$0\.00(-\$0\.00)?$/.test(value) ? "" : value,
      })),
    });
  };

  content.sections.forEach((s: Section, i) => {
    if (i === conclusionAt) damages();
    switch (s.kind) {
      case "fields":
        return; // inputs and caption feed the header and the merge fields
      case "static": {
        if (s.title) out.push({ t: "heading", text: s.title });
        const deadline = inputs.deadline?.value.trim() || BLANK;
        staticText(content, s)
          .split("\n\n")
          .filter((t) => t.trim())
          .forEach((text) => {
            let segs: Seg[] = [{ text }];
            if (s.id === "intro") {
              segs = mark(segs, /As particularly set forth below[^.$]*?in the amount of/g, {
                bold: true,
              });
              segs = mark(segs, /This settlement offer shall remain open[^\n]*$/g, { bold: true });
            }
            if (s.id === "conclusion") {
              // "if you tender … on or before <deadline>" in bold underline.
              const from = text.indexOf("if you tender this amount");
              const tail = `on or before ${deadline}`;
              const at = from < 0 ? -1 : text.indexOf(tail, from);
              if (at >= 0)
                segs = markSpan(text, from, at + tail.length, { bold: true, underline: true });
            }
            out.push({ t: "para", segs });
          });
        return;
      }
      case "paragraphs": {
        if (s.title) out.push({ t: "heading", text: s.title });
        s.items
          .filter((p) => p.text.trim())
          .forEach((p) =>
            out.push({ t: "para", segs: paraSegs(p, s.refLabel ?? "PDF REF"), comment: p.comment }),
          );
        return;
      }
      case "list": {
        out.push({ t: "heading", text: s.title });
        if (s.id === "injuries" && s.items.length) {
          const age =
            header?.ageAtInjury != null && header.ageAtInjury >= 0
              ? `, a ${header.ageAtInjury}-year-old ${header.sex === "F" ? "woman" : header.sex === "M" ? "man" : "person"},`
              : "";
          out.push({
            t: "para",
            segs: [
              {
                text: `As a result of the ${incident(header)}, ${who}${age} sustained the following injuries:`,
              },
            ],
          });
        }
        out.push({ t: "bullets", items: s.items.map((p) => p.text.trim()).filter(Boolean) });
        return;
      }
      case "table": {
        const rows = s.rows.filter((r) => !r.banner);
        if (s.id === "exhibits") return; // drawn last, on its own page
        if (s.id === "expenses") {
          const total = formatMoney(columnTotal(s, "amount"));
          out.push({ t: "heading", text: s.title ?? "MEDICAL EXPENSES" });
          out.push({
            t: "para",
            segs: [
              { text: "The medical expenses" },
              ...(billsExhibit ? [{ text: ` (Exhibit ${billsExhibit})`, bold: true }] : []),
              {
                text: ` for treatment of the injuries ${who} suffered because of the ${incident(header)} amounted to `,
              },
              { text: total, bold: true },
              {
                text: ". Copies of the medical bills are included in exhibits and itemized below:",
              },
            ],
          });
          if (rows.length)
            out.push({
              t: "kv",
              rows: [
                ...rows.map((r, j) => ({
                  label: r.cells.provider ?? "",
                  value: cellText("money", r.cells.amount),
                  underline: j === rows.length - 1,
                })),
                { label: "Total Medical Expenses", value: total, gapBefore: true },
              ],
            });
          return;
        }
        if (s.id === "future") {
          if (!rows.length) return;
          const cents = (v?: string) => (v ? (parseMoney(v) ?? 0) : 0);
          out.push({
            t: "kv",
            rows: [
              ...rows.map((r, j) => ({
                label: r.cells.item ?? "",
                value:
                  r.cells.low || r.cells.high ? range(cents(r.cells.low), cents(r.cells.high)) : "",
                underline: j === rows.length - 1,
              })),
              {
                label: "Total Future Medical Expenses",
                value: range(columnTotal(s, "low"), columnTotal(s, "high")),
                gapBefore: true,
              },
            ],
          });
          return;
        }
        // Any other table: label : value of its first two columns.
        if (s.title) out.push({ t: "heading", text: s.title });
        out.push({
          t: "kv",
          rows: rows.map((r) => ({
            label: r.cells[s.columns[0].key] ?? "",
            value: cellText(s.columns[1]?.type, r.cells[s.columns[1]?.key ?? ""]),
          })),
        });
        return;
      }
    }
  });
  damages();

  out.push({ t: "signoff", text: "Sincerely," });
  out.push({ t: "plain", segs: [{ text: "Enclosure" }] });
  out.push({ t: "plain", segs: [{ text: `cc:\t${content.patient}` }] });
  if (exhibitRows.length) {
    out.push({ t: "pagebreak" });
    out.push({ t: "heading", text: "TABLE OF EXHIBITS" });
    out.push({
      t: "kv",
      rows: exhibitRows.map((r, j) => ({ label: `Exhibit ${j + 1}`, value: r.cells.label ?? "" })),
    });
  }
  return out;
}
