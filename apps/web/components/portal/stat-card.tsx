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
    <div className="portal-card portal-card-pad flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
          <span className="truncate text-sm font-medium text-ink/60">{label}</span>
        </div>
        {Icon && (
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ backgroundColor: `${color}14`, color }}
          >
            <Icon size={16} strokeWidth={1.75} />
          </span>
        )}
      </div>
      <div>
        <div className="portal-stat font-medium tabular-nums text-ink">{value}</div>
        {hint && <div className="mt-0.5 text-xs text-ink/45">{hint}</div>}
      </div>
    </div>
  );
}
