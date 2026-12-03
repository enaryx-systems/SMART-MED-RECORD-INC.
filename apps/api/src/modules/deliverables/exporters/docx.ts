import {
  AlignmentType,
  BorderStyle,
  Document,
  Header,
  HighlightColor,
  Packer,
  PageBorderDisplay,
  PageBorderOffsetFrom,
  PageBreak,
  PageOrientation,
  Paragraph,
  ShadingType,
  TabStopPosition,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { DeliverableContent, Row, Section } from "../content";
import { formatMoney, formatPdfRef } from "../../workflow/formatting";
import type { Block } from "./blocks";
import { blockLayout } from "./html";
import {
  FRAMED,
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

const segRuns = (segs: Seg[]) =>
  segs.map(
    (g) =>
      new TextRun({
        text: g.text,
        font: FONT,
        size: 22,
        bold: g.bold,
        italics: g.italic,
        underline: g.underline ? {} : undefined,
        color: g.color,
      }),
  );

/** Chronology page header: patient name left, DOB / DOI right (every page). */
function chronologyHeader(h: CaseHeader) {
  const grey = { bold: true, italics: true, color: "7F7F7F" };
  const right = [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }];
  return new Header({
    children: [
      new Paragraph({
        tabStops: right,
        children: [
          new TextRun({ text: h.patient, font: FONT, size: 22, ...grey }),
          new TextRun({ text: `\t${h.dob ? `DOB: ${h.dob}` : ""}`, font: FONT, size: 22, ...grey }),
        ],
      }),
      new Paragraph({
        tabStops: right,
        spacing: { after: 200 },
        children: [
          new TextRun({ text: `\t${h.doi ? `DOI: ${h.doi}` : ""}`, font: FONT, size: 22, ...grey }),
        ],
      }),
    ],
  });
}

/** Provider List cell: provider name, a blank line, then the specialty in italics. */
const plRuns = (value: string) => {
  const [first, ...rest] = value.split("\n");
  return [
    run(first ?? ""),
    ...rest
      .filter((l) => l.trim())
      .flatMap((l) => [
        new TextRun({ text: "", break: 1 }),
        new TextRun({ text: l, font: FONT, size: 22, italics: true, break: 1 }),
      ]),
  ];
};

/** Billing Summary (reference: James Louthan): roll-up table, then one block per provider. */
function billingDocx(content: DeliverableContent): (Paragraph | Table)[] {
  const m = billingModel(content);
  const sz = 9;
  const t = (
    text: string,
    o: { bold?: boolean; color?: string; italics?: boolean; underline?: boolean } = {},
  ) => run(text, { size: sz, ...o });
  const c = (
    children: TextRun[],
    o: { fill?: string; span?: number; align?: "right" | "center"; noBorder?: boolean } = {},
  ) =>
    new TableCell({
      children: [
        new Paragraph({
          children,
          spacing: { after: 0 },
          alignment:
            o.align === "right"
              ? AlignmentType.RIGHT
              : o.align === "center"
                ? AlignmentType.CENTER
                : undefined,
        }),
      ],
      columnSpan: o.span,
      shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
      margins: { top: 20, bottom: 20, left: 60, right: 60 },
      borders: o.noBorder
        ? {
            top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
          }
        : undefined,
    });
  const grid = (rows: TableRow[], cols: number) =>
    new Table({
      width: { size: cols === 4 ? 72 : 62, type: WidthType.PERCENTAGE },
      indent: { size: 600, type: WidthType.DXA },
      rows,
    });
  const total = (v: string, extra = false) =>
    new TableRow({
      children: [
        c([], { fill: BS_FILL.total }),
        c([t("Total", { bold: true })], { fill: BS_FILL.total, align: "right" }),
        c([t(v, { bold: true })], { fill: BS_FILL.total, align: "right" }),
        ...(extra ? [c([], { noBorder: true })] : []),
      ],
    });
  const blank = (extra = false) =>
    new TableRow({
      children: [c([]), c([]), c([]), ...(extra ? [c([], { noBorder: true })] : [])],
    });
  const out: (Paragraph | Table)[] = [
    grid(
      [
        new TableRow({
          children: [
            c([t(sheetTitle(content), { bold: true })], {
              fill: BS_FILL.title,
              span: 3,
              align: "center",
            }),
          ],
        }),
      ],
      3,
    ),
    new Paragraph({ children: [], spacing: { after: 120 } }),
  ];
  if (m.event.trim())
    out.push(
      grid(
        [
          new TableRow({
            children: [
              c(
                m.event.split("\n").flatMap((l, i) => [
                  new TextRun({
                    text: l,
                    font: FONT,
                    size: sz * 2,
                    bold: true,
                    underline: {},
                    break: i ? 1 : undefined,
                  }),
                ]),
                { fill: BS_FILL.title, span: 3, align: "center" },
              ),
            ],
          }),
        ],
        3,
      ),
      new Paragraph({ children: [], spacing: { after: 120 } }),
    );
  out.push(
    grid(
      [
        new TableRow({
          children: [
            c([t("Total Medical Expenses", { bold: true })], {
              fill: BS_FILL.totals,
              span: 3,
              align: "center",
            }),
          ],
        }),
        ...m.providers.map(
          (p) =>
            new TableRow({
              children: [
                c([t(p.name)]),
                c([t(p.services)], { align: "right" }),
                c([t(formatMoney(p.totalCents))], { align: "right" }),
              ],
            }),
        ),
        blank(),
        total(formatMoney(m.totalCents)),
      ],
      3,
    ),
    new Paragraph({ children: [], spacing: { after: 480 } }),
  );
  for (const p of m.providers) {
    out.push(
      grid(
        [
          new TableRow({
            children: [
              c([t(p.name, { bold: true })], { fill: BS_FILL.provider, span: 3, align: "center" }),
              c([], { noBorder: true }),
            ],
          }),
          ...p.rows.map(
            (r) =>
              new TableRow({
                children: [
                  c([t(r.date)], { align: "right" }),
                  c([t(r.service)], { align: "right" }),
                  c([t(r.amount)], { align: "right" }),
                  c([t(r.ref, { italics: true, color: "C00000" })], { noBorder: true }),
                ],
              }),
          ),
          blank(true),
          total(formatMoney(p.totalCents), true),
        ],
        4,
      ),
      new Paragraph({ children: [], spacing: { after: 240 } }),
    );
  }
  return out;
}

/** Page header with the name left and DOB/DOI right (Expert Opinion, Accident Timeline). */
function splitHeader(left: string, right: string, italics: boolean) {
  return new Header({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
        spacing: { after: 240 },
        children: [
          new TextRun({ text: left, font: FONT, size: 22, bold: true, italics }),
          new TextRun({ text: `\t${right}`, font: FONT, size: 22, bold: true, italics }),
        ],
      }),
    ],
  });
}

