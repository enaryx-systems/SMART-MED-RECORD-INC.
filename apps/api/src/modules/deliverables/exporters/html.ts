import type { DeliverableContent, Row, Section } from "../content";
import { formatMoney, formatPdfRef } from "../../workflow/formatting";
import type { Block } from "./blocks";
import { demandBlocks } from "./demand-layout";
import { imeBlocks, opinionBlocks, timelineBlocks } from "./letter-layouts";

/** Letter-style services drawn from blocks; null for the rest. */
export function blockLayout(content: DeliverableContent, header?: CaseHeader) {
  switch (content.service) {
    case "DL":
      return demandBlocks(content, header);
    case "IME":
      return imeBlocks(content);
    case "MO":
      return opinionBlocks(content);
    case "AT":
      return timelineBlocks(content, header);
    default:
      return null;
  }
}
import {
  pageHeaderLine,
  BS_FILL,
  billingModel,
  PL_HEADER,
  SHEET_STYLE,
  sheetTitle,
  DS_FILL,
  depositionHead,
  cellText,
  columnTotal,
  eventLines,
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

/** Page header line in the document flow (Word view, first page). */
export function pageHeaderHtml(content: DeliverableContent, h: CaseHeader) {
  const line = pageHeaderLine(content, h);
  if (!line) return "";
  const style = line.italic ? ' style="font-style:italic"' : "";
  return line.near
    ? `<div class="nshead"${style}><span class="nsname">${esc(line.left)}</span>${esc(line.right)}</div>`
    : `<div class="nshead split"${style}><span>${esc(line.left)}</span><span>${esc(line.right)}</span></div>`;
}

/**
 * Header repeated on every PDF page (Chromium header template), or null when
 * the service has none. Template text needs explicit font sizes.
 */
export function runningHeaderTemplate(content: DeliverableContent, h?: CaseHeader) {
  const line = pageHeaderLine(content, h);
  if (!line) return null;
  const base = `font-family:'Times New Roman',Times,serif;font-size:11pt;font-weight:bold;${line.italic ? "font-style:italic;" : ""}padding:0.6in 0.85in 0;`;
  return line.near
    ? `<div style="${base}width:100%;"><span style="display:inline-block;width:2.3in">${esc(line.left)}</span>${esc(line.right)}</div>`
    : `<div style="${base}width:100%;display:flex;justify-content:space-between;box-sizing:border-box;"><span>${esc(line.left)}</span><span>${esc(line.right)}</span></div>`;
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
  const sheet = SHEET_STYLE[content.service];
  const isPl = content.service === "PL";
  if (isPl) s = { ...s, serial: false }; // the reference list has no S.NO column
  const thStyle = sheet
    ? ` style="background:#${sheet.header};${sheet.headerText ? `color:#${sheet.headerText};` : ""}"`
    : isPl
      ? ` style="background:#${PL_HEADER}"`
      : "";
  const head = [
    s.serial ? `<th${thStyle}>S.NO</th>` : "",
    ...cols.map((c) => `<th${thStyle}>${esc(c.header)}</th>`),
    s.pdfRefHeader ? `<th${thStyle}>${esc(s.pdfRefHeader)}</th>` : "",
  ].join("");
  const span = cols.length + (s.serial ? 1 : 0) + (s.pdfRefHeader ? 1 : 0);
  // Provider List: the specialty line(s) under the provider name are italic.
  const plCell = (v: string) => {
    const [first, ...rest] = v.split("\n");
    return `${esc(first ?? "")}${rest
      .filter((l) => l.trim())
      .map((l) => `<br/><br/><i>${esc(l)}</i>`)
      .join("")}`;
  };
  let n = 0;
  const body = s.rows
    .map((r: Row) => {
      if (r.banner) return `<tr class="banner"><td colspan="${span}">${br(r.banner)}</td></tr>`;
      n++;
      const cells = cols
        .map((c, i) => {
          const v = cellText(c.type, r.cells[c.key]);
          const extra = i === cols.length - 1 ? comment(r.comment) : "";
          const body =
            c.key === "events" ? eventsHtml(v) : isPl && c.key === "provider" ? plCell(v) : br(v);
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
  const cls =
    content.service === "DS"
      ? ' class="ds"'
      : sheet
        ? ` class="sheet${sheet.center ? " center" : ""}"`
        : isPl
          ? ' class="sheet center"'
          : "";
  const titleRows = sheet
    ? `<tr><th colspan="${span}" class="stitle" style="background:#${sheet.title}">${esc(sheetTitle(content))}</th></tr><tr class="sgap"><td colspan="${span}"></td></tr>`
    : "";
  return `<table${cls}><thead>${titleRows}<tr>${head}</tr></thead><tbody>${body}${total}</tbody></table>`;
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
      if (s.id === "general" || (content.service === "DS" && s.id === "caption")) return "";
      return `${h(s.title)}${s.fields
        .map((f) => `<p><b>${esc(f.label)}:</b> ${f.value.trim() ? br(f.value) : "______"}</p>`)
        .join("")}`;
    case "paragraphs":
      if (content.service === "NS") return narrativeSection(s, linked);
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
    case "table":
      return `${content.service === "DS" ? "" : h(s.title)}${table(content, s, linked)}`;
  }
}

/**
 * Narrative Summary section: centred bold-italic-underlined heading ("Prior
 * Medical Records"; the post-injury one highlighted yellow), then justified
 * paragraphs with a first-line indent and a black (PDF REF: n).
 */
function narrativeSection(s: Extract<Section, { kind: "paragraphs" }>, linked: boolean) {
  const label = s.refLabel ?? "PDF REF";
  const title = s.title.trim()
    ? `<p class="nstitle"><b><i><u>${s.id === "post" ? `<mark>${esc(s.title)}</mark>` : esc(s.title)}</u></i></b></p>`
    : "";
  return `${title}${s.items
    .map((p) => {
      const ref = proseRef(p.pageRefs, label);
      const r = linked && ref ? ` (${esc(label)}: ${refLinks(p.pageRefs, true)})` : esc(ref);
      return `<p class="ns">${br(p.text.trim())}${r}</p>${comment(p.comment)}`;
    })
    .join("")}`;
}

/** Billing Summary (reference: James Louthan): roll-up, then one block per provider. */
function billingHtml(content: DeliverableContent) {
  const m = billingModel(content);
  const money = (c: number) => formatMoney(c);
  const fill = `style="background:#${BS_FILL.total}"`;
  const totCells = (v: string) =>
    `<td ${fill}></td><td class="r" ${fill}>Total</td><td class="r" ${fill}>${v}</td>`;
  const bar = (text: string, fill: string, extra = "") =>
    `<table class="bs"><tr><td class="bar" style="background:#${fill}" colspan="3">${extra ? `<u>${br(text)}</u>` : esc(text)}</td></tr></table>`;
  const totals = `<table class="bs"><tr><td class="bar" style="background:#${BS_FILL.totals}" colspan="3">Total Medical Expenses</td></tr>${m.providers
    .map(
      (p) =>
        `<tr><td>${esc(p.name)}</td><td class="r">${esc(p.services)}</td><td class="r">${money(p.totalCents)}</td></tr>`,
    )
    .join(
      "",
    )}<tr><td>&nbsp;</td><td></td><td></td></tr><tr class="tot">${totCells(money(m.totalCents))}</tr></table>`;
  const blocks = m.providers
    .map(
      (p) =>
        `<table class="bs prov"><tr><td class="bar" style="background:#${BS_FILL.provider}" colspan="3">${esc(p.name)}</td><td class="refcol"></td></tr>${p.rows
          .map(
            (r) =>
              `<tr><td class="r">${esc(r.date)}</td><td class="r">${esc(r.service)}</td><td class="r">${esc(r.amount)}</td><td class="refcol">${esc(r.ref)}</td></tr>${r.comment?.trim() ? `<tr><td colspan="3" class="comment">*Comments: ${br(r.comment)}</td><td class="refcol"></td></tr>` : ""}`,
          )
          .join(
            "",
          )}<tr><td>&nbsp;</td><td></td><td></td><td class="refcol"></td></tr><tr class="tot">${totCells(money(p.totalCents))}<td class="refcol"></td></tr></table>`,
    )
    .join("");
  return `${bar(sheetTitle(content), BS_FILL.title)}${m.event.trim() ? bar(m.event, BS_FILL.title, "u") : ""}${totals}<div style="height:24pt"></div>${blocks}`;
}

/** Provider List top (reference: List of Providers - Michael Ford). */
function providerListHead(content: DeliverableContent) {
  return `<p class="plname"><b><i>${esc(content.patient)}</i></b></p><h1 class="pltitle"><u>${esc(content.title)}</u></h1>`;
}

/** Deposition Summary top: title, date, caption and exhibits line. */
function depositionHeadHtml(content: DeliverableContent) {
  const d = depositionHead(content);
  return `<div class="dshead"><h1>${esc(d.title)}</h1>${d.date ? `<h1>${esc(d.date)}</h1>` : ""}<div style="height:18pt"></div>${d.caption
    .map(([k, v]) => `<p class="cap"><b>${esc(k)}:</b> ${esc(v)}</p>`)
    .join("")}<p class="idx">${esc(d.exhibits)}</p></div>`;
}

/** The Settlement Demand, block by block (see demand-layout.ts). */
function blocksHtml(blocks: Block[]) {
  return blocks
    .map((b) => {
      switch (b.t) {
        case "heading":
          return b.style === "red"
            ? `<p class="redlabel"><b><u>${esc(b.text)}</u></b></p>`
            : b.style === "highlight"
              ? `<h2 class="dl hl"><mark><i><u>${esc(b.text)}</u></i></mark></h2>`
              : `<h2 class="dl"><u>${esc(b.text)}</u></h2>`;
        case "date":
          return `<p class="dldate"><b>${esc(b.text)}</b></p>`;
        case "plain":
          return `<p class="dlplain${b.tight ? " tight" : ""}">${segHtml(b.segs).replace(/\n/g, "<br/>").replace(/\t/g, "&emsp;&emsp;")}</p>`;
        case "para":
          return `<p class="dlp${b.indent === false ? " noindent" : ""}">${segHtml(b.segs).replace(/\n/g, "<br/>")}</p>${comment(b.comment)}`;
        case "center":
          return `<p class="dlc">${segHtml(b.segs).replace(/\n/g, "<br/>")}</p>`;
        case "box":
          return `<div class="atbox"><p class="atbt"><b><i>${esc(b.title)}</i></b></p><p>${segHtml(b.segs).replace(/\n/g, "<br/>")}</p></div>`;
        case "arrow":
          return `<p class="atarrow${b.blue ? " blue" : ""}">${b.blue ? "&#11015;" : "&#8595;"}</p>`;
        case "cover":
          return `<div class="cover"><p class="ctitle">${esc(b.title)}</p><div class="clines">${b.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div></div><div class="pb"></div>`;
        case "kv":
          return `<table class="kv">${b.rows
            .map(
              (r) =>
                `<tr${r.gapBefore ? ' class="gap"' : ""}><td class="k">${esc(r.label)}</td><td class="colon">:</td><td class="v">${r.underline ? `<u>${esc(r.value)}</u>` : esc(r.value)}</td></tr>`,
            )
            .join("")}</table>`;
        case "bullets":
          return `<ul class="${b.plain ? "plb" : "dlb"}">${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
        case "signoff":
          return `<p class="dlsign">${esc(b.text)}</p>`;
        case "pagebreak":
          return '<div class="pb"></div>';
      }
    })
    .join("\n");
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
  opts: {
    linked?: boolean;
    mmrPages?: number;
    header?: CaseHeader;
    /** The page header is printed by the PDF header template instead. */
    runningHeader?: boolean;
  } = {},
): string {
  const linked = !!opts.linked;
  const isChronology = content.service === "MC" || content.service === "MC_CS";
  const isNarrative = content.service === "NS";
  const isDemand = content.service === "DL";
  const layout = blockLayout(content, opts.header);
  const runHead =
    opts.header && !opts.runningHeader && layout ? pageHeaderHtml(content, opts.header) : "";
  const isSheet = !!SHEET_STYLE[content.service];
  const isBilling = content.service === "BS";
  const landscape = isSheet || isBilling;
  const head =
    isDemand || isSheet || isBilling || layout
      ? runHead
      : content.service === "PL"
        ? providerListHead(content)
        : content.service === "DS"
          ? depositionHeadHtml(content)
          : isNarrative
            ? `${opts.header && !opts.runningHeader ? pageHeaderHtml(content, opts.header) : ""}<h1 class="nsdoc"><u>${esc(content.title)}</u></h1>`
            : `${isChronology && opts.header ? chronologyHeaderHtml(opts.header) : ""}<h1>${esc(content.title)}</h1>${content.confidential ? '<p class="c i">Confidential and privileged information</p>' : ""}`;
  const placeholders = linked
    ? Array.from(
        { length: opts.mmrPages ?? 0 },
        (_, i) => `<section class="mmr" id="mmr-${i + 1}"></section>`,
      ).join("")
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
  @page { size: Letter${landscape ? " landscape" : ""}; margin: ${opts.runningHeader ? "1.15in 0.7in 0.7in" : landscape ? "0.5in" : "0.7in"}; }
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
  .nshead { font-weight: bold; margin-bottom: 18pt; }
  .nsname { display: inline-block; width: 2.3in; }
  .nshead.split { display: flex; justify-content: space-between; }
  h1.nsdoc { font-size: 11pt; margin: 0 0 12pt; }
  .nstitle { text-align: center; margin: 0 0 12pt; }
  .nstitle mark { background: #FFFF00; color: inherit; }
  p.ns { text-align: justify; text-indent: 0.5in; margin: 0 0 11pt; line-height: 1.15; }
  p.ns a { color: #000; }
  .nsend { margin-top: 6pt; }
  table.sheet th { font-size: 11pt; vertical-align: middle; text-align: center; }
  table.sheet th.stitle { font-size: 13pt; padding: 3pt; }
  table.sheet tr.sgap td { height: 10pt; padding: 0; }
  table.sheet td { vertical-align: middle; }
  table.sheet.center td { text-align: center; }
  table.sheet td.ref, table.sheet td.ref a { color: #000; text-align: center; }
  table.sheet td:first-child { text-align: center; }
  .plname { margin: 0 0 22pt; }
  h1.pltitle { font-size: 11pt; margin: 0 0 22pt; }
  table.bs { width: 62%; margin: 0 0 10pt 6%; font-size: 9pt; }
  table.bs td { border: 1px solid #000; padding: 1pt 4pt; }
  table.bs td.bar { text-align: center; font-weight: bold; }
  table.bs td.r { text-align: right; }
  table.bs tr.tot td { font-weight: bold; }
  table.bs td.refcol { border: none; color: #C00000; font-style: italic; width: 14%; white-space: nowrap; }
  .dshead h1 { font-size: 11pt; margin: 0 0 12pt; text-decoration: underline; }
  .dshead .cap { margin: 0 0 12pt; }
  .dshead .idx { text-align: center; font-weight: bold; margin: 22pt 0 12pt; }
  table.ds th, table.ds tr.banner td { background: #${DS_FILL}; }
  table.ds th { text-align: left; }
  table.ds th:first-child, table.ds td:first-child { white-space: nowrap; }
  table.ds th:nth-child(2) { text-align: center; }
  table.ds tr.banner td { font-style: normal; }
  table.ds td:nth-child(2) { text-align: justify; }
  h2.dl { text-align: center; font-size: 11pt; margin: 16pt 0 12pt; }
  .dldate { margin: 18pt 0 18pt 60%; }
  .dlplain { margin: 0 0 12pt; white-space: pre-wrap; }
  p.dlp { text-align: justify; text-indent: 0.5in; margin: 0 0 12pt; line-height: 1.15; }
  table.kv { width: auto; margin: 6pt 0 12pt 1.6in; border-collapse: collapse; }
  table.kv td { border: none; padding: 0 0 1pt; font-weight: bold; vertical-align: top; }
  table.kv td.k { padding-right: 0.3in; min-width: 1.6in; }
  table.kv td.colon { padding: 0 0.35in; }
  table.kv tr.gap td { padding-top: 12pt; }
  ul.dlb { margin: 6pt 0 12pt 1.6in; font-weight: bold; }
  .dlplain.tight { margin: 0 0 2pt; }
  p.dlp.noindent { text-indent: 0; }
  p.dlc { text-align: center; margin: 0 0 10pt; }
  .redlabel { color: #C00000; margin: 14pt 0 10pt; }
  h2.dl.hl mark { background: #FFFF00; color: inherit; }
  ul.plb { margin: 4pt 0 10pt 0.3in; }
  .atbox { border: 1px solid #2F5597; border-radius: 14pt; padding: 8pt 14pt; margin: 4pt 0.4in; text-align: center; page-break-inside: avoid; }
  .atbox p { margin: 0 0 6pt; }
  .atarrow { text-align: center; font-size: 18pt; margin: 0; line-height: 1.1; font-weight: bold; }
  .atarrow.blue { color: #4472C4; }
  .cover { height: 8.2in; position: relative; }
  .ctitle { text-align: center; font-size: 22pt; font-weight: bold; padding-top: 3in; margin: 0; }
  .clines { position: absolute; right: 0.3in; bottom: 0.6in; text-align: right; font-weight: bold; font-size: 13pt; }
  .clines p { margin: 0 0 8pt; }
  .dlsign { margin: 18pt 0 36pt 50%; }
  </style></head><body>
  ${head}
  ${isBilling ? billingHtml(content) : layout ? blocksHtml(layout) : content.sections.map((s) => section(content, s, linked, opts.header)).join("\n")}
  ${isNarrative ? '<p class="c nsend">*********************</p>' : ""}
  ${placeholders}
  </body></html>`;
}
