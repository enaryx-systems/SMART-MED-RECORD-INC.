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