/** Narrative Summary page header: patient name, then DOB, bold black (every page). */
function narrativeHeader(h: CaseHeader) {
  return new Header({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.LEFT, position: 3312 }],
        spacing: { after: 240 },
        children: [
          new TextRun({ text: h.patient, font: FONT, size: 22, bold: true }),
          new TextRun({ text: h.dob ? `	DOB: ${h.dob}` : "", font: FONT, size: 22, bold: true }),
        ],
      }),
    ],
  });
}

const PAGE_FRAME = (() => {
  const line = { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 24 };
  return {
    pageBorders: { display: PageBorderDisplay.ALL_PAGES, offsetFrom: PageBorderOffsetFrom.PAGE },
    pageBorderTop: line,
    pageBorderRight: line,
    pageBorderBottom: line,
    pageBorderLeft: line,
  };
})();

/**
 * Narrative Summary section (reference layout): centred bold-italic-underlined
 * heading — the post-injury one highlighted yellow — then justified prose with
 * a half-inch first-line indent and a black "(PDF REF: n)".
 */
function narrativeBlocks(s: Extract<Section, { kind: "paragraphs" }>): Paragraph[] {
  const out: Paragraph[] = [];
  if (s.title.trim())
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [
          new TextRun({
            text: s.title,
            font: FONT,
            size: 22,
            bold: true,
            italics: true,
            underline: {},
            highlight: s.id === "post" ? HighlightColor.YELLOW : undefined,
          }),
        ],
      }),
    );
  for (const p of s.items) {
    const ref = proseRef(p.pageRefs, s.refLabel ?? "PDF REF");
    out.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { firstLine: 720 },
        spacing: { after: 220 },
        children: [...lines(p.text.trim()), ...(ref ? [run(ref)] : [])],
      }),
      ...commentPara(p.comment),
    );
  }
  return out;
}

