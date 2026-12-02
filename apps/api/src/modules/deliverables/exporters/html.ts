import type { DeliverableContent, Row, Section } from "../content";
import { formatMoney, formatPdfRef } from "../../workflow/formatting";
import {
  cellText,
  columnTotal,
  demandDamages,
  eventLines,
  fieldsOf,
  focusLine,
  generalInstructionLines,
  guidelineLine,
  proseRef,
  staticText,
  type CaseHeader,
  type Seg,
} from "./render-model";

const segHtml = (segs: Seg[]) =>
  segs
    .map((g) => {
      const css = [
        g.bold && "font-weight:bold",
        g.italic && "font-style:italic",
        g.underline && "text-decoration:underline",
        g.color && `color:#${g.color}`,
      ]
        .filter(Boolean)
        .join(";");
      return css ? `<span style="${css}">${esc(g.text)}</span>` : esc(g.text);
    })
    .join("");

/** Patient name top left, DOB / DOI top right (chronology page header). */
export function chronologyHeaderHtml(h: CaseHeader) {
  return `<div class="runhead"><div class="rh-name">${esc(h.patient)}</div><div class="rh-dates">${
    h.dob ? `DOB: ${esc(h.dob)}<br/>` : ""
  }${h.doi ? `DOI: ${esc(h.doi)}` : ""}</div></div>`;
}

// HTML rendering of a deliverable, printed to PDF by Chromium. PDF REFs are
// in-document links (#mmr-N) so the linked PDF can jump into the appended
// merged records.

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const br = (s: string) => esc(s).replace(/\n/g, "<br/>");

function refLinks(pages: number[], linked: boolean) {
  const text = formatPdfRef(pages);
  if (!linked || !text) return esc(text);
  // Link each run to its first page.
  return text
    .split(", ")
    .map((run) => `<a href="#mmr-${run.split("-")[0]}">${esc(run)}</a>`)
    .join(", ");
}

/** MEDICAL EVENTS: visit title bold + underlined, block labels bold. */
const eventsHtml = (cell: string) =>
  eventLines(cell)
    .map((l) =>
      l.kind === "title"
        ? `<b><u>${esc(l.text)}</u></b>`
        : l.kind === "label"
          ? `<b>${esc(l.label)}:</b>${l.rest ? ` ${esc(l.rest)}` : ""}`
          : esc(l.text),
    )
    .join("<br/>");

const comment = (c?: string) => (c?.trim() ? `<div class="comment">*Comments: ${br(c)}</div>` : "");

