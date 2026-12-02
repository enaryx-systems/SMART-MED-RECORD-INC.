import { localToday } from "@/lib/types/deliverable";
import { z } from "zod";
import type {
  CaseType,
  DeliverySpeed,
  PatientSex,
  ServiceCode,
  ServiceOptions,
} from "@/lib/types/portal";
import { DOI_OPTIONAL_CASE_TYPES } from "@/lib/data/service-catalog";

export interface WizardState {
  matterName: string;
  caseType: CaseType | "";
  patientName: string;
  /** YYYY-MM-DD, as produced by <input type="date">. */
  patientDob: string;
  patientSex: PatientSex | "";
  dateOfInjury: string;
  dateOfInjuryUnknown: boolean;
  incidentDescription: string;
  insuredName: string;
  claimNumber: string;
  attorneyName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  caseOverview: string;
  caseIssues: string;
  specificInstructions: string;
  services: ServiceCode[];
  serviceOptions: ServiceOptions;
  otherServicesNote: string;
  deliverySpeed: DeliverySpeed;
  pdfReference: boolean;
  batesReference: boolean;
}

export const EMPTY_WIZARD_STATE: WizardState = {
  matterName: "",
  caseType: "",
  patientName: "",
  patientDob: "",
  patientSex: "",
  dateOfInjury: "",
  dateOfInjuryUnknown: false,
  incidentDescription: "",
  insuredName: "",
  claimNumber: "",
  attorneyName: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  caseOverview: "",
  caseIssues: "",
  specificInstructions: "",
  services: [],
  serviceOptions: {},
  otherServicesNote: "",
  deliverySpeed: "STANDARD",
  pdfReference: true,
  batesReference: false,
};

/** True when this case type needs a date of injury before submit. */
export function doiRequired(state: Pick<WizardState, "caseType" | "dateOfInjuryUnknown">) {
  return !state.dateOfInjuryUnknown && !DOI_OPTIONAL_CASE_TYPES.has(state.caseType);
}

const today = localToday;

// Saving a draft needs only what the API requires to create a case; the
// stricter submit rules (patient, DOI) live in step1Schema below.
const draftSchema = z.object({
  matterName: z.string().trim().min(2, "Case name must be at least 2 characters."),
  caseType: z.string().min(1, "Select a case type."),
});

const step1Schema = draftSchema
  .extend({
    patientName: z.string().trim().min(2, "Enter the patient's full name."),
    patientDob: z
      .string()
      .refine((v) => v === "" || v <= today(), { message: "Date of birth is in the future." }),
    dateOfInjury: z
      .string()
      .refine((v) => v === "" || v <= today(), { message: "Date of injury is in the future." }),
    dateOfInjuryUnknown: z.boolean(),
    contactEmail: z.string().refine((v) => v === "" || z.string().email().safeParse(v).success, {
      message: "Enter a valid email address.",
    }),
  })
  .superRefine((state, ctx) => {
    if (doiRequired(state as WizardState) && state.dateOfInjury === "") {
      ctx.addIssue({
        code: "custom",
        path: ["dateOfInjury"],
        message: "Enter the date of injury, or tick “Unknown”.",
      });
    }
    if (state.patientDob && state.dateOfInjury && state.patientDob > state.dateOfInjury) {
      ctx.addIssue({
        code: "custom",
        path: ["dateOfInjury"],
        message: "Date of injury is before the date of birth.",
      });
    }
  });

const step2Schema = z.object({
  services: z.array(z.string()).min(1, "Select at least one service."),
});

type Step1Field =
  "matterName" | "caseType" | "patientName" | "patientDob" | "dateOfInjury" | "contactEmail";

export function isDraftValid(state: WizardState) {
  return draftSchema.safeParse(state).success;
}

export function isStep1Valid(state: WizardState) {
  return step1Schema.safeParse(state).success;
}

export function isStep2Valid(state: WizardState) {
  return step2Schema.safeParse(state).success;
}

/** First validation message for step 1, for the banner above the form. */
export function step1Error(state: WizardState) {
  const result = step1Schema.safeParse(state);
  return result.success ? undefined : result.error.issues[0]?.message;
}

// Per-field error message for a single field, for inline display.
export function step1FieldError(state: WizardState, field: Step1Field) {
  const result = step1Schema.safeParse(state);
  if (result.success) return undefined;
  return result.error.issues.find((issue) => issue.path[0] === field)?.message;
}