// ------------------------------------------------- settlement demand

/** Bold "label : value" rows: label at 1.6", colon at 4", value at 4.5". */
const KV_TABS = [
  { type: TabStopType.LEFT, position: 5040 },
  { type: TabStopType.LEFT, position: 5760 },
];

/** The Settlement Demand, block by block (see demand-layout.ts). */
function blocksDocx(blocks: Block[]): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  for (const b of blocks) {
    switch (b.t) {
      case "heading":
        out.push(
          b.style === "red"
            ? new Paragraph({
                spacing: { before: 280, after: 200 },
                children: [run(b.text, { bold: true, underline: true, color: "C00000" })],
              })
            : new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 240, after: 240 },
                children: [
                  new TextRun({
                    text: b.text,
                    font: FONT,
                    size: 22,
                    bold: true,
                    underline: {},
                    italics: b.style === "highlight",
                    highlight: b.style === "highlight" ? HighlightColor.YELLOW : undefined,
                  }),
                ],
              }),
        );
        break;
      case "center":
        out.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: segRuns(b.segs),
          }),
        );
        break;
      case "box":
        out.push(
          new Table({
            width: { size: 88, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: "2F5597" },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: "2F5597" },
              left: { style: BorderStyle.SINGLE, size: 6, color: "2F5597" },
              right: { style: BorderStyle.SINGLE, size: 6, color: "2F5597" },
              insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            },
            rows: [
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    margins: { top: 120, bottom: 120, left: 200, right: 200 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { after: 160 },
                        children: [run(b.title, { bold: true, italics: true })],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: segRuns(b.segs),
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        );
        break;
      case "arrow":
        out.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 40, after: 40 },
            children: [
              new TextRun({
                text: b.blue ? "\u2B07" : "\u2193",
                font: "Segoe UI Symbol",
                size: 32,
                bold: true,
                color: b.blue ? "4472C4" : "000000",
              }),
            ],
          }),
        );
        break;
      case "cover":
        out.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 4200, after: 4800 },
            children: [run(b.title, { bold: true, size: 22 })],
          }),
          ...b.lines.map(
            (l) =>
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 160 },
                children: [run(l, { bold: true, size: 13 })],
              }),
          ),
          new Paragraph({ children: [new PageBreak()] }),
        );
        break;
      case "date":
        out.push(
          new Paragraph({
            indent: { left: 5760 },
            spacing: { before: 360, after: 360 },
            children: [run(b.text, { bold: true })],
          }),
        );
        break;
      case "plain":
        out.push(
          new Paragraph({
            spacing: { after: b.tight ? 40 : 240 },
            children: b.segs.flatMap((g) =>
              g.text.split("\n").map(
                (l, i) =>
                  new TextRun({
                    text: l,
                    font: FONT,
                    size: 22,
                    bold: g.bold,
                    break: i > 0 ? 1 : undefined,
                  }),
              ),
            ),
          }),
        );
        break;
      case "para":
        out.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            indent: b.indent === false ? undefined : { firstLine: 720 },
            spacing: { after: 240 },
            children: segRuns(b.segs),
          }),
          ...commentPara(b.comment),
        );
        break;
      case "kv":
        b.rows.forEach((r, i) =>
          out.push(
            new Paragraph({
              indent: { left: 2304, hanging: 0 },
              tabStops: KV_TABS,
              spacing: {
                before: r.gapBefore ? 240 : 0,
                after: i === b.rows.length - 1 ? 240 : 0,
              },
              children: [
                run(r.label, { bold: true }),
                run("\t:\t", { bold: true }),
                run(r.value, { bold: true, underline: r.underline }),
              ],
            }),
          ),
        );
        break;
      case "bullets":
        b.items.forEach((item, i) =>
          out.push(
            new Paragraph({
              bullet: { level: 0 },
              indent: b.plain ? { left: 720, hanging: 360 } : { left: 2664, hanging: 360 },
              spacing: { after: i === b.items.length - 1 ? 240 : 0 },
              children: [run(item, { bold: !b.plain })],
            }),
          ),
        );
        break;
      case "signoff":
        out.push(
          new Paragraph({
            indent: { left: 4320 },
            spacing: { before: 240, after: 720 },
            children: [run(b.text)],
          }),
        );
        break;
      case "pagebreak":
        out.push(new Paragraph({ children: [new PageBreak()] }));
        break;
    }
  }
  return out;
}

