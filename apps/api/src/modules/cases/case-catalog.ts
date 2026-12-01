import { ServiceCode } from "@prisma/client";

// The 18 Smart Med deliverables (Deliverable Catalog / Build Spec §8.1). The
// web app mirrors this in lib/data/service-catalog.ts with its marketing copy;
// the two apps share no package, so keep codes and names in sync by hand.
export const SERVICE_NAME: Record<ServiceCode, string> = {
  MMR: "Merged Medical Records",
  IDX: "Indexing",
  EXH: "Exhibits",
  MC: "Medical Chronology",
  MC_CS: "Medical Chronology (Case Summary)",
  NS: "Narrative Summary",
  AT: "Accident Timeline",
  LOI: "List of Injuries & Treatment Chart",
  TC: "Treatment Chart",
  PRE: "Pre-Existing Injuries/Conditions",
  PAIN: "Pain Score and Suffering Chart",
  RAD: "Radiology Reports",
  PL: "List of Providers",
  BS: "Billing Summary",
  DL: "Demand Letter",
  IME: "Independent Medical Examination",
  MO: "Medical / Expert Opinion",
  DS: "Deposition Summary",
};

// Case types where a single date of injury usually doesn't exist (a course of
// care rather than an incident), so the intake form lets it be left blank.
export const DOI_OPTIONAL_CASE_TYPES = new Set<string>(["MEDICAL_MALPRACTICE", "SSD_CLAIMS"]);

export const CASE_TYPE_LABEL: Record<string, string> = {
  MOTOR_VEHICLE_ACCIDENT: "Motor Vehicle Accident",
  PERSONAL_INJURY: "Personal Injury",
  PREMISES_LIABILITY: "Premises Liability",
  WORK_INJURY: "Work Related Injury",
  MEDICAL_MALPRACTICE: "Medical Malpractice",
  MASS_TORT_CLASS_ACTION: "Mass Tort",
  SSD_CLAIMS: "SSD Claim",
  NURSING_HOME: "Nursing Home Neglect",
  SEXUAL_ABUSE_CASES: "Sexual Abuse",
  WORKERS_COMPENSATION: "Workers' Compensation Injury",
  PRODUCT_LIABILITY: "Product Liability",
  OTHER: "Injury",
};

/** Native and other download formats per service (Build Spec §8.1). */
export const SERVICE_FORMATS: Record<string, ("XLSX" | "DOCX" | "PDF" | "PDF_LINKED")[]> = {
  MMR: ["PDF"],
  IDX: ["XLSX", "PDF"],
  EXH: ["PDF"],
  MC: ["DOCX", "PDF", "PDF_LINKED", "XLSX"],
  MC_CS: ["DOCX", "PDF"],
  NS: ["DOCX", "PDF", "PDF_LINKED"],
  AT: ["DOCX", "PDF"],
  LOI: ["XLSX", "DOCX", "PDF"],
  TC: ["XLSX", "DOCX", "PDF"],
  PRE: ["XLSX", "DOCX", "PDF"],
  PAIN: ["XLSX", "DOCX", "PDF"],
  RAD: ["XLSX", "DOCX", "PDF"],
  PL: ["DOCX", "XLSX", "PDF"],
  BS: ["XLSX", "DOCX", "PDF"],
  DL: ["DOCX", "PDF"],
  IME: ["DOCX", "PDF"],
  MO: ["DOCX", "PDF"],
  DS: ["DOCX", "PDF", "XLSX"],
};
