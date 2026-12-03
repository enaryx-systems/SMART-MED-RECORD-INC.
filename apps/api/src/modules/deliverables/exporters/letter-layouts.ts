import type { DeliverableContent, Para, Section } from "../content";
import { labelled, type Block } from "./blocks";
import { fieldsOf, proseRef, type CaseHeader, type Seg } from "./render-model";

// Page layouts for the IME, the Expert Opinion and the Accident Timeline,
// each following the firm's reference file. They return blocks that html.ts
// and docx.ts draw (see blocks.ts).

const BLANK = "______";

const paraOf = (p: Para, refLabel = "PDF REF"): Seg[] => [
  { text: p.text.trim() + proseRef(p.pageRefs, refLabel) },
];

const section = (content: DeliverableContent, id: string) =>
  content.sections.find((s) => s.id === id);

function paras(s: Section | undefined, indent = true): Block[] {
  if (s?.kind !== "paragraphs") return [];
  return s.items
    .filter((p) => p.text.trim())
    .map((p) => {
      // "History: …" opens with a bold label, as in the IME reference.
      const m = /^([A-Z][A-Za-z /]{2,40}):\s(.*)$/s.exec(p.text.trim());
      const segs = m
        ? [
            { text: `${m[1]}:`, bold: true },
            { text: ` ${m[2]}${proseRef(p.pageRefs, s.refLabel ?? "PDF REF")}` },
          ]
        : paraOf(p, s.refLabel ?? "PDF REF");
      return { t: "para" as const, segs, comment: p.comment, indent };
    });
}

const listItems = (s: Section | undefined) =>
  s?.kind === "list" ? s.items.map((p) => p.text.trim()).filter(Boolean) : [];

/** A field as "Label: value", or "Label:" then bullets when the value has several lines. */
function fieldBlocks(label: string, value: string): Block[] {
  const lines = value
    .split("\n")
    .map((l) => l.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean);
  if (lines.length > 1)
    return [
      { t: "plain", segs: labelled(label, ""), tight: true },
      { t: "bullets", items: lines, plain: true },
    ];
  return [{ t: "plain", segs: labelled(label, lines[0] ?? ""), tight: true }];
}

// ------------------------------------------------------------------ IME

/** Independent Medical Examination (reference: IME - Tina Garrett). */
export function imeBlocks(content: DeliverableContent): Block[] {
  const h = fieldsOf(content, "header");
  const v = (k: string) => h[k]?.value.trim() ?? "";
  const out: Block[] = [{ t: "heading", text: "Independent Medical Examination" }];
  out.push(
    { t: "plain", segs: [{ text: `Employer at time of Injury: ${v("employer")}` }], tight: true },
    { t: "plain", segs: [{ text: `Location of Examination: ${v("location")}` }], tight: true },
    { t: "plain", segs: [{ text: `Examiner(s): ${v("examiners")}` }] },
    { t: "plain", segs: [{ text: `Dear ${v("addressee") || BLANK},` }], tight: true },
    {
      t: "plain",
      segs: [
        {
          text: `I had the opportunity to perform an independent medical examination on ${content.patient} on ${v("examDate") || BLANK}. A ${v("idVerifiedBy") || "state license"} was utilized to confirm identity. We agreed no doctor-patient relationship was formed during this examination.`,
        },
      ],
    },
    { t: "heading", text: "History" },
    { t: "plain", segs: [{ text: "Currently," }] },
    ...paras(section(content, "history"), false),
  );
  for (const [id, label] of [
    ["preInjury", "Pre-injury Records"],
    ["postInjury", "Post-injury Records"],
  ] as const) {
    const items = listItems(section(content, id));
    out.push({ t: "plain", segs: [{ text: `${label}:`, bold: true }], tight: true });
    out.push(
      items.length
        ? { t: "bullets", items, plain: true }
        : { t: "plain", segs: [{ text: "None" }] },
    );
  }

  const bg = fieldsOf(content, "background");
  const b = (k: string, label: string) => fieldBlocks(label, bg[k]?.value ?? "");
  if (Object.keys(bg).length) {
    out.push(
      ...b("currentSymptoms", "Current Symptoms"),
      ...b("occupational", "Occupational History"),
      ...b("workStatus", "Current Work Status"),
      { t: "plain", segs: [{ text: "Past Medical History:", bold: true }], tight: true },
      ...b("injuries", "Injuries"),
      ...b("illnesses", "Illnesses"),
      ...b("operations", "Operations"),
      ...b("hospitalizations", "Hospitalizations"),
      ...b("allergies", "Allergies"),
      ...b("medications", "Medications"),
      ...b("socioeconomic", "Socioeconomic History"),
      ...b("marital", "Marital/Family status and Dependents"),
      ...b("education", "Education"),
      ...b("military", "Military"),
      ...b("family", "Family History"),
    );
  }
  const ros = section(content, "ros");
  if (ros?.kind === "fields") {
    out.push({ t: "plain", segs: [{ text: "Review of Systems:", bold: true }], tight: true });
    ros.fields.forEach((f) =>
      out.push({ t: "plain", segs: labelled(f.label, f.value), tight: true }),
    );
  }

  out.push({ t: "heading", text: "Record Review" }, ...paras(section(content, "review")));
  out.push({ t: "heading", text: "Physical Examination" });
  const exam = fieldsOf(content, "exam").exam?.value ?? "";
  exam
    .split(/\n\s*\n/)
    .filter((t) => t.trim())
    .forEach((text) => out.push({ t: "para", segs: [{ text: text.trim() }] }));
  out.push({ t: "heading", text: "Diagnostic Studies" }, ...paras(section(content, "studies")));

  out.push({ t: "heading", text: "Questions" });
  const q = section(content, "questions");
  if (q?.kind === "table")
    q.rows
      .filter((r) => !r.banner && (r.cells.question?.trim() || r.cells.answer?.trim()))
      .forEach((r, i) =>
        out.push(
          {
            t: "plain",
            segs: [{ text: `${i + 1}. ${r.cells.question ?? ""}`, bold: true }],
            tight: true,
          },
          { t: "para", segs: [{ text: r.cells.answer?.trim() || BLANK }] },
        ),
      );
  out.push(
    {
      t: "plain",
      segs: [
        {
          text: "Should additional information become available or further questions arise, please feel free to contact me.",
        },
      ],
    },
    { t: "plain", segs: [{ text: "Sincerely," }] },
  );
  return out;
}