// Word export (Build Spec §10): Times New Roman 11 pt, bold headings, blue
// table headers, red-italic comments, dark-blue PDF REFs, repeated header rows.

const FONT = "Times New Roman";
const BLUE_HEADER_FILL = "BDD6EE";
const BLUE_BANNER_FILL = "DEEAF6";
const COMMENT_RED = "FF0000";
const REF_BLUE = "000099";

const run = (
  text: string,
  o: { bold?: boolean; italics?: boolean; color?: string; size?: number; underline?: boolean } = {},
) =>
  new TextRun({
    text,
    font: FONT,
    size: (o.size ?? 11) * 2,
    bold: o.bold,
    italics: o.italics,
    color: o.color,
    underline: o.underline ? {} : undefined,
  });

/** Multi-line text as runs with line breaks. */
const lines = (text: string, o: Parameters<typeof run>[1] = {}) =>
  text.split("\n").map(
    (l, i) =>
      new TextRun({
        text: l,
        font: FONT,
        size: (o?.size ?? 11) * 2,
        bold: o?.bold,
        italics: o?.italics,
        color: o?.color,
        break: i > 0 ? 1 : undefined,
      }),
  );

/** MEDICAL EVENTS runs: visit title bold + underlined, block labels bold. */
const eventRuns = (cell: string) =>
  eventLines(cell).flatMap((l, i) => {
    const brk = i > 0 ? 1 : undefined;
    const mk = (text: string, o: { bold?: boolean; underline?: boolean } = {}, first = true) =>
      new TextRun({
        text,
        font: FONT,
        size: 22,
        bold: o.bold,
        underline: o.underline ? {} : undefined,
        break: first ? brk : undefined,
      });
    if (l.kind === "title") return [mk(l.text, { bold: true, underline: true })];
    if (l.kind === "label")
      return [mk(`${l.label}:`, { bold: true }), ...(l.rest ? [mk(` ${l.rest}`, {}, false)] : [])];
    return [mk(l.text)];
  });

const para = (
  children: TextRun[],
  o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number } = {},
) => new Paragraph({ children, alignment: o.align, spacing: { after: o.after ?? 120 } });

const heading = (text: string, center = false) =>
  para([run(text, { bold: true, size: 12 })], {
    align: center ? AlignmentType.CENTER : undefined,
    after: 120,
  });

const commentPara = (c?: string) =>
  c?.trim() ? [para([run(`*Comments: ${c}`, { italics: true, color: COMMENT_RED })])] : [];

function cell(children: Paragraph[], o: { fill?: string; span?: number; width?: number } = {}) {
  return new TableCell({
    children,
    columnSpan: o.span,
    width: o.width ? { size: o.width, type: WidthType.PERCENTAGE } : undefined,
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
  });
}

