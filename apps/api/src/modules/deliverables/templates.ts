import type { ServiceCode } from "@prisma/client";
import { SERVICE_NAME } from "../cases/case-catalog";
import { formatLongDate, formatUsDate } from "../workflow/formatting";
import {
  newId,
  type Column,
  type DeliverableContent,
  type Field,
  type Row,
  type Section,
} from "./content";

// Service templates (Build Spec §8): the fixed structure of each of the 18
// deliverables. build() returns empty v1 content prefilled only with facts
// the firm entered on the case — never invented clinical data.

export interface TemplateContext {
  patientName: string;
  caseName: string;
  caseTypeLabel: string;
  dateOfInjury: string | null; // ISO
  patientDob: string | null; // ISO
  patientSex: "M" | "F" | "X" | null;
  incidentDescription: string | null;
  insuredName: string | null;
  claimNumber: string | null;
  attorneyName: string | null;
  options: {
    accidentTimelineLayout?: "PHASED" | "GRAPHIC";
    chronologyFocus?: "POST_INJURY" | "PRIOR_AND_POST";
  };
}

export const MC_GUIDELINE = `*Verbatim summary: All the medical details have been included "word by word' or "as it is" from the provided medical records to avoid alteration of the meaning and to maintain the validity of the medical records. The sentence available in the medical record will be taken as it is without any changes to the tense.
*Case synopsis/Flow of events: For ease of reference and to know the glimpse of the case, we have provided a brief summary including the significant case details.
*Injury report: Injury report outlining the significant medical events/injuries is provided which will give a general picture of the case.
*Comments: We have included comments for any noteworthy communications, contradictory information, discrepancies, misinterpretation, missing records, clarifications, etc. for your notification and understanding. The comments will appear in red italics as follows: "*Comments".
*Indecipherable notes/date: Illegible and missing dates are presented as "00/00/0000" (mm/dd/yyyy format). Illegible handwritten notes are left as a blank space "_____" with a note as "Illegible Notes" in heading reference.
*Patient's History: Pre-existing history of the patient has been included in the history section.
*Snapshot inclusion: If the provider name is not decipherable, then the snapshot of the signature is included. Snapshots of significant examinations and pictorial representation have been included for reference.
*De-Duplication: Duplicate records and repetitive details have been excluded.`;

/** The firm's demand-letter conclusion; [Policy Limit] / [Demand] / [Deadline] / [Statute] merge from the human inputs. */
export const DL_CONCLUSION = `We recognize that your insured maintained only [Policy Limit] in available liability coverage to respond to this incident. In the spirit of compromise and in an effort to resolve this matter without the time and expense necessarily involved in formal litigation, I have been authorized by my client to demand settlement in the amount of [Demand] from this policy, if you tender this amount and the settlement check and Release are received in my office on or before [Deadline]. If this amount exceeds your insured's available policy limits, please consider this a policy limits demand. Acceptance of the policy limits is conditioned upon a receipt of a certified copy of the policy declarations page. Please be advised that if settlement cannot be accomplished in accordance with the terms as set forth, I have been instructed to file a lawsuit against your insured, and I feel confident that we will receive a verdict in excess of your insured's policy limits and will then be forced to commence unpleasant collection activities directly from your insured.

This demand for settlement is subject to verification of no excess coverage and permission from the UM carrier to accept same.

I trust that your reasonable evaluation of this file will lead to a settlement and you will not subject your insured to the litigation process. Copies of my client's relevant medical records and Bills Are Enclosed.

This letter is intended for settlement purposes only and shall not be deemed admissible pursuant to § [Statute], Statutes.`;

/**
 * IME history block from the records (reference: IME - Tina Garrett) and the
 * physician's Review of Systems. Multi-line values print as bullets.
 */
