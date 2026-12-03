import { localToday } from "@/lib/types/deliverable";
import { CASE_TYPES, PATIENT_SEXES } from "@/lib/data/case-options";
import { DOI_OPTIONAL_CASE_TYPES } from "@/lib/data/service-catalog";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Checkbox,
  Field,
  FormCard,
  FormSection,
  Input,
  Textarea,
} from "@/components/portal/form-field";
import { step1FieldError, type WizardState } from "./wizard-types";

export function StepCaseDetails({
  state,
  onChange,
  showErrors,
}: {
  state: WizardState;
  onChange: (patch: Partial<WizardState>) => void;
  /** Show required-field errors (set once the user has tried to continue). */
  showErrors: boolean;
}) {
  const err = (field: Parameters<typeof step1FieldError>[1]) =>
    showErrors ? step1FieldError(state, field) : undefined;
  const doiOptional = DOI_OPTIONAL_CASE_TYPES.has(state.caseType);
  const maxDate = localToday();

  return (
    <FormCard>
      <FormSection title="Case" columns={3}>
        <Field label="Case Name" htmlFor="matterName" required span={2} error={err("matterName")}>
          <Input
            id="matterName"
            required
            value={state.matterName}
            onChange={(e) => onChange({ matterName: e.target.value })}
            placeholder="e.g. Smith v. Acme Corp"
          />
        </Field>
        <Field label="Case Type" htmlFor="caseType" required error={err("caseType")}>
          <Dropdown
            id="caseType"
            value={state.caseType}
            onChange={(value) => onChange({ caseType: value as WizardState["caseType"] })}
            options={CASE_TYPES}
            placeholder="Select one"
          />
        </Field>
      </FormSection>

      <FormSection title="Patient" columns={3}>
        <Field label="Patient Full Name" htmlFor="patientName" required error={err("patientName")}>
          <Input
            id="patientName"
            autoComplete="off"
            value={state.patientName}
            onChange={(e) => onChange({ patientName: e.target.value })}
          />
        </Field>
        <Field label="Date of Birth" htmlFor="patientDob" error={err("patientDob")}>
          <DatePicker
            id="patientDob"
            max={maxDate}
            value={state.patientDob}
            onChange={(patientDob) => onChange({ patientDob })}
          />
        </Field>
        <Field label="Sex" htmlFor="patientSex" hint="Used for Mr./Ms. in narrative reports.">
          <Dropdown
            id="patientSex"
            value={state.patientSex}
            onChange={(value) => onChange({ patientSex: value as WizardState["patientSex"] })}
            options={PATIENT_SEXES}
            placeholder="Select one"
          />
        </Field>
      </FormSection>

      <FormSection title="Incident" columns={3}>
        <Field
          label="Date of Injury / Loss"
          htmlFor="dateOfInjury"
          required={!doiOptional && !state.dateOfInjuryUnknown}
          error={err("dateOfInjury")}
        >
          <DatePicker
            id="dateOfInjury"
            max={maxDate}
            disabled={state.dateOfInjuryUnknown}
            value={state.dateOfInjury}
            onChange={(dateOfInjury) => onChange({ dateOfInjury })}
          />
          <Checkbox
            className="mt-1.5 !text-xs"
            label="Unknown"
            checked={state.dateOfInjuryUnknown}
            onChange={(e) =>
              onChange({
                dateOfInjuryUnknown: e.target.checked,
                ...(e.target.checked ? { dateOfInjury: "" } : {}),
              })
            }
          />
        </Field>
        <Field label="Defendant / Insured" htmlFor="insuredName">
          <Input
            id="insuredName"
            value={state.insuredName}
            onChange={(e) => onChange({ insuredName: e.target.value })}
          />
        </Field>
        <Field label="Claim Number" htmlFor="claimNumber">
          <Input
            id="claimNumber"
            value={state.claimNumber}
            onChange={(e) => onChange({ claimNumber: e.target.value })}
          />
        </Field>
        <Field label="Incident Description (case focus)" htmlFor="incidentDescription" span={3}>
          <Textarea
            id="incidentDescription"
            value={state.incidentDescription}
            onChange={(e) => onChange({ incidentDescription: e.target.value })}
            placeholder="e.g. Restrained driver rear-ended by a pickup truck"
          />
        </Field>
      </FormSection>

      <FormSection title="Attorney & contact" columns={4}>
        <Field label="Responsible Attorney" htmlFor="attorneyName">
          <Input
            id="attorneyName"
            value={state.attorneyName}
            onChange={(e) => onChange({ attorneyName: e.target.value })}
          />
        </Field>
        <Field label="Contact Name" htmlFor="contactName">
          <Input
            id="contactName"
            value={state.contactName}
            onChange={(e) => onChange({ contactName: e.target.value })}
          />
        </Field>
        <Field
          label="Contact Email"
          htmlFor="contactEmail"
          error={state.contactEmail !== "" ? step1FieldError(state, "contactEmail") : undefined}
        >
          <Input
            id="contactEmail"
            type="email"
            value={state.contactEmail}
            onChange={(e) => onChange({ contactEmail: e.target.value })}
          />
        </Field>
        <Field label="Contact Phone" htmlFor="contactPhone">
          <Input
            id="contactPhone"
            value={state.contactPhone}
            onChange={(e) => onChange({ contactPhone: e.target.value })}
          />
        </Field>
      </FormSection>

      <FormSection title="Instructions" columns={3}>
        <Field label="Case Overview" htmlFor="caseOverview">
          <Textarea
            id="caseOverview"
            rows={3}
            value={state.caseOverview}
            onChange={(e) => onChange({ caseOverview: e.target.value })}
          />
        </Field>
        <Field label="Case Issues and Focus" htmlFor="caseIssues">
          <Textarea
            id="caseIssues"
            rows={3}
            value={state.caseIssues}
            onChange={(e) => onChange({ caseIssues: e.target.value })}
            placeholder="Issues to review, body regions of interest"
          />
        </Field>
        <Field label="Specific Instructions" htmlFor="specificInstructions">
          <Textarea
            id="specificInstructions"
            rows={3}
            value={state.specificInstructions}
            onChange={(e) => onChange({ specificInstructions: e.target.value })}
          />
        </Field>
      </FormSection>
    </FormCard>
  );
}
