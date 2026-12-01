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
import type { WizardState } from "./wizard-types";

const FAMILIES = Object.keys(SERVICE_FAMILY_LABEL) as ServiceFamily[];

function toggle(list: ServiceCode[], value: ServiceCode) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function OptionRadios<K extends keyof ServiceOptions>({
  label,
  name,
  value,
  options,
  onChange,
}: {
  label: string;
  name: K;
  value: ServiceOptions[K];
  options: { value: NonNullable<ServiceOptions[K]>; label: string }[];
  onChange: (value: NonNullable<ServiceOptions[K]>) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-ink">{label}</p>
      <div className="flex flex-wrap gap-4">
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm text-ink">
            <input
              type="radio"
              name={name}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="h-4 w-4 accent-emerald"
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  );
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
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-ink">
          Services <span className="text-red-500">*</span>
        </p>
        <p className="mt-1 text-xs text-ink/60">
          Each service is a separate deliverable you can download on its own.{" "}
          {state.services.length > 0 && (
            <span className="font-semibold text-emerald">{state.services.length} selected.</span>
          )}
        </p>
      </div>

      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-ink">
          <span>Often ordered together:</span>
          {suggestions.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onChange({ services: [...state.services, code] })}
              className="rounded-full border border-pine/30 bg-white px-3 py-1 text-xs font-semibold text-pine hover:bg-mint/40"
            >
              + {SERVICE_BY_CODE[code].name}
            </button>
          ))}
        </div>
      )}

      {FAMILIES.map((family) => (
        <div key={family}>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald">
            {SERVICE_FAMILY_LABEL[family]}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {SERVICE_CATALOG.filter((s) => s.family === family).map((service) => {
              const checked = selected.has(service.code);
              return (
                <label
                  key={service.code}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white px-4 py-3 text-sm transition-colors duration-fast ${
                    checked ? "border-emerald bg-mint/30" : "hover:border-pine/40"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange({ services: toggle(state.services, service.code) })}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-emerald"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{service.name}</span>
                      <span className="rounded bg-pine/10 px-1.5 py-0.5 text-[10px] font-bold text-pine">
                        {service.trackerCode}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-ink/60">{service.description}</span>
                    <span className="mt-1 flex gap-1">
                      {service.formats.map((f) => (
                        <span
                          key={f}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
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
        <ul className="space-y-1 rounded-xl bg-mint/40 px-4 py-3 text-xs text-pine">
          {notes.map(({ code, note }) => (
            <li key={code}>
              <span className="font-semibold">{SERVICE_BY_CODE[code].name}:</span> {note}
            </li>
          ))}
        </ul>
      )}

      {(selected.has("MC") || selected.has("AT")) && (
        <div className="grid gap-5 rounded-xl border bg-white px-4 py-4 sm:grid-cols-2">
          {selected.has("MC") && (
            <OptionRadios
              label="Medical Chronology focus"
              name="chronologyFocus"
              value={state.serviceOptions.chronologyFocus}
              options={[
                { value: "POST_INJURY", label: "Post-injury only" },
                { value: "PRIOR_AND_POST", label: "Prior + post-injury" },
              ]}
              onChange={(v) => setOption({ chronologyFocus: v })}
            />
          )}
          {selected.has("AT") && (
            <OptionRadios
              label="Accident Timeline layout"
              name="accidentTimelineLayout"
              value={state.serviceOptions.accidentTimelineLayout}
              options={[
                { value: "PHASED", label: "Phased" },
                { value: "GRAPHIC", label: "Graphic" },
              ]}
              onChange={(v) => setOption({ accidentTimelineLayout: v })}
            />
          )}
        </div>
      )}

      <div>
        <label className="mb-2 block text-sm font-semibold text-ink" htmlFor="otherServicesNote">
          Other Services
        </label>
        <textarea
          id="otherServicesNote"
          rows={2}
          value={state.otherServicesNote}
          onChange={(e) => onChange({ otherServicesNote: e.target.value })}
          placeholder="Anything not listed above (e.g. Life Care Plan support)"
          className="w-full rounded-xl border-2 border-pine/25 bg-white px-4 py-3 outline-none focus:border-emerald focus:shadow-[0_0_0_3px_rgba(0,133,111,0.09)]"
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-semibold text-ink">Delivery Speed</p>
          <div className="flex gap-4">
            {DELIVERY_SPEEDS.map((speed) => (
              <label key={speed.value} className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="radio"
                  name="deliverySpeed"
                  checked={state.deliverySpeed === speed.value}
                  onChange={() => onChange({ deliverySpeed: speed.value })}
                  className="h-4 w-4 accent-emerald"
                />
                {speed.label}
              </label>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-ink">Reference</p>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={state.pdfReference}
                onChange={(e) => onChange({ pdfReference: e.target.checked })}
                className="h-4 w-4 accent-emerald"
              />
              PDF Reference
            </label>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={state.batesReference}
                onChange={(e) => onChange({ batesReference: e.target.checked })}
                className="h-4 w-4 accent-emerald"
              />
              Bates Reference
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