export const IME_BACKGROUND_SECTIONS = (): Section[] => [
  {
    id: "background",
    kind: "fields",
    title: "History from the records",
    fields: [
      field("currentSymptoms", "Current Symptoms", "", { multiline: true }),
      field("occupational", "Occupational History"),
      field("workStatus", "Current Work Status"),
      field("injuries", "Injuries", "", { multiline: true }),
      field("illnesses", "Illnesses", "", { multiline: true }),
      field("operations", "Operations", "", { multiline: true }),
      field("hospitalizations", "Hospitalizations", "", { multiline: true }),
      field("allergies", "Allergies", "", { multiline: true }),
      field("medications", "Medications", "", { multiline: true }),
      field("socioeconomic", "Socioeconomic History"),
      field("marital", "Marital/Family status and Dependents"),
      field("education", "Education"),
      field("military", "Military"),
      field("family", "Family History", "", { multiline: true }),
    ],
  },
  {
    id: "ros",
    kind: "fields",
    title: "Review of Systems",
    fields: [
      "Constitutional",
      "HENT",
      "Respiratory",
      "Cardiovascular",
      "Gastrointestinal",
      "Endocrine",
      "Genitourinary",
      "Musculoskeletal",
      "Skin",
      "Neurological",
      "Hematological",
      "Psychiatric/Behavioral",
    ].map((label) => human(label.toLowerCase().replace(/[^a-z]+/g, ""), label)),
  },
];

/** Narrative above the future-expense estimates (reference layout). */
export const DL_FUTURE_SECTION = {
  id: "futureText",
  kind: "paragraphs" as const,
  title: "FUTURE MEDICAL EXPENSES",
  items: [],
};

const col = (
  key: string,
  header: string,
  width = 20,
  type: Column["type"] = "text",
  humanInput = false,
): Column => (humanInput ? { key, header, width, type, humanInput } : { key, header, width, type });

const field = (key: string, label: string, value = "", extra: Partial<Field> = {}): Field => ({
  key,
  label,
  value,
  ...extra,
});

const human = (key: string, label: string, multiline = false): Field =>
  field(key, label, "", { humanInput: true, multiline });

const table = (
  sectionId: string,
  title: string | undefined,
  columns: Column[],
  pdfRefHeader: string | null,
  extra: { rows?: Row[]; serial?: boolean; fixedRows?: boolean } = {},
): Section => ({
  id: sectionId,
  kind: "table",
  title,
  columns,
  rows: extra.rows ?? [],
  pdfRefHeader,
  serial: extra.serial,
  fixedRows: extra.fixedRows,
});

const fixedRow = (rid: string, label: string, labelKey: string, value = ""): Row => ({
  id: rid,
  cells: { [labelKey]: label, details: value },
  pageRefs: [],
});

const banner = (textValue: string): Row => ({
  id: newId("b"),
  cells: {},
  pageRefs: [],
  banner: textValue,
});

function eventName(ctx: TemplateContext) {
  return ctx.caseTypeLabel || "Injury";
}

/** The tabular extracts share one shape (Build Spec §8.9). */
const TABULAR: Partial<
  Record<ServiceCode, { title: string; columns: Column[]; pdfRef: string | null }>
