import {
  AlignmentType,
  BorderStyle,
  Document,
  Header,
  Packer,
  PageBreak,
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

// Word export (Build Spec §10): Times New Roman 11 pt, bold headings, blue
// table headers, red-italic comments, dark-blue PDF REFs, repeated header rows.

const FONT = "Times New Roman";
const HEADER_FILL = "BDD6EE";
const BANNER_FILL = "DEEAF6";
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

function tableSection(content: DeliverableContent, s: Extract<Section, { kind: "table" }>): Table {
  const cols = s.columns;
  const totalWidth =
    cols.reduce((a, c) => a + (c.width ?? 20), 0) + (s.serial ? 6 : 0) + (s.pdfRefHeader ? 10 : 0);
  const pct = (w: number) => Math.max(4, Math.round((w / totalWidth) * 100));
  const span = cols.length + (s.serial ? 1 : 0) + (s.pdfRefHeader ? 1 : 0);

  const header = new TableRow({
    tableHeader: true,
    children: [
      ...(s.serial
        ? [cell([para([run("S.NO", { bold: true })])], { fill: HEADER_FILL, width: pct(6) })]
        : []),
      ...cols.map((c) =>
        cell([para([run(c.header, { bold: true })])], {
          fill: HEADER_FILL,
          width: pct(c.width ?? 20),
        }),
      ),
      ...(s.pdfRefHeader
        ? [
            cell([para([run(s.pdfRefHeader, { bold: true })])], {
              fill: HEADER_FILL,
              width: pct(10),
            }),
          ]
        : []),
    ],
  });

  let n = 0;
  const body = s.rows.map((r: Row) => {
    if (r.banner) {
      return new TableRow({
        children: [
          cell(
            [para(lines(r.banner, { bold: true, italics: true }), { align: AlignmentType.CENTER })],
            { fill: BANNER_FILL, span },
          ),
        ],
      });
    }
    n++;
    return new TableRow({
      children: [
        ...(s.serial ? [cell([para([run(String(n))])])] : []),
        ...cols.map((c, i) => {
          const value = cellText(c.type, r.cells[c.key]);
          const children = [para(c.key === "events" ? eventRuns(value) : lines(value))];
          if (i === cols.length - 1) children.push(...commentPara(r.comment));
          return cell(children);
        }),
        ...(s.pdfRefHeader
          ? [cell([para([run(formatPdfRef(r.pageRefs), { color: REF_BLUE })])])]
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
    rows: [header, ...body],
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
      if (s.id === "general" || (content.service === "DL" && s.id === "inputs")) return out;
      if (s.title) out.push(heading(s.title));
      s.fields.forEach((f) =>
        out.push(para([run(`${f.label}: `, { bold: true }), ...lines(f.value.trim() || "______")])),
      );
      return out;
    case "paragraphs":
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
      if (content.service === "DL" && s.id === "exhibits") {
        out.push(
          new Paragraph({ children: [new PageBreak()] }),
          heading("TABLE OF EXHIBITS", true),
        );
        s.rows
          .filter((r) => !r.banner)
          .forEach((r, i) => out.push(para([run(`Exhibit-${i + 1} : ${r.cells.label ?? ""}`)])));
        return out;
      }
      if (s.title) out.push(heading(s.title));
      out.push(tableSection(content, s), para([]));
      if (content.service === "DL" && s.id === "future") {
        out.push(heading("SUMMARY OF DAMAGES"));
        demandDamages(content).forEach(([k, v]) => out.push(para([run(`${k} : ${v}`)])));
      }
      return out;
  }
}

export async function renderDocx(
  content: DeliverableContent,
  opts: { header?: CaseHeader } = {},
): Promise<Buffer> {
  const top: Paragraph[] = [];
  const isChronology = content.service === "MC" || content.service === "MC_CS";
  if (content.service === "DL") {
    const inputs = fieldsOf(content, "inputs");
    const cap = fieldsOf(content, "caption");
    const date = new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    top.push(
      heading("SETTLEMENT DEMAND", true),
      para([run(`DATE: ${date}`, { bold: true })]),
      para([run("Addressee:", { bold: true })]),
      para(lines(inputs.addressee?.value || "______")),
      ...["ourClient", "yourInsured", "claimNumber", "dateOfLoss"].map((k) =>
        para([run(`${cap[k]?.label ?? k}\t: `, { bold: true }), run(cap[k]?.value ?? "")]),
      ),
      para([run(`Dear ${inputs.salutation?.value || "______"}:`)]),
    );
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
  } else {
    top.push(heading(content.title, true));
  }

  const tail: Paragraph[] =
    content.service === "DL"
      ? [
          para([run("Sincerely,")], { align: AlignmentType.RIGHT }),
          para([run("______________________")], { align: AlignmentType.RIGHT }),
          para([run("Enclosure")]),
          para([run(`cc: ${content.patient}`)]),
        ]
      : [];

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 1008, bottom: 1008, left: 1008, right: 1008 } } },
        headers:
          isChronology && opts.header ? { default: chronologyHeader(opts.header) } : undefined,
        children: [
          ...top,
          ...content.sections.flatMap((s) => sectionBlocks(content, s, opts.header)),
          ...tail,
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
