interface Slice {
  label: string;
  value: number;
  color: string;
}

/**
 * Thin ring chart with the total in the centre and a legend that shows each
 * slice's count and share.
 */
export function DonutChart({
  slices,
  totalLabel = "Total",
}: {
  slices: Slice[];
  totalLabel?: string;
}) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 62;
  const stroke = 14;
  const gap = slices.filter((s) => s.value > 0).length > 1 ? 2 : 0; // hairline between slices
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-8">
      <div className="relative shrink-0">
        <svg viewBox="0 0 160 160" className="h-32 w-32 -rotate-90 sm:h-40 sm:w-40">
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#EEF3F1" strokeWidth={stroke} />
          {total > 0 &&
            slices
              .filter((s) => s.value > 0)
              .map((s) => {
                const dash = (s.value / total) * circumference;
                const circle = (
                  <circle
                    key={s.label}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={stroke}
                    strokeDasharray={`${Math.max(0, dash - gap)} ${circumference - dash + gap}`}
                    strokeDashoffset={-offset}
                  >
                    <title>
                      {s.label}: {s.value}
                    </title>
                  </circle>
                );
                offset += dash;
                return circle;
              })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-medium tabular-nums text-ink sm:text-h5">{total}</span>
          <span className="text-2xs uppercase tracking-wide text-ink/45">{totalLabel}</span>
        </div>
      </div>
      <ul className="w-full divide-y divide-pine/5">
        {slices.map((s) => (
          <li key={s.label} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2 text-ink/70">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span className="truncate">{s.label}</span>
            </span>
            <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
              <span className="font-medium text-ink">{s.value}</span>
              <span className="w-10 text-right text-xs text-ink/45">
                {total ? Math.round((s.value / total) * 100) : 0}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
