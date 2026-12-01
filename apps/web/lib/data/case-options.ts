import {
  CASE_TYPE_LABEL,
  DELIVERY_SPEED_LABEL,
  PATIENT_SEX_LABEL,
  type CaseType,
  type DeliverySpeed,
  type PatientSex,
} from "@/lib/types/portal";

export const CASE_TYPES: { value: CaseType; label: string }[] = (
  Object.entries(CASE_TYPE_LABEL) as [CaseType, string][]
).map(([value, label]) => ({ value, label }));

export const DELIVERY_SPEEDS: { value: DeliverySpeed; label: string }[] = (
  Object.entries(DELIVERY_SPEED_LABEL) as [DeliverySpeed, string][]
).map(([value, label]) => ({ value, label }));

export const PATIENT_SEXES: { value: PatientSex; label: string }[] = (
  Object.entries(PATIENT_SEX_LABEL) as [PatientSex, string][]
).map(([value, label]) => ({ value, label }));
