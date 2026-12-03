/**
 * Title block at the top of every portal page: a light, translucent card with
 * a thin brand accent and soft contour lines on the right.
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="portal-page-header relative overflow-hidden">
      {/* decoration */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(0,133,111,0.12),transparent_65%)]"
      />
      <svg
        aria-hidden
        className="pointer-events-none absolute -right-10 top-1/2 hidden h-[220px] w-[420px] -translate-y-1/2 text-pine/[0.07] sm:block"
        viewBox="0 0 420 220"
        fill="none"
      >
        {Array.from({ length: 9 }, (_, i) => (
          <ellipse
            key={i}
            cx="330"
            cy="110"
            rx={60 + i * 26}
            ry={34 + i * 14}
            stroke="currentColor"
            strokeWidth="1.2"
          />
        ))}
      </svg>
      <span
        aria-hidden
        className="absolute inset-y-5 left-0 w-1 rounded-r-full bg-gradient-to-b from-emerald to-pine"
      />

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="portal-page-title text-pine">{title}</h1>
          {description && <p className="portal-page-subtitle mt-1 text-ink/60">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
