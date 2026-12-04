import type { CaseStatus, ServiceCode } from "@prisma/client";

// Admin Reports: pure aggregation over already-loaded rows (no DB), so the
// numbers are unit-tested directly. OperationsService loads the rows.

export const REPORT_RANGES = ["30d", "90d", "12m", "all"] as const;
export type ReportRange = (typeof REPORT_RANGES)[number];

const DAY = 86_400_000;

/** Statuses of a case that is in the pipeline (submitted, not yet delivered). */
const OPEN = new Set<CaseStatus>([
  "RECORDS_REQUESTED",
  "RECORDS_RECEIVED",
  "AWAITING_APPROVAL",
  "APPROVED_ASSIGNED",
  "IN_PROCESSING",
  "UNDER_REVIEW",
  "FINAL_AUDIT",
  "ON_HOLD",
]);

export interface ReportCase {
  status: CaseStatus;
  organizationId: string;
  submittedAt: Date | null;
  deliveredAt: Date | null;
  dueAt: Date | null;
  estimatePriceCents: number | null;
  services: ServiceCode[];
  /** The case's invoice line, when it has been invoiced. */
  invoiced: { amountCents: number; paid: boolean } | null;
}

export interface ReportReview {
  decision: string;
  createdAt: Date;
}

/** Start of the reporting window, or null for all time. */
export function rangeStart(range: ReportRange, now: Date): Date | null {
  switch (range) {
    case "30d":
      return new Date(now.getTime() - 30 * DAY);
    case "90d":
      return new Date(now.getTime() - 90 * DAY);
    case "12m":
      return new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth() + 1, 1));
    case "all":
      return null;
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const avg = (xs: number[]) =>
  xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

const turnaroundDays = (c: ReportCase) =>
  c.submittedAt && c.deliveredAt ? (c.deliveredAt.getTime() - c.submittedAt.getTime()) / DAY : null;
const isOnTime = (c: ReportCase) => !!(c.dueAt && c.deliveredAt && c.deliveredAt <= c.dueAt);
/** Invoiced amount when invoiced, otherwise the internal estimate. */
const revenueOf = (c: ReportCase) => c.invoiced?.amountCents ?? c.estimatePriceCents ?? 0;

/** Monday 00:00 UTC of the week containing d. */
function weekStart(d: Date) {
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
}
const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/**
 * Contiguous time buckets from `from` to `now` (empty periods included, so the
 * trend shows gaps honestly): weeks for short windows, months otherwise.
 */
export function buckets(range: ReportRange, from: Date, now: Date) {
  const weekly = range === "30d" || range === "90d";
  const out: Date[] = [];
  let cur = weekly ? weekStart(from) : monthStart(from);
  while (cur <= now) {
    out.push(cur);
    cur = weekly
      ? new Date(cur.getTime() + 7 * DAY)
      : new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1));
  }
  return { granularity: weekly ? ("week" as const) : ("month" as const), starts: out };
}

export function buildReport(
  range: ReportRange,
  cases: ReportCase[],
  reviews: ReportReview[],
  orgName: Map<string, string>,
  now: Date,
) {
  const start = rangeStart(range, now);
  const inRange = (d: Date | null) => !!d && (!start || d >= start) && d <= now;

  const delivered = cases.filter((c) => inRange(c.deliveredAt));
  const turnarounds = delivered.map(turnaroundDays).filter((d): d is number => d !== null);
  const withDue = delivered.filter((c) => c.dueAt);

  const periodReviews = reviews.filter((r) => inRange(r.createdAt));
  const passes = periodReviews.filter((r) => r.decision === "PASS").length;
  const returns = periodReviews.filter((r) => r.decision === "RETURN").length;

  const open = cases.filter((c) => OPEN.has(c.status));

  // Trend: from the window start (or the first delivery, for all time).
  const firstDelivery = delivered.reduce<Date | null>(
    (min, c) => (!min || c.deliveredAt! < min ? c.deliveredAt : min),
    null,
  );
  const { granularity, starts } = buckets(range, start ?? firstDelivery ?? now, now);
  const trend = starts.map((s) => ({ start: s.toISOString(), delivered: 0, revenueCents: 0 }));
  for (const c of delivered) {
    let i = starts.length - 1;
    while (i > 0 && c.deliveredAt! < starts[i]) i--;
    trend[i].delivered++;
    trend[i].revenueCents += revenueOf(c);
  }

  const byService = new Map<ServiceCode, number>();
  for (const c of delivered)
    for (const s of c.services) byService.set(s, (byService.get(s) ?? 0) + 1);

  const firms = new Map<string, ReportCase[]>();
  for (const c of delivered)
    firms.set(c.organizationId, [...(firms.get(c.organizationId) ?? []), c]);

  return {
    range,
    from: start?.toISOString() ?? null,
    deliveredCases: delivered.length,
    avgTurnaroundDays: avg(turnarounds),
    onTimePct: pct(withDue.filter(isOnTime).length, withDue.length),
    firstPassPct: pct(passes, passes + returns),
    reviewCount: passes + returns,
    revenueCents: delivered.reduce((s, c) => s + revenueOf(c), 0),
    invoicedCents: delivered.reduce((s, c) => s + (c.invoiced?.amountCents ?? 0), 0),
    collectedCents: delivered.reduce(
      (s, c) => s + (c.invoiced?.paid ? c.invoiced.amountCents : 0),
      0,
    ),
    openCases: open.length,
    overdueCases: open.filter((c) => c.dueAt && c.dueAt < now).length,
    granularity,
    trend,
    byService: [...byService.entries()]
      .map(([service, count]) => ({ service, count }))
      .sort((a, b) => b.count - a.count),
    byFirm: [...firms.entries()]
      .map(([id, list]) => {
        const due = list.filter((c) => c.dueAt);
        return {
          firm: orgName.get(id) ?? id,
          cases: list.length,
          avgTurnaroundDays: avg(list.map(turnaroundDays).filter((d): d is number => d !== null)),
          onTimePct: pct(due.filter(isOnTime).length, due.length),
          revenueCents: list.reduce((s, c) => s + revenueOf(c), 0),
          collectedCents: list.reduce(
            (s, c) => s + (c.invoiced?.paid ? c.invoiced.amountCents : 0),
            0,
          ),
        };
      })
      .sort((a, b) => b.cases - a.cases),
  };
}

export type Report = ReturnType<typeof buildReport>;