> = {
  LOI: {
    title: "List of Injuries",
    columns: [
      col("date", "DATE", 14, "date"),
      col("diagnosis", "DIAGNOSIS", 40, "multiline"),
      col("plan", "TREATMENT PLAN", 40, "multiline"),
    ],
    pdfRef: "PDF REF",
  },
  TC: {
    title: "Treatment Chart",
    columns: [
      col("date", "Date", 14, "date"),
      col("medications", "Current Medications", 28, "multiline"),
      col("reason", "Reason for Treatment (Chief Complaint)", 28, "multiline"),
      col("assessment", "Assessment/Diagnosis", 30, "multiline"),
      col("plan", "Plan of Treatment", 30, "multiline"),
    ],
    pdfRef: "PDF REF",
  },
  PRE: {
    title: "List of Pre-Existing injuries/conditions",
    columns: [
      col("date", "DATE", 22, "date"),
      col("conditions", "LIST OF PRE-EXISTING INJURIES/CONDITIONS", 40, "multiline"),
      col("plan", "TREATMENT PLAN", 40, "multiline"),
    ],
    pdfRef: "PDF REF",
  },
  PAIN: {
    title: "Pain Score and Suffering Chart",
    columns: [
      col("date", "DATE", 14, "date"),
      col("location", "LOCATION OF PAIN/ ANY OTHER SUFFERING", 30, "multiline"),
      col("score", "PAIN SCALE/10", 12),
      col("treatment", "MEDICATION/TREATMENT", 36, "multiline"),
    ],
    pdfRef: "PDF REF",
  },
  RAD: {
    title: "Radiology Reports",
    columns: [
      col("date", "Date", 14, "date"),
      col("findings", "Radiology Imaging Findings", 70, "multiline"),
    ],
    pdfRef: "Page Number (PDF Ref)",
  },
  PL: {
    title: "Provider List - Number of Visits and Date Range for Each Provider",
    columns: [
      col("dateRange", "DATE RANGE", 24),
      col("visits", "NUMBER OF VISITS", 12, "number"),
      col("provider", "PROVIDER/SPECIALTY", 44, "multiline"),
    ],
    pdfRef: "PDF REF",
  },
};

