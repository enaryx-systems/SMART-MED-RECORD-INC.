import type { ServiceCode } from "@/lib/types/portal";

// The 18 Smart Med deliverables (Deliverable Catalog / Build Spec §8.1).
// Mirrors apps/api/src/modules/cases/case-catalog.ts — the two apps install
// independently and share no package, so keep codes and names in sync by hand.

export type ServiceFamily = "INTAKE" | "CHRONOLOGY" | "TABULAR" | "BILLING_DEMAND" | "EXPERT";
export type ExportFormat = "PDF" | "DOCX" | "XLSX";

export interface ServiceDef {
  code: ServiceCode;
  name: string;
  /** Short code as written in the firm's case tracker. */
  trackerCode: string;
  description: string;
  family: ServiceFamily;
  native: ExportFormat;
  formats: ExportFormat[];
}

export const SERVICE_FAMILY_LABEL: Record<ServiceFamily, string> = {
  INTAKE: "Intake & indexing",
  CHRONOLOGY: "Chronology family",
  TABULAR: "Tabular summaries",
  BILLING_DEMAND: "Billing & demand",
  EXPERT: "Expert support & depositions",
};

export const SERVICE_CATALOG: ServiceDef[] = [
  {
    code: "MMR",
    trackerCode: "MMR",
    name: "Merged Medical Records",
    description: "All records merged in order of receipt, every page stamped with its PDF REF.",
    family: "INTAKE",
    native: "PDF",
    formats: ["PDF"],
  },
  {
    code: "IDX",
    trackerCode: "IDX",
    name: "Indexing",
    description: "Document-level index of the merged records with page counts and an estimate.",
    family: "INTAKE",
    native: "XLSX",
    formats: ["XLSX", "PDF"],
  },
  {
    code: "EXH",
    trackerCode: "EXH",
    name: "Exhibits",
    description: "Exhibit bundle for a demand letter, one divider per provider or document.",
    family: "INTAKE",
    native: "PDF",
    formats: ["PDF"],
  },
  {
    code: "MC",
    trackerCode: "MC",
    name: "Medical Chronology",
    description:
      "Verbatim, date-ordered summary with case synopsis, injury report and page references.",
    family: "CHRONOLOGY",
    native: "DOCX",
    formats: ["DOCX", "PDF", "XLSX"],
  },
  {
    code: "MC_CS",
    trackerCode: "MC (Case Summary)",
    name: "Medical Chronology (Case Summary)",
    description: "The chronology's Case Summary and Injury Report, without the detailed table.",
    family: "CHRONOLOGY",
    native: "DOCX",
    formats: ["DOCX", "PDF"],
  },
  {
    code: "NS",
    trackerCode: "NS",
    name: "Narrative Summary",
    description: "Third-person prose, one paragraph per encounter, split prior and post injury.",
    family: "CHRONOLOGY",
    native: "DOCX",
    formats: ["DOCX", "PDF"],
  },
  {
    code: "AT",
    trackerCode: "AT",
    name: "Accident Timeline",
    description: "Treatment grouped into episodes or phases, in a phased or graphic layout.",
    family: "CHRONOLOGY",
    native: "DOCX",
    formats: ["DOCX", "PDF"],
  },
  {
    code: "LOI",
    trackerCode: "LOI",
    name: "List of Injuries & Treatment Chart",
    description: "Post-injury diagnoses and treatment plan, by date.",
    family: "TABULAR",
    native: "XLSX",
    formats: ["XLSX", "DOCX", "PDF"],
  },
  {
    code: "TC",
    trackerCode: "Treatment Chart",
    name: "Treatment Chart",
    description: "Medications, chief complaint, assessment and plan for every encounter.",
    family: "TABULAR",
    native: "XLSX",
    formats: ["XLSX", "DOCX", "PDF"],
  },
  {
    code: "PRE",
    trackerCode: "PRE",
    name: "Pre-Existing Injuries/Conditions",
    description: "Conditions and treatment documented before the date of injury.",
    family: "TABULAR",
    native: "XLSX",
    formats: ["XLSX", "DOCX", "PDF"],
  },
  {
    code: "PAIN",
    trackerCode: "PAIN",
    name: "Pain Score and Suffering Chart",
    description: "Pain scores by body site and visit, with medication and treatment.",
    family: "TABULAR",
    native: "XLSX",
    formats: ["XLSX", "DOCX", "PDF"],
  },
  {
    code: "RAD",
    trackerCode: "RAD",
    name: "Radiology Reports",
    description: "Every imaging study with condensed findings and impression.",
    family: "TABULAR",
    native: "XLSX",
    formats: ["XLSX", "DOCX", "PDF"],
  },
  {
    code: "PL",
    trackerCode: "Provider List",
    name: "List of Providers",
    description: "Each provider with specialty, visit count and date range.",
    family: "TABULAR",
    native: "DOCX",
    formats: ["DOCX", "XLSX", "PDF"],
  },
  {
    code: "BS",
    trackerCode: "Billing Summary",
    name: "Billing Summary",
    description: "Charges by provider with per-provider detail and live totals.",
    family: "BILLING_DEMAND",
    native: "XLSX",
    formats: ["XLSX", "DOCX", "PDF"],
  },
  {
    code: "DL",
    trackerCode: "DL",
    name: "Demand Letter",
    description: "Settlement demand drafted from the records; damages figures stay with your team.",
    family: "BILLING_DEMAND",
    native: "DOCX",
    formats: ["DOCX", "PDF"],
  },
  {
    code: "IME",
    trackerCode: "IME",
    name: "Independent Medical Examination",
    description: "IME report draft: record lists, record review and diagnostic studies.",
    family: "EXPERT",
    native: "DOCX",
    formats: ["DOCX", "PDF"],
  },
  {
    code: "MO",
    trackerCode: "MO",
    name: "Medical / Expert Opinion",
    description: "Case summary for a physician's opinion; the MD points come from the physician.",
    family: "EXPERT",
    native: "DOCX",
    formats: ["DOCX", "PDF"],
  },
  {
    code: "DS",
    trackerCode: "DS",
    name: "Deposition Summary",
    description: "Page:line summary of a deposition transcript, by examiner and subject.",
    family: "EXPERT",
    native: "DOCX",
    formats: ["DOCX", "PDF", "XLSX"],
  },
];

