import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import type { ServiceCode } from "@/lib/types/portal";
import { withExportText } from "@/lib/utils/export-text";

/** Ordered services as tracker-code chips (MC, NS, DL…), full name on hover. */
function ServiceChipsImpl({
  services,
  legacy = [],
}: {
  services: ServiceCode[];
  /** Free-text services from cases created before the catalog. */
  legacy?: string[];
}) {
  if (services.length === 0 && legacy.length === 0) return <span>—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {services.map((code) => (
        <span
          key={code}
          title={SERVICE_BY_CODE[code].name}
          className="rounded bg-mint px-1.5 py-0.5 text-xs font-semibold text-pine"
        >
          {SERVICE_BY_CODE[code].trackerCode}
        </span>
      ))}
      {legacy.map((name) => (
        <span
          key={name}
          title="Requested before the service catalog"
          className="rounded border border-dashed border-pine/30 px-1.5 py-0.5 text-xs text-ink/60"
        >
          {name}
        </span>
      ))}
    </span>
  );
}

/** Downloads: ServiceChips exports as plain text. */
export const ServiceChips = withExportText(ServiceChipsImpl, (p) =>
  [...p.services.map((c) => SERVICE_BY_CODE[c]?.trackerCode ?? c), ...(p.legacy ?? [])].join(", "),
);