function tableSection(
  content: DeliverableContent,
  table: Extract<Section, { kind: "table" }>,
): Table {
  const isPl = content.service === "PL";
  // The reference provider list has no S.NO column.
  const s = isPl ? { ...table, serial: false } : table;
  const cols = s.columns;
  const sheet = SHEET_STYLE[content.service];
  const center = !!sheet?.center || isPl;
  const align = center ? AlignmentType.CENTER : undefined;
  const totalWidth =
    cols.reduce((a, c) => a + (c.width ?? 20), 0) + (s.serial ? 6 : 0) + (s.pdfRefHeader ? 10 : 0);
  const pct = (w: number) => Math.max(4, Math.round((w / totalWidth) * 100));
  const span = cols.length + (s.serial ? 1 : 0) + (s.pdfRefHeader ? 1 : 0);
  // Deposition summaries use the reference's tan header and plain bold banners.
  const isDs = content.service === "DS";
  const headerFill = isDs ? DS_FILL : sheet ? sheet.header : isPl ? PL_HEADER : BLUE_HEADER_FILL;
  const headerColor = sheet?.headerText;
  const th = (text: string) =>
    para([run(text, { bold: true, color: headerColor })], {
      align: sheet || isPl ? AlignmentType.CENTER : undefined,
    });
  const bannerFill = isDs ? DS_FILL : BLUE_BANNER_FILL;

  const header = new TableRow({
    tableHeader: true,
    children: [
      ...(s.serial ? [cell([th("S.NO")], { fill: headerFill, width: pct(6) })] : []),
      ...cols.map((c) => cell([th(c.header)], { fill: headerFill, width: pct(c.width ?? 20) })),
      ...(s.pdfRefHeader ? [cell([th(s.pdfRefHeader)], { fill: headerFill, width: pct(10) })] : []),
    ],
  });

  let n = 0;
  const body = s.rows.map((r: Row) => {
    if (r.banner) {
      return new TableRow({
        children: [
          cell(
            [
              para(lines(r.banner, { bold: true, italics: !isDs }), {
                align: AlignmentType.CENTER,
              }),
            ],
            { fill: bannerFill, span },
          ),
        ],
      });
    }
    n++;
    return new TableRow({
      children: [
        ...(s.serial ? [cell([para([run(String(n))], { align: AlignmentType.CENTER })])] : []),
        ...cols.map((c, i) => {
          const value = cellText(c.type, r.cells[c.key]);
          const runs =
            c.key === "events"
              ? eventRuns(value)
              : isPl && c.key === "provider"
                ? plRuns(value)
                : lines(value);
          const children = [
            para(runs, {
              align: center || (c.type === "date" && !!sheet) ? AlignmentType.CENTER : align,
            }),
          ];
          if (i === cols.length - 1) children.push(...commentPara(r.comment));
          return cell(children);
        }),
        ...(s.pdfRefHeader
          ? [
              cell([
                para(
                  [run(formatPdfRef(r.pageRefs), { color: sheet || isPl ? undefined : REF_BLUE })],
                  {
                    align: sheet || isPl ? AlignmentType.CENTER : undefined,
                  },
                ),
              ]),
            ]
          : []),
      ],
    });
  });

  const moneyCols = cols.filter((c) => c.type === "money");
  if (moneyCols.length && !s.fixedRows) {
    body.push(
      new TableRow({
        children: [
          ...(s.serial ? [cell([para([])])] : []),
          ...cols.map((c, i) =>
            cell([
              para([
                run(
                  c.type === "money" ? formatMoney(columnTotal(s, c.key)) : i === 0 ? "Total" : "",
                  { bold: true },
                ),
              ]),
            ]),
          ),
          ...(s.pdfRefHeader ? [cell([para([])])] : []),
        ],
      }),
    );
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      ...(sheet
        ? [
            new TableRow({
              children: [
                cell(
                  [
                    para([run(sheetTitle(content), { bold: true, size: 13 })], {
                      align: AlignmentType.CENTER,
                    }),
                  ],
                  { fill: sheet.title, span },
                ),
              ],
            }),
            new TableRow({ children: [cell([para([], { after: 0 })], { span })] }),
          ]
        : []),
      header,
      ...body,
    ],
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      left: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
    },
  });
}

function sectionBlocks(
  content: DeliverableContent,
  s: Section,
  header?: CaseHeader,
): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  switch (s.kind) {
    case "static": {
      if (s.id === "guideline") {
        const gen = generalInstructionLines(content);
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    margins: { top: 120, bottom: 120, left: 140, right: 140 },
                    children: [
                      para([run(s.title ?? "", { bold: true, underline: true })], {
                        align: AlignmentType.CENTER,
                        after: 200,
                      }),
                      ...s.text
                        .split("\n")
                        .filter((l) => l.trim())
                        .map(
                          (l) =>
                            new Paragraph({
                              alignment: AlignmentType.JUSTIFIED,
                              spacing: { after: 160 },
                              children: segRuns(guidelineLine(l)),
                            }),
                        ),
                      para([run("General Instructions:", { bold: true })], { after: 120 }),
                      ...gen.map(
                        (l) =>
                          new Paragraph({
                            bullet: { level: 0 },
                            alignment: AlignmentType.JUSTIFIED,
                            spacing: { after: 80 },
                            children: segRuns(focusLine(l, header)),
                          }),
                      ),
                    ],
                  }),
                ],
              }),
            ],
          }),
          para([]),
        );
        return out;
      }
      if (s.title) out.push(heading(s.title));
      staticText(content, s)
        .split("\n\n")
        .forEach((p) => out.push(para(lines(p), { align: AlignmentType.JUSTIFIED })));
      return out;
    }
    case "fields":
      if (s.id === "general" || (content.service === "DS" && s.id === "caption")) return out;
      if (s.title) out.push(heading(s.title));
      s.fields.forEach((f) =>
        out.push(para([run(`${f.label}: `, { bold: true }), ...lines(f.value.trim() || "______")])),
      );
      return out;
    case "paragraphs":
      if (content.service === "NS") return narrativeBlocks(s);
      out.push(heading(s.title));
      s.items.forEach((p) => {
        const ref = proseRef(p.pageRefs, s.refLabel ?? "PDF REF");
        out.push(
          para([...lines(p.text), ...(ref ? [run(ref, { color: REF_BLUE })] : [])], {
            align: AlignmentType.JUSTIFIED,
          }),
        );
        out.push(...commentPara(p.comment));
      });
      return out;
    case "list":
      out.push(heading(s.title));
      s.items.forEach((p) =>
        out.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [
              ...lines(p.text),
              ...(p.pageRefs.length ? [run(proseRef(p.pageRefs), { color: REF_BLUE })] : []),
            ],
          }),
        ),
      );
      return out;
    case "table":
      if (s.title && content.service !== "DS") out.push(heading(s.title));
      out.push(tableSection(content, s), para([]));
      return out;
  }
}

