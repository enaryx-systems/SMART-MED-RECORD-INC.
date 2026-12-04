import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buckets,
  buildReport,
  rangeStart,
  type ReportCase,
} from "../src/modules/operations/reports";

const NOW = new Date("2026-12-03T12:00:00Z");
const d = (iso: string) => new Date(`${iso}T12:00:00Z`);
const orgs = new Map([
  ["a", "Alpha Law"],
  ["b", "Beta Legal"],
]);

function kase(over: Partial<ReportCase>): ReportCase {
  return {
    status: "DELIVERED",
    organizationId: "a",
    submittedAt: d("2026-11-01"),
    deliveredAt: d("2026-11-05"),
    dueAt: d("2026-11-10"),
    estimatePriceCents: 10_000,
    services: ["MC"],
    invoiced: null,
    ...over,
  };
}

describe("reports", () => {
  it("reports null (not 0) for metrics with nothing to measure", () => {
    const r = buildReport("30d", [], [], orgs, NOW);
    assert.equal(r.deliveredCases, 0);
    assert.equal(r.avgTurnaroundDays, null);
    assert.equal(r.onTimePct, null);
    assert.equal(r.firstPassPct, null);
  });

  it("only counts cases delivered inside the window", () => {
    const r = buildReport(
      "30d",
      [kase({}), kase({ submittedAt: d("2026-08-01"), deliveredAt: d("2026-08-10") })],
      [],
      orgs,
      NOW,
    );
    assert.equal(r.deliveredCases, 1);
    assert.equal(
      buildReport("all", [kase({}), kase({ deliveredAt: d("2026-08-10") })], [], orgs, NOW)
        .deliveredCases,
      2,
    );
  });

  it("computes turnaround, on-time over cases with a due date, and first-pass", () => {
    const r = buildReport(
      "90d",
      [
        kase({}), // 4 days, on time
        kase({ deliveredAt: d("2026-11-15") }), // 14 days, late
        kase({ dueAt: null, deliveredAt: d("2026-11-07") }), // 6 days, no due date
      ],
      [
        { decision: "PASS", createdAt: d("2026-11-04") },
        { decision: "PASS", createdAt: d("2026-11-04") },
        { decision: "RETURN", createdAt: d("2026-11-04") },
        { decision: "PASS", createdAt: d("2026-01-01") }, // outside window
      ],
      orgs,
      NOW,
    );
    assert.equal(r.avgTurnaroundDays, 8);
    assert.equal(r.onTimePct, 50);
    assert.equal(r.firstPassPct, 67);
    assert.equal(r.reviewCount, 3);
  });

  it("uses the invoiced amount when invoiced, otherwise the estimate; collected = paid only", () => {
    const r = buildReport(
      "all",
      [
        kase({ invoiced: { amountCents: 12_500, paid: true } }),
        kase({ invoiced: { amountCents: 8_000, paid: false }, organizationId: "b" }),
        kase({ estimatePriceCents: 5_000 }),
      ],
      [],
      orgs,
      NOW,
    );
    assert.equal(r.revenueCents, 25_500);
    assert.equal(r.invoicedCents, 20_500);
    assert.equal(r.collectedCents, 12_500);
    const alpha = r.byFirm.find((f) => f.firm === "Alpha Law")!;
    assert.deepEqual([alpha.cases, alpha.revenueCents, alpha.collectedCents], [2, 17_500, 12_500]);
  });

  it("counts open and overdue cases regardless of the window", () => {
    const r = buildReport(
      "30d",
      [
        kase({ status: "IN_PROCESSING", deliveredAt: null, dueAt: d("2026-12-01") }),
        kase({ status: "UNDER_REVIEW", deliveredAt: null, dueAt: d("2026-12-20") }),
        kase({ status: "CANCELED", deliveredAt: null, dueAt: d("2026-01-01") }),
      ],
      [],
      orgs,
      NOW,
    );
    assert.equal(r.openCases, 2);
    assert.equal(r.overdueCases, 1);
  });

  it("builds contiguous buckets, including empty ones, and places deliveries in them", () => {
    const r = buildReport(
      "12m",
      [kase({ deliveredAt: d("2026-02-10") }), kase({ deliveredAt: d("2026-11-05") })],
      [],
      orgs,
      NOW,
    );
    assert.equal(r.granularity, "month");
    assert.equal(r.trend.length, 12);
    assert.equal(r.trend[0].start, "2026-01-01T00:00:00.000Z");
    assert.equal(
      r.trend.reduce((s, t) => s + t.delivered, 0),
      2,
    );
    assert.equal(r.trend.find((t) => t.start.startsWith("2026-02"))!.delivered, 1);
    assert.equal(r.trend.find((t) => t.start.startsWith("2026-06"))!.delivered, 0);
  });

  it("uses Monday-start weeks for short windows", () => {
    const { granularity, starts } = buckets("30d", rangeStart("30d", NOW)!, NOW);
    assert.equal(granularity, "week");
    assert.ok(starts.every((s) => s.getUTCDay() === 1));
    assert.ok(starts.length >= 5 && starts.length <= 6);
  });
});