// ------------------------------------------------------- expert opinion

/** Expert Opinion (reference: Medical Opinion - Allen Giller). */
export function opinionBlocks(content: DeliverableContent): Block[] {
  const points = listItems(section(content, "points"));
  return [
    { t: "heading", text: content.title || "Expert Opinion" },
    { t: "heading", text: "Case summary:", style: "red" },
    ...paras(section(content, "summary"), false),
    { t: "heading", text: "MD points:", style: "red" },
    points.length
      ? { t: "bullets", items: points, plain: true }
      : { t: "plain", segs: [{ text: "(To be completed by the physician.)", italic: true }] },
  ];
}

// ---------------------------------------------------- accident timeline

/**
 * Accident Timeline (references: James Rangaves — graphic; Michael Ford —
 * phased). Cover page, then the event in yellow, then either one rounded box
 * per provider joined by arrows, or phase headings with one underlined entry
 * per encounter joined by blue arrows.
 */
export function timelineBlocks(content: DeliverableContent, header?: CaseHeader): Block[] {
  const h = fieldsOf(content, "header");
  const graphic = h.layout?.value === "GRAPHIC";
  const dob = h.dob?.value || header?.dob || "";
  const t = section(content, "timeline");
  const rows = t?.kind === "table" ? t.rows.filter((r) => !r.banner) : [];
  const out: Block[] = [
    {
      t: "cover",
      title: content.title || "Accident Timeline",
      lines: [content.patient, ...(dob ? [graphic ? `Date of birth: ${dob}` : `DOB: ${dob}`] : [])],
    },
  ];
  const event = (h.event?.value ?? "").trim();
  if (event) out.push({ t: "heading", text: event, style: "highlight" });

  let phase = "";
  rows.forEach((r, i) => {
    const c = (k: string) => r.cells[k]?.trim() ?? "";
    const ref = proseRef(r.pageRefs);
    const who = [c("facility"), c("provider")].filter(Boolean).join(" - ");
    if (graphic) {
      const text = [c("encounter"), c("summary")].filter(Boolean).join(" – ");
      out.push({
        t: "box",
        title: who || c("encounter"),
        segs: [{ text: c("date") ? `${c("date")}: ` : "", bold: true }, { text: `${text}${ref}` }],
      });
      if (i < rows.length - 1) out.push({ t: "arrow" });
      return;
    }
    if (c("phase") && c("phase") !== phase) {
      phase = c("phase");
      out.push({ t: "center", segs: [{ text: phase, bold: true, underline: true }] });
    }
    out.push({
      t: "center",
      segs: [
        {
          text: [c("date"), [c("encounter"), who].filter(Boolean).join(" - ")]
            .filter(Boolean)
            .join(" — "),
          bold: true,
          underline: true,
        },
      ],
    });
    if (c("summary") || ref) out.push({ t: "center", segs: [{ text: `${c("summary")}${ref}` }] });
    if (i < rows.length - 1) out.push({ t: "arrow", blue: true });
  });
  return out;
}