export async function renderDocx(
  content: DeliverableContent,
  opts: { header?: CaseHeader } = {},
): Promise<Buffer> {
  const top: Paragraph[] = [];
  const isChronology = content.service === "MC" || content.service === "MC_CS";
  const isNarrative = content.service === "NS";
  const isDemand = content.service === "DL";
  const isSheet = !!SHEET_STYLE[content.service];
  const isBilling = content.service === "BS";
  if (isDemand || isSheet || isBilling) {
    // The whole letter is drawn from the shared layout below.
  } else if (isChronology) {
    top.push(
      para([run("Medical Chronology/Summary", { bold: true, size: 12 })], {
        align: AlignmentType.CENTER,
        after: 120,
      }),
      para([run("Confidential and privileged information", { italics: true })], {
        align: AlignmentType.CENTER,
        after: 200,
      }),
    );
  } else if (content.service === "PL") {
    top.push(
      para([run(content.patient, { bold: true, italics: true })], { after: 360 }),
      para([run(content.title, { bold: true, underline: true })], {
        align: AlignmentType.CENTER,
        after: 360,
      }),
    );
  } else if (content.service === "DS") {
    const d = depositionHead(content);
    const title = (text: string) =>
      para([run(text, { bold: true, underline: true })], {
        align: AlignmentType.CENTER,
        after: 240,
      });
    top.push(
      title(d.title),
      ...(d.date ? [title(d.date)] : []),
      para([], { after: 240 }),
      ...d.caption.map(([k, v]) => para([run(`${k}: `, { bold: true }), run(v)], { after: 200 })),
      para([run(d.exhibits, { bold: true })], { align: AlignmentType.CENTER, after: 240 }),
    );
  } else if (isNarrative) {
    top.push(
      para([run(content.title, { bold: true, underline: true })], {
        align: AlignmentType.CENTER,
        after: 240,
      }),
    );
  } else {
    top.push(heading(content.title, true));
  }

  const tail: Paragraph[] = isNarrative
    ? [para([run("*********************")], { align: AlignmentType.CENTER })]
    : [];

  const line = pageHeaderLine(content, opts.header);
  const header = opts.header
    ? isChronology
      ? chronologyHeader(opts.header)
      : isNarrative
        ? narrativeHeader(opts.header)
        : line
          ? splitHeader(line.left, line.right, line.italic)
          : undefined
    : undefined;
  const layout = blockLayout(content, opts.header);

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            margin:
              isSheet || isBilling
                ? { top: 720, bottom: 720, left: 720, right: 720 }
                : { top: 1008, bottom: 1008, left: 1008, right: 1008 },
            size: isSheet || isBilling ? { orientation: PageOrientation.LANDSCAPE } : undefined,
            borders: FRAMED.has(content.service) ? PAGE_FRAME : undefined,
          },
        },
        headers: header ? { default: header } : undefined,
        children: [
          ...top,
          ...(isBilling
            ? billingDocx(content)
            : isDemand
              ? blocksDocx(layout ?? [])
              : content.sections.flatMap((s) => sectionBlocks(content, s, opts.header))),
          ...tail,
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