export const SERVICE_BY_CODE = Object.fromEntries(
  SERVICE_CATALOG.map((s) => [s.code, s]),
) as Record<ServiceCode, ServiceDef>;

/** Services commonly ordered together with another (Build Spec §7.3.3). */
export const SERVICE_SUGGESTIONS: Partial<Record<ServiceCode, ServiceCode[]>> = {
  DL: ["BS", "EXH"],
};

/** Notes shown on the order form when a service is selected. */
export const SERVICE_NOTES: Partial<Record<ServiceCode, string>> = {
  IME: "The examining physician completes the physical exam and answers the questions.",
  MO: "The physician writes the opinion points; we draft the case summary.",
  DL: "Damages figures, policy limits and the demand amount are left for your team to fill in.",
  DS: "Upload the deposition transcript alongside the medical records in the next step.",
};

/** Case types where a single date of injury usually doesn't apply. */
export const DOI_OPTIONAL_CASE_TYPES = new Set<string>(["MEDICAL_MALPRACTICE", "SSD_CLAIMS"]);

// Legacy free-text service names that the 20261201 migration mapped onto
// catalog codes. Names missing here had no equivalent and stay as free text.
const LEGACY_SERVICE_CODE: Record<string, ServiceCode> = {
  "Medical Chronology": "MC",
  "Narrative Summary": "NS",
  "Demand Letter": "DL",
  "Deposition Summary": "DS",
  "Medical Opinion": "MO",
  "IME Report": "IME",
  "Billing Summary": "BS",
  "Accident Timeline": "AT",
  "List of Injuries": "LOI",
  "Pre-Existing Injuries": "PRE",
  "Pain & Suffering Chart": "PAIN",
  "Provider List": "PL",
  "Medical Record Sorting": "IDX",
};

/** Legacy services on an older case that have no catalog equivalent. */
export function unmappedLegacyServices(c: {
  servicesDesired: string[];
  additionalServices: string[];
}) {
  return [...c.servicesDesired, ...c.additionalServices].filter(
    (name) => !(name in LEGACY_SERVICE_CODE),
  );
}