export function buildTemplate(service: ServiceCode, ctx: TemplateContext): DeliverableContent {
  const base = {
    schema: 1 as const,
    service,
    patient: ctx.patientName,
    title: SERVICE_NAME[service],
  };
  const doiUs = ctx.dateOfInjury ? formatUsDate(ctx.dateOfInjury) : "";
  const doiLong = ctx.dateOfInjury ? formatLongDate(ctx.dateOfInjury) : "";
  const event = eventName(ctx);

  const tabular = TABULAR[service];
  if (tabular) {
    const title =
      service === "LOI" && doiUs
        ? `List of Injuries & Treatment Chart Due to ${event} On ${doiUs}`
        : tabular.title;
    return {
      ...base,
      title,
      sections: [
        table("table", undefined, tabular.columns, tabular.pdfRef, { serial: service !== "PL" }),
      ],
    };
  }

  switch (service) {
    case "MMR":
      return {
        ...base,
        title: "Merged Medical Records",
        sections: [
          {
            id: "about",
            kind: "static",
            text: "All received records merged into one PDF in the order they were received, with a bookmark for each document. Each page carries a sequential number in the lower-right corner (001, 002 …); that number is the PDF REF every other deliverable cites. Generate it from the case's uploaded records.",
          },
        ],
      };

    case "IDX":
      return {
        ...base,
        title: "Indexing",
        sections: [
          table(
            "index",
            "Indexing",
            [
              col("date", "Date", 12, "date"),
              col("provider", "Provider", 26),
              col("occurrence", "Occurrence", 26),
              col("pageCount", "Page Count", 10, "number"),
              col("focus", "F/NF", 6),
              col("commentsHW", "Comments (HW)", 20),
              col("commentsDuplicate", "Comments (Duplicate)", 20),
              col("generalComments", "General Comments", 24),
              col("codedBy", "Coded By", 14),
            ],
            "PDF REF",
          ),
        ],
      };

    case "EXH":
      return {
        ...base,
        title: "Exhibits",
        sections: [
          {
            id: "about",
            kind: "static",
            text: 'Each exhibit opens with an "Exhibit N" divider page, followed by its MMR pages with their original stamps, in the same order as the demand letter\'s Table of Exhibits.',
          },
          table(
            "exhibits",
            "Exhibits",
            [col("label", "Exhibit (provider or document)", 50)],
            "MMR pages",
            {
              serial: true,
            },
          ),
        ],
      };

    case "MC":
    case "MC_CS": {
      // Wording as in the firm's template ("focuses on a Motor Vehicle Accident…").
      const article = /^[aeiou]/i.test(event) ? "an" : "a";
      const focusLine = `The medical summary focuses on ${article} ${event}${doiUs ? ` on ${doiUs}` : ""}, the injuries and clinical condition of ${ctx.patientName} as the result of the accident, treatments rendered for the complaints and progress of the condition.`;
      const sections: Section[] = [
        {
          id: "guideline",
          kind: "static",
          title: "Usage guideline/Instructions",
          text: MC_GUIDELINE,
        },
        {
          id: "general",
          kind: "fields",
          title: "General Instructions",
          fields: [
            field("focusLine", "Case focus", focusLine, { multiline: true }),
            field(
              "extra",
              "Additional instructions",
              "Initial and final therapy evaluation has been summarized in detail. Interim visits have been presented cumulatively.",
              { multiline: true },
            ),
          ],
        },
        { id: "caseSummary", kind: "paragraphs", title: "Case Summary", items: [] },
        table(
          "injuryReport",
          "Injury Report",
          [col("description", "DESCRIPTION", 30), col("details", "DETAILS", 70, "multiline")],
          null,
          {
            fixedRows: true,
            rows: [
              fixedRow("prior", "Prior injury details", "description"),
              fixedRow("doi", "Date of injury", "description", doiUs),
              fixedRow(
                "descr",
                "Description of injury",
                "description",
                ctx.incidentDescription ?? "",
              ),
              fixedRow("injuries", "Injuries as a result of accident", "description"),
              fixedRow("treatments", "Treatments rendered", "description"),
              fixedRow(
                "condition",
                "Condition of the patient as per the last available record",
                "description",
              ),
            ],
          },
        ),
        {
          id: "history",
          kind: "fields",
          title: "Patient History",
          fields: [
            field("pastMedical", "Past Medical History", "", { multiline: true }),
            field("surgical", "Surgical History", "", { multiline: true }),
            field("family", "Family History", "", { multiline: true }),
            field("social", "Social History", "", { multiline: true }),
            field("allergy", "Allergy", "", { multiline: true }),
          ],
        },
      ];
      if (service === "MC") {
        const rows: Row[] = [];
        if (ctx.options.chronologyFocus === "PRIOR_AND_POST")
          rows.push(banner("Summary of prior injury records"));
        rows.push(banner(`Summary of post ${event}${doiUs ? `\nDate of injury: ${doiUs}` : ""}`));
        sections.push(
          table(
            "detailed",
            "Detailed Summary",
            [
              col("date", "DATE", 12, "date"),
              col("facility", "FACILITY/ PROVIDER", 18, "multiline"),
              col("events", "MEDICAL EVENTS", 60, "multiline"),
            ],
            "PDF REF",
            { rows },
          ),
        );
      }
      return { ...base, title: "Medical Chronology/Summary", confidential: true, sections };
    }

    case "NS":
      return {
        ...base,
        title: "Narrative Summary",
        // Reference layout: "Prior Medical Records" opens with the patient's
        // history paragraph (no page cite), then one paragraph per prior
        // visit; the post-injury banner heads the rest.
        sections: [
          {
            id: "history",
            kind: "paragraphs",
            title: "Prior Medical Records",
            items: [],
          },
          {
            id: "prior",
            kind: "paragraphs",
            title: "",
            items: [],
            requirePdfRef: true,
            refLabel: "PDF REF",
          },
          {
            id: "post",
            kind: "paragraphs",
            title: `Medical records post ${event.toLowerCase()}${doiLong ? ` on ${doiLong}` : ""}`,
            items: [],
            requirePdfRef: true,
            refLabel: "PDF REF",
          },
        ],
      };

    case "AT":
      return {
        ...base,
        title: "Accident Timeline",
        sections: [
          {
            id: "header",
            kind: "fields",
            fields: [
              field("patient", "Patient", ctx.patientName),
              field("dob", "Date of birth", ctx.patientDob ? formatUsDate(ctx.patientDob) : ""),
              field("event", "Event", `${event}${doiUs ? ` on ${doiUs}` : ""}`),
              field("layout", "Layout", ctx.options.accidentTimelineLayout ?? "PHASED"),
            ],
          },
          table(
            "timeline",
            "Timeline",
            [
              col("phase", "Phase", 24),
              col("date", "Date", 18, "date"),
              col("encounter", "Encounter", 26),
              col("provider", "Provider", 20),
              col("facility", "Facility", 20),
              col("summary", "Summary", 50, "multiline"),
            ],
            "PDF REF",
          ),
        ],
      };

    case "BS":
      return {
        ...base,
        title: "Billing Summary",
        sections: [
          {
            id: "header",
            kind: "fields",
            fields: [
              field("event", "Event", `${event}${doiUs ? `\nDOI: ${doiUs}` : ""}`, {
                multiline: true,
              }),
            ],
          },
          table(
            "charges",
            "Charges",
            [
              col("provider", "Provider", 30),
              col("date", "Date", 14, "date"),
              col("service", "Service", 36),
              col("amount", "Amount", 14, "money"),
            ],
            "PDF REF",
          ),
        ],
      };

    case "DL":
      return {
        ...base,
        title: "Settlement Demand",
        sections: [
          {
            id: "inputs",
            kind: "fields",
            title: "Human inputs (never drafted by AI)",
            fields: [
              human("addressee", "Addressee (name, company, address)", true),
              human("salutation", "Salutation name"),
              human("demand", "Demand amount ($)"),
              human("policyLimit", "Policy limit ($)"),
              human("deadline", "Response deadline"),
              field("openDays", "Offer open (days)", "30", { humanInput: true }),
              human("statute", "State statute reference"),
              human("lossOfIncome", "Loss of income ($)"),
              human("futureLossOfIncome", "Future loss of income ($)"),
              human("lifestyle", "Lifestyle impact/loss of activities ($)"),
            ],
          },
          {
            id: "caption",
            kind: "fields",
            title: "Caption",
            fields: [
              field("ourClient", "Our Client", ctx.patientName),
              field("yourInsured", "Your Insured", ctx.insuredName ?? ""),
              field("claimNumber", "Claim Number", ctx.claimNumber ?? ""),
              field("dateOfLoss", "Date of Loss", doiLong),
            ],
          },
          {
            id: "intro",
            kind: "static",
            text: `This office represents ${ctx.patientName} concerning the injuries ${ctx.patientSex === "F" ? "she" : ctx.patientSex === "M" ? "he" : "they"} suffered due to a ${event.toLowerCase()} that occurred because of the negligence of your insured${doiLong ? ` on ${doiLong}` : ""}.

As particularly set forth below, please accept our client's settlement demand in the amount of [Demand]. If this amount exceeds your insured's available policy limits, please consider this a policy limits demand. Acceptance of the policy limits is conditioned upon a receipt of a certified copy of the policy declarations page. Our client will be responsible for any and all liens that may attach to this settlement. This settlement offer shall remain open for [Open Days] days from the date of this letter, [Deadline].`,
          },
          {
            id: "facts",
            kind: "paragraphs",
            title: "FACTS AND LIABILITY",
            items: [],
            refLabel: "Pdf Ref",
          },
          { id: "injuries", kind: "list", title: "SUMMARY OF PHYSICAL INJURIES", items: [] },
          {
            id: "treatment",
            kind: "paragraphs",
            title: "TREATMENT OF INJURIES",
            items: [],
            requirePdfRef: true,
            refLabel: "Pdf Ref",
          },
          table(
            "expenses",
            "MEDICAL EXPENSES",
            [col("provider", "Provider", 40), col("amount", "Amount", 16, "money")],
            null,
          ),
          { ...DL_FUTURE_SECTION, items: [] },
          table(
            "future",
            "Future medical expense estimates",
            [
              col("item", "Item", 40, "text", true),
              col("low", "Low", 14, "money", true),
              col("high", "High", 14, "money", true),
            ],
            null,
          ),
          { id: "lifestyle", kind: "paragraphs", title: "LIFESTYLE IMPACT", items: [] },
          {
            id: "conclusion",
            kind: "static",
            title: "CONCLUSION",
            text: DL_CONCLUSION,
          },
          table("exhibits", "TABLE OF EXHIBITS", [col("label", "Provider or document", 60)], null, {
            serial: true,
          }),
        ],
      };

    case "IME":
      return {
        ...base,
        title: "Independent Medical Examination",
        sections: [
          {
            id: "header",
            kind: "fields",
            title: "Examination details (physician)",
            fields: [
              human("employer", "Employer at time of Injury"),
              human("location", "Location of Examination"),
              human("examiners", "Examiner(s)"),
              human("addressee", "Addressee"),
              human("examDate", "Exam date"),
              human("idVerifiedBy", "ID verified by"),
            ],
          },
          { id: "history", kind: "paragraphs", title: "History", items: [] },
          { id: "preInjury", kind: "list", title: "Pre-injury Records", items: [] },
          { id: "postInjury", kind: "list", title: "Post-injury Records", items: [] },
          ...IME_BACKGROUND_SECTIONS(),
          {
            id: "review",
            kind: "paragraphs",
            title: "Record Review",
            items: [],
            requirePdfRef: true,
            refLabel: "PDF REF",
          },
          {
            id: "exam",
            kind: "fields",
            title: "Physical Examination",
            fields: [human("exam", "Physical examination findings", true)],
          },
          {
            id: "studies",
            kind: "paragraphs",
            title: "Diagnostic Studies",
            items: [],
            requirePdfRef: true,
            refLabel: "PDF REF",
          },
          table(
            "questions",
            "Questions",
            [col("question", "Question", 40), col("answer", "Answer", 60, "multiline", true)],
            null,
          ),
        ],
      };

    case "MO":
      return {
        ...base,
        title: "Expert Opinion",
        sections: [
          { id: "summary", kind: "paragraphs", title: "Case summary", items: [] },
          { id: "points", kind: "list", title: "MD points", items: [], humanInput: true },
        ],
      };

    case "DS":
      return {
        ...base,
        title: "Deposition Summary",
        sections: [
          {
            id: "caption",
            kind: "fields",
            fields: [
              field("deponent", "Deponent", ctx.patientName),
              field("date", "Deposition date (MM/DD/YYYY)", ""),
              field("venue", "Venue", ""),
              field("plaintiff", "Plaintiff", ctx.patientName),
              field("defendants", "Defendants", ctx.insuredName ?? ""),
              field("counselPlaintiff", "Counsel for the Plaintiff", ctx.attorneyName ?? ""),
              field("counselDefendants", "Counsel for the Defendants", ""),
              field("reporter", "Court reporter", ""),
              field("exhibits", "Index of exhibits", "None Marked"),
            ],
          },
          table(
            "segments",
            "Summary",
            [
              col("pageLine", "Page: Line", 14),
              col("summary", "Summary", 64, "multiline"),
              col("subject", "Subject", 22),
            ],
            null,
            {
              // Reference layout: the examining attorney's banner, the
              // sworn-in line, the summarised testimony, and the closing line.
              rows: [
                banner("Examination by ___"),
                {
                  id: newId("r"),
                  cells: {
                    pageLine: "",
                    summary: `${ctx.patientName}, having been first duly sworn, testified as follows:`,
                    subject: "",
                  },
                  pageRefs: [],
                },
                {
                  id: newId("r"),
                  cells: { pageLine: "", summary: "", subject: "" },
                  pageRefs: [],
                },
                {
                  id: newId("r"),
                  cells: { pageLine: "", summary: "Deposition was concluded at ___.", subject: "" },
                  pageRefs: [],
                },
              ],
            },
          ),
        ],
      };

    default:
      return { ...base, sections: [] };
  }
}
