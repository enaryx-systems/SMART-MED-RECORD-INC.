import type { LucideIcon } from "lucide-react";

/**
 * KPI tile. The number is neutral ink (never coloured); `color` only tints the
 * small status dot and the icon chip, so a row of tiles reads calmly.
 */
export function StatCard({
  label,
  value,
  color,
  icon: Icon,
  hint,
}: {
  label: string;
  value: number | string;
  color: string;
  icon?: LucideIcon;
  /** Optional small line under the number (e.g. "this month"). */
  hint?: string;
}) {
  return (
    <div className="portal-card flex min-w-0 flex-col gap-2 p-3 sm:gap-3 sm:p-5">
      <div className="flex items-start justify-between gap-2 sm:items-center sm:gap-3">
        <div className="flex min-w-0 items-start gap-1.5 sm:items-center sm:gap-2">
          <span
            className="mt-1.5 h-2 w-2 shrink-0 rounded-full sm:mt-0"
            style={{ backgroundColor: color }}
          />
          <span className="line-clamp-2 text-xs font-medium leading-snug text-ink/60 sm:truncate sm:text-sm">
            {label}
          </span>
        </div>
        {Icon && (
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8"
            style={{ backgroundColor: `${color}14`, color }}
          >
            <Icon size={16} strokeWidth={1.75} />
          </span>
        )}
      </div>
      <div>
        <div className="portal-stat break-words font-medium tabular-nums text-ink">{value}</div>
        {hint && <div className="mt-0.5 text-2xs leading-snug text-ink/45 sm:text-xs">{hint}</div>}
      </div>
    </div>
  );
}