function table(
  content: DeliverableContent,
  s: Extract<Section, { kind: "table" }>,
  linked: boolean,
) {
  const cols = s.columns;
  const head = [
    s.serial ? "<th>S.NO</th>" : "",
    ...cols.map((c) => `<th>${esc(c.header)}</th>`),
    s.pdfRefHeader ? `<th>${esc(s.pdfRefHeader)}</th>` : "",
  ].join("");
  const span = cols.length + (s.serial ? 1 : 0) + (s.pdfRefHeader ? 1 : 0);
  let n = 0;
  const body = s.rows
    .map((r: Row) => {
      if (r.banner) return `<tr class="banner"><td colspan="${span}">${br(r.banner)}</td></tr>`;
      n++;
      const cells = cols
        .map((c, i) => {
          const v = cellText(c.type, r.cells[c.key]);
          const extra = i === cols.length - 1 ? comment(r.comment) : "";
          const body = c.key === "events" ? eventsHtml(v) : br(v);
          return `<td${c.type === "money" ? ' class="num"' : ""}>${body}${extra}</td>`;
        })
        .join("");
      return `<tr>${s.serial ? `<td>${n}</td>` : ""}${cells}${s.pdfRefHeader ? `<td class="ref">${refLinks(r.pageRefs, linked)}</td>` : ""}</tr>`;
    })
    .join("");
  const moneyCols = cols.filter((c) => c.type === "money");
  const total =
    moneyCols.length && !s.fixedRows && content.service !== "DL"
      ? `<tr class="total">${s.serial ? "<td></td>" : ""}${cols
          .map((c, i) =>
            c.type === "money"
              ? `<td class="num">${formatMoney(columnTotal(s, c.key))}</td>`
              : `<td>${i === 0 ? "Total" : ""}</td>`,
          )
          .join("")}${s.pdfRefHeader ? "<td></td>" : ""}</tr>`
      : "";
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}${total}</tbody></table>`;
}

function section(
  content: DeliverableContent,
  s: Section,
  linked: boolean,
  header?: CaseHeader,
): string {
  const h = (t?: string) => (t ? `<h2>${esc(t)}</h2>` : "");
  switch (s.kind) {
    case "static":
      return s.id === "guideline"
        ? `<div class="box"><h3 class="c"><u>${esc(s.title ?? "")}</u></h3>${s.text
            .split("\n")
            .filter((l) => l.trim())
            .map((l) => `<p class="gl">${segHtml(guidelineLine(l))}</p>`)
            .join("")}${generalInstructions(content, header)}</div>`
        : `${h(s.title)}<p>${br(staticText(content, s))}</p>`;
    case "fields":
      if (s.id === "general" || (content.service === "DL" && s.id === "inputs")) return "";
      return `${h(s.title)}${s.fields
        .map((f) => `<p><b>${esc(f.label)}:</b> ${f.value.trim() ? br(f.value) : "______"}</p>`)
        .join("")}`;
    case "paragraphs":
      return `${h(s.title)}${s.items
        .map((p) => {
          const ref = proseRef(p.pageRefs, s.refLabel ?? "PDF REF");
          const linkedRef =
            linked && ref
              ? ` (${esc(s.refLabel ?? "PDF REF")}: ${refLinks(p.pageRefs, true)})`
              : esc(ref);
          return `<p class="just">${br(p.text)}${linkedRef}</p>${comment(p.comment)}`;
        })
        .join("")}`;
    case "list":
      return `${h(s.title)}<ul>${s.items.map((p) => `<li>${br(p.text)}${esc(proseRef(p.pageRefs))}</li>`).join("")}</ul>`;
    case "table": {
      if (content.service === "DL" && s.id === "exhibits") {
        return `<div class="pb"></div><h2 class="c">TABLE OF EXHIBITS</h2>${dataRowsText(s)
          .map((label, i) => `<p>Exhibit-${i + 1} : ${esc(label)}</p>`)
          .join("")}`;
      }
      const after =
        content.service === "DL" && s.id === "future"
          ? `<h2>SUMMARY OF DAMAGES</h2>${demandDamages(content)
              .map(([k, v]) => `<p>${esc(k)} : ${esc(v)}</p>`)
              .join("")}`
          : "";
      return `${h(s.title)}${table(content, s, linked)}${after}`;
    }
  }
}

function dataRowsText(s: Extract<Section, { kind: "table" }>) {
  return s.rows.filter((r) => !r.banner).map((r) => r.cells.label ?? "");
}

function generalInstructions(content: DeliverableContent, header?: CaseHeader) {
  const lines = generalInstructionLines(content);
  return lines.length
    ? `<p><b>General Instructions:</b></p><ul>${lines
        .map((l) => `<li class="just">${segHtml(focusLine(l, header))}</li>`)
        .join("")}</ul>`
    : "";
}

export function renderHtml(
  content: DeliverableContent,
  opts: { linked?: boolean; mmrPages?: number; header?: CaseHeader } = {},
): string {
  const linked = !!opts.linked;
  const isChronology = content.service === "MC" || content.service === "MC_CS";
  const head =
    content.service === "DL"
      ? dlHeader(content)
      : `${isChronology && opts.header ? chronologyHeaderHtml(opts.header) : ""}<h1>${esc(content.title)}</h1>${content.confidential ? '<p class="c i">Confidential and privileged information</p>' : ""}`;
  const placeholders = linked
    ? Array.from(
        { length: opts.mmrPages ?? 0 },
        (_, i) => `<section class="mmr" id="mmr-${i + 1}"></section>`,
      ).join("")
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
  @page { size: Letter; margin: 0.7in; }
  body { font-family: "Times New Roman", Times, serif; font-size: 11pt; color: #000; }
  h1 { text-align: center; font-size: 14pt; margin: 0 0 4pt; }
  h2 { font-size: 12pt; margin: 14pt 0 6pt; }
  h3 { margin: 0 0 6pt; font-size: 11pt; }
  .c { text-align: center; } .i { font-style: italic; } .just { text-align: justify; }
  .box { border: 1px solid #000; padding: 8pt; margin: 10pt 0; white-space: normal; }
  table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; }
  th { background: #BDD6EE; font-weight: bold; }
  th, td { border: 1px solid #000; padding: 4pt; vertical-align: top; text-align: left; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  tr.banner td { background: #DEEAF6; font-weight: bold; font-style: italic; text-align: center; }
  tr.total td { font-weight: bold; }
  td.num { text-align: right; white-space: nowrap; }
  td.ref, td.ref a { color: #000099; }
  a { color: #000099; text-decoration: none; }
  .comment { color: #FF0000; font-style: italic; margin-top: 4pt; }
  .pb { page-break-before: always; }
  .gl { margin: 0 0 8pt; text-align: justify; }
  .runhead { display: flex; justify-content: space-between; color: #7F7F7F; font-weight: bold; font-style: italic; margin-bottom: 14pt; }
  .rh-dates { text-align: right; }
  section.mmr { break-before: page; height: 1px; }
  </style></head><body>
  ${head}
  ${content.sections.map((s) => section(content, s, linked, opts.header)).join("\n")}
  ${content.service === "DL" ? '<p style="margin-left:60%">Sincerely,</p><p style="margin-left:60%">______________________</p><p>Enclosure</p>' : ""}
  ${placeholders}
  </body></html>`;
}

function dlHeader(content: DeliverableContent) {
  const inputs = fieldsOf(content, "inputs");
  const cap = fieldsOf(content, "caption");
  const today = new Date();
  const date = today.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return `<h1>SETTLEMENT DEMAND</h1><p><b>DATE: ${esc(date)}</b></p>
  <p><b>Addressee:</b><br/>${br(inputs.addressee?.value || "______")}</p>
  <table style="width:auto;border:none">${["ourClient", "yourInsured", "claimNumber", "dateOfLoss"]
    .map(
      (k) =>
        `<tr><td style="border:none"><b>${esc(cap[k]?.label ?? k)}</b></td><td style="border:none">: ${esc(cap[k]?.value ?? "")}</td></tr>`,
    )
    .join("")}</table>
  <p>Dear ${esc(inputs.salutation?.value || "______")}:</p>`;
}
