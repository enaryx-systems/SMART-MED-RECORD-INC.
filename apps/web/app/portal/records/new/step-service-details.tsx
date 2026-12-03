import { DELIVERY_SPEEDS } from "@/lib/data/case-options";
import {
  SERVICE_BY_CODE,
  SERVICE_CATALOG,
  SERVICE_FAMILY_LABEL,
  SERVICE_NOTES,
  SERVICE_SUGGESTIONS,
  type ServiceFamily,
} from "@/lib/data/service-catalog";
import type { ServiceCode, ServiceOptions } from "@/lib/types/portal";
import { Chip } from "@/components/portal/button";
import {
  Checkbox,
  Field,
  FormCard,
  FormSection,
  RadioGroup,
  Textarea,
} from "@/components/portal/form-field";
import type { WizardState } from "./wizard-types";

const FAMILIES = Object.keys(SERVICE_FAMILY_LABEL) as ServiceFamily[];

function toggle(list: ServiceCode[], value: ServiceCode) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function StepServiceDetails({
  state,
  onChange,
}: {
  state: WizardState;
  onChange: (patch: Partial<WizardState>) => void;
}) {
  const selected = new Set(state.services);
  const suggestions = [
    ...new Set(
      state.services
        .flatMap((code) => SERVICE_SUGGESTIONS[code] ?? [])
        .filter((c) => !selected.has(c)),
    ),
  ];
  const notes = state.services
    .filter((code) => SERVICE_NOTES[code])
    .map((code) => ({ code, note: SERVICE_NOTES[code]! }));
  const setOption = (patch: ServiceOptions) =>
    onChange({ serviceOptions: { ...state.serviceOptions, ...patch } });

  return (
    <FormCard>
      <FormSection
        columns={1}
        title={
          <>
            Services <span className="text-red-500">*</span>
          </>
        }
        description={
          <>
            Each service is a separate deliverable you can download on its own.{" "}
            {state.services.length > 0 && (
              <span className="font-semibold text-emerald">{state.services.length} selected.</span>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-sm text-ink">
              <span>Often ordered together:</span>
              {suggestions.map((code) => (
                <Chip key={code} onClick={() => onChange({ services: [...state.services, code] })}>
                  + {SERVICE_BY_CODE[code].name}
                </Chip>
              ))}
            </div>
          )}

          {FAMILIES.map((family) => (
            <div key={family}>
              <p className="portal-label mb-2 text-emerald">{SERVICE_FAMILY_LABEL[family]}</p>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {SERVICE_CATALOG.filter((s) => s.family === family).map((service) => {
                  const checked = selected.has(service.code);
                  return (
                    <label
                      key={service.code}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors duration-fast ${
                        checked
                          ? "border-emerald bg-mint/30"
                          : "border-pine/15 hover:border-pine/40"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          onChange({ services: toggle(state.services, service.code) })
                        }
                        className="portal-checkbox mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink">{service.name}</span>
                          <span className="rounded bg-pine/10 px-1.5 py-0.5 text-2xs font-bold text-pine">
                            {service.trackerCode}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-xs text-ink/60">
                          {service.description}
                        </span>
                        <span className="mt-1 flex gap-1">
                          {service.formats.map((f) => (
                            <span
                              key={f}
                              className={`rounded px-1.5 py-0.5 text-2xs font-semibold ${
                                f === service.native ? "bg-emerald text-white" : "bg-mint text-pine"
                              }`}
                            >
                              {f}
                            </span>
                          ))}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          {notes.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-mint/40 px-4 py-2.5 text-xs text-pine">
              {notes.map(({ code, note }) => (
                <li key={code}>
                  <span className="font-semibold">{SERVICE_BY_CODE[code].name}:</span> {note}
                </li>
              ))}
            </ul>
          )}
        </div>
      </FormSection>

      <FormSection title="Options & delivery" columns={2}>
        {selected.has("MC") && (
          <Field label="Medical Chronology focus">
            <RadioGroup
              name="chronologyFocus"
              value={state.serviceOptions.chronologyFocus}
              options={[
                { value: "POST_INJURY", label: "Post-injury only" },
                { value: "PRIOR_AND_POST", label: "Prior + post-injury" },
              ]}
              onChange={(v) => setOption({ chronologyFocus: v })}
            />
          </Field>
        )}
        {selected.has("AT") && (
          <Field label="Accident Timeline layout">
            <RadioGroup
              name="accidentTimelineLayout"
              value={state.serviceOptions.accidentTimelineLayout}
              options={[
                { value: "PHASED", label: "Phased" },
                { value: "GRAPHIC", label: "Graphic" },
              ]}
              onChange={(v) => setOption({ accidentTimelineLayout: v })}
            />
          </Field>
        )}
        <Field label="Delivery Speed">
          <RadioGroup
            name="deliverySpeed"
            value={state.deliverySpeed}
            options={DELIVERY_SPEEDS}
            onChange={(v) => onChange({ deliverySpeed: v })}
          />
        </Field>
        <Field label="Reference">
          <div className="flex min-h-9 flex-wrap items-center gap-4">
            <Checkbox
              label="PDF Reference"
              checked={state.pdfReference}
              onChange={(e) => onChange({ pdfReference: e.target.checked })}
            />
            <Checkbox
              label="Bates Reference"
              checked={state.batesReference}
              onChange={(e) => onChange({ batesReference: e.target.checked })}
            />
          </div>
        </Field>
        <Field label="Other Services" htmlFor="otherServicesNote" span={2}>
          <Textarea
            id="otherServicesNote"
            value={state.otherServicesNote}
            onChange={(e) => onChange({ otherServicesNote: e.target.value })}
            placeholder="Anything not listed above (e.g. Life Care Plan support)"
          />
        </Field>
      </FormSection>
    </FormCard>
  );
}
