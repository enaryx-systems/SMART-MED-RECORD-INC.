import { getColorForKey } from "@/lib/utils/entity-color";
import { initials } from "@/lib/utils/initials";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { usDate } from "@/lib/types/deliverable";
import { withExportText } from "@/lib/utils/export-text";
import { getDueUrgency, isResolvedStatus } from "@/lib/utils/due-urgency";
import type { CaseStatus } from "@/lib/types/portal";
import type { ReactNode } from "react";

/**
 * Coloured capsule tag — the one look for every status / category label.
 * Tinted background + hairline ring in the colour, a small dot, and the text
 * in a darker shade of the same colour so light hues stay readable.
 */
export function Tag({
  color,
  children,
  dot = true,
  icon,
  className = "",
}: {
  color: string;
  children: ReactNode;
  dot?: boolean;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold leading-5 ring-1 ring-inset ${className}`}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 20%, white)`,
        color: `color-mix(in srgb, ${color} 72%, black)`,
        // ring colour via CSS var used by Tailwind's ring utilities
        ["--tw-ring-color" as string]: `color-mix(in srgb, ${color} 45%, transparent)`,
      }}
    >
      {icon ??
        (dot && (
          <span
            className="h-2 w-2 shrink-0 rounded-full ring-2 ring-white/70"
            style={{ backgroundColor: color }}
          />
        ))}
      {children}
    </span>
  );
}

/** A person: small coloured initials circle + name. Same person, same colour. */
function PersonTagImpl({ name, id, role }: { name: string; id?: string | null; role?: string }) {
  const color = getColorForKey(id || name);
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-ink/80"
      title={name}
    >
      <span
        aria-hidden
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold"
        style={{
          backgroundColor: `color-mix(in srgb, ${color} 16%, white)`,
          color: `color-mix(in srgb, ${color} 80%, black)`,
        }}
      >
        {initials(name)}
      </span>
      {role && <span className="text-xs text-ink/45">{role}</span>}
      {name}
    </span>
  );
}

/** An organization / firm name in its own consistent colour (dot + tinted text). */
function EntityTextImpl({ name, colorKey }: { name: string; colorKey?: string | null }) {
  if (!name) return <span className="text-ink/35">—</span>;
  const color = getColorForKey(colorKey || name);
  return (
    <span className="inline-flex items-start gap-2 font-medium">
      <span
        aria-hidden
        className="mt-[7px] h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      <span style={{ color: `color-mix(in srgb, ${color} 85%, black)` }}>{name}</span>
    </span>
  );
}

const DUE_TONE = {
  overdue: { cls: "text-red-600", Icon: AlertTriangle },
  urgent: { cls: "text-orange-600", Icon: Clock },
  upcoming: { cls: "text-amber-600", Icon: Clock },
} as const;

/**
 * A deadline coloured by urgency: red = overdue, orange = due within 2 days,
 * amber = within 4, green = on track, grey = case finished (deadline moot).
 * The urgency wording is the tooltip and a small line underneath.
 */
function DueDateImpl({
  dueAt,
  status,
  showLabel = true,
}: {
  dueAt: string | null | undefined;
  status: CaseStatus;
  showLabel?: boolean;
}) {
  if (!dueAt) return <span className="text-ink/35">—</span>;
  const date = usDate(dueAt);
  if (isResolvedStatus(status))
    return (
      <span className="inline-flex items-center gap-1.5 tabular-nums text-ink/45" title="Completed">
        <CheckCircle2 size={13} className="shrink-0" />
        {date}
      </span>
    );
  const urgency = getDueUrgency(dueAt, status);
  if (!urgency)
    return (
      <span className="font-medium tabular-nums text-[#2F7A69]" title="On track">
        {date}
      </span>
    );
  const { cls, Icon } = DUE_TONE[urgency.level];
  return (
    <span className={`inline-flex flex-col ${cls}`} title={urgency.label}>
      <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
        <Icon size={13} className="shrink-0" />
        {date}
      </span>
      {showLabel && (
        <span className="pl-[19px] text-2xs font-medium opacity-80">{urgency.label}</span>
      )}
    </span>
  );
}

/** Downloads: these export as plain text. */
export const PersonTag = withExportText(PersonTagImpl, (p) => p.name);
export const EntityText = withExportText(EntityTextImpl, (p) => p.name);
export const DueDate = withExportText(DueDateImpl, (p) => (p.dueAt ? usDate(p.dueAt) : ""));
