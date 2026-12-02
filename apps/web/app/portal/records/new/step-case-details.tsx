import { localToday } from "@/lib/types/deliverable";
import { CASE_TYPES, PATIENT_SEXES } from "@/lib/data/case-options";
import { DOI_OPTIONAL_CASE_TYPES } from "@/lib/data/service-catalog";
import { Dropdown } from "@/components/portal/dropdown";
import { step1FieldError, type WizardState } from "./wizard-types";

const INPUT =
  "w-full rounded-lg border-2 border-pine/25 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald focus:shadow-[0_0_0_3px_rgba(0,133,111,0.09)] disabled:bg-mint/20 disabled:text-ink/40";

function Label({
  htmlFor,
  children,
  required,
}: {
  htmlFor: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="mb-1.5 block text-sm font-semibold text-ink" htmlFor={htmlFor}>
      {children} {required && <span className="text-red-500">*</span>}
    </label>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1 text-xs text-red-600">{message}</p> : null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 text-xs font-bold uppercase tracking-wide text-emerald">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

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
    <div className="space-y-8">
      <Section title="Case">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="matterName" required>
              Case Name
            </Label>
            <input
              id="matterName"
              required
              value={state.matterName}
              onChange={(e) => onChange({ matterName: e.target.value })}
              placeholder="e.g. Smith v. Acme Corp"
              className={INPUT}
            />
            <FieldError message={err("matterName")} />
          </div>
          <div>
            <Label htmlFor="caseType" required>
              Case Type
            </Label>
            <Dropdown
              id="caseType"
              value={state.caseType}
              onChange={(value) => onChange({ caseType: value as WizardState["caseType"] })}
              options={CASE_TYPES}
              placeholder="Select one"
            />
            <FieldError message={err("caseType")} />
          </div>
        </div>
      </Section>

      <Section title="Patient">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Label htmlFor="patientName" required>
              Patient Full Name
            </Label>
            <input
              id="patientName"
              autoComplete="off"
              value={state.patientName}
              onChange={(e) => onChange({ patientName: e.target.value })}
              className={INPUT}
            />
            <FieldError message={err("patientName")} />
          </div>
          <div>
            <Label htmlFor="patientDob">Date of Birth</Label>
            <input
              id="patientDob"
              type="date"
              max={maxDate}
              value={state.patientDob}
              onChange={(e) => onChange({ patientDob: e.target.value })}
              className={INPUT}
            />
            <FieldError message={err("patientDob")} />
          </div>
          <div>
            <Label htmlFor="patientSex">Sex</Label>
            <Dropdown
              id="patientSex"
              value={state.patientSex}
              onChange={(value) => onChange({ patientSex: value as WizardState["patientSex"] })}
              options={PATIENT_SEXES}
              placeholder="Select one"
            />
            <p className="mt-1 text-xs text-ink/50">Used for Mr./Ms. in narrative reports.</p>
          </div>
        </div>
      </Section>

      <Section title="Incident">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="dateOfInjury" required={!doiOptional && !state.dateOfInjuryUnknown}>
              Date of Injury / Loss
            </Label>
            <input
              id="dateOfInjury"
              type="date"
              max={maxDate}
              disabled={state.dateOfInjuryUnknown}
              value={state.dateOfInjury}
              onChange={(e) => onChange({ dateOfInjury: e.target.value })}
              className={INPUT}
            />
            <label className="mt-2 flex items-center gap-2 text-xs text-ink/70">
              <input
                type="checkbox"
                checked={state.dateOfInjuryUnknown}
                onChange={(e) =>
                  onChange({
                    dateOfInjuryUnknown: e.target.checked,
                    ...(e.target.checked ? { dateOfInjury: "" } : {}),
                  })
                }
                className="h-3.5 w-3.5 accent-emerald"
              />
              Unknown
            </label>
            <FieldError message={err("dateOfInjury")} />
          </div>
          <div>
            <Label htmlFor="insuredName">Defendant / Insured</Label>
            <input
              id="insuredName"
              value={state.insuredName}
              onChange={(e) => onChange({ insuredName: e.target.value })}
              className={INPUT}
            />
          </div>
          <div>
            <Label htmlFor="claimNumber">Claim Number</Label>
            <input
              id="claimNumber"
              value={state.claimNumber}
              onChange={(e) => onChange({ claimNumber: e.target.value })}
              className={INPUT}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="incidentDescription">Incident Description (case focus)</Label>
          <textarea
            id="incidentDescription"
            rows={2}
            value={state.incidentDescription}
            onChange={(e) => onChange({ incidentDescription: e.target.value })}
            placeholder="e.g. Restrained driver rear-ended by a pickup truck"
            className={INPUT}
          />
        </div>
      </Section>

      <Section title="Attorney & contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="attorneyName">Responsible Attorney</Label>
            <input
              id="attorneyName"
              value={state.attorneyName}
              onChange={(e) => onChange({ attorneyName: e.target.value })}
              className={INPUT}
            />
          </div>
          <div>
            <Label htmlFor="contactName">Contact Name</Label>
            <input
              id="contactName"
              value={state.contactName}
              onChange={(e) => onChange({ contactName: e.target.value })}
              className={INPUT}
            />
          </div>
          <div>
            <Label htmlFor="contactEmail">Contact Email</Label>
            <input
              id="contactEmail"
              type="email"
              value={state.contactEmail}
              onChange={(e) => onChange({ contactEmail: e.target.value })}
              className={INPUT}
            />
            {state.contactEmail !== "" && (
              <FieldError message={step1FieldError(state, "contactEmail")} />
            )}
          </div>
          <div>
            <Label htmlFor="contactPhone">Contact Phone</Label>
            <input
              id="contactPhone"
              value={state.contactPhone}
              onChange={(e) => onChange({ contactPhone: e.target.value })}
              className={INPUT}
            />
          </div>
        </div>
      </Section>

      <Section title="Instructions">
        <div>
          <Label htmlFor="caseOverview">Case Overview</Label>
          <textarea
            id="caseOverview"
            rows={2}
            value={state.caseOverview}
            onChange={(e) => onChange({ caseOverview: e.target.value })}
            className={INPUT}
          />
        </div>
        <div>
          <Label htmlFor="caseIssues">Case Issues and Focus</Label>
          <textarea
            id="caseIssues"
            rows={2}
            value={state.caseIssues}
            onChange={(e) => onChange({ caseIssues: e.target.value })}
            placeholder="Issues to review, number of issues, body regions of interest"
            className={INPUT}
          />
        </div>
        <div>
          <Label htmlFor="specificInstructions">Specific Instructions</Label>
          <textarea
            id="specificInstructions"
            rows={2}
            value={state.specificInstructions}
            onChange={(e) => onChange({ specificInstructions: e.target.value })}
            className={INPUT}
          />
        </div>
      </Section>
    </div>
  );
}
