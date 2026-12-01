import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatLongDate,
  formatMoney,
  formatPdfRef,
  formatUsDate,
  mmrStamp,
  parseMoney,
  parsePdfRef,
} from "../src/modules/workflow/formatting";
import {
  addBusinessDays,
  calculateEstimate,
  DEFAULT_RATES,
} from "../src/modules/workflow/estimate";

describe("PDF REF", () => {
  it("compacts consecutive pages into ranges", () => {
    assert.equal(formatPdfRef([4, 5, 6, 18, 19, 20, 21, 22, 23]), "4-6, 18-23");
    assert.equal(formatPdfRef([345]), "345");
    assert.equal(formatPdfRef([7, 3, 3, 4]), "3-4, 7");
    assert.equal(formatPdfRef([]), "");
  });

  it("parses ranges and lists back", () => {
    assert.deepEqual(parsePdfRef("4-6, 18"), [4, 5, 6, 18]);
    assert.deepEqual(parsePdfRef("19-23, 18"), [18, 19, 20, 21, 22, 23]);
    assert.deepEqual(parsePdfRef("6-4"), [4, 5, 6]);
    assert.deepEqual(parsePdfRef("abc, 0, 2"), [2]);
    assert.deepEqual(parsePdfRef("1-999999"), []);
  });
});

describe("dates and money", () => {
  it("formats US dates with 00/00/0000 for unknowns", () => {
    assert.equal(formatUsDate("2024-10-12"), "10/12/2024");
    assert.equal(formatUsDate("2024-10-12T00:00:00.000Z"), "10/12/2024");
    assert.equal(formatUsDate(null), "00/00/0000");
    assert.equal(formatUsDate("garbage"), "00/00/0000");
    assert.equal(formatLongDate("2024-10-12"), "October 12, 2024");
  });

  it("formats and parses money in cents", () => {
    assert.equal(formatMoney(466908), "$4,669.08");
    assert.equal(formatMoney(5), "$0.05");
    assert.equal(parseMoney("$4,669.08"), 466908);
    assert.equal(parseMoney("12"), 1200);
    assert.equal(parseMoney("1.234"), null);
  });

  it("stamps MMR pages 3 digits wide, growing past 999", () => {
    assert.equal(mmrStamp(1, 189), "001");
    assert.equal(mmrStamp(42, 1200), "0042");
  });
});

describe("estimate calculator", () => {
  it("uses 40/60 pages per hour and adds analysis time", () => {
    const r = calculateEstimate({
      focusPages: 400,
      nonFocusPages: 600,
      handwrittenPages: 0,
      poorQualityPages: 0,
      issuesToReview: 1,
      analysisMinutes: 60,
      hourlyRateCents: 5000,
      rushPct: 0,
    });
    assert.equal(r.totalPages, 1000);
    assert.equal(r.focusHours, 10);
    assert.equal(r.nonFocusHours, 10);
    assert.equal(r.totalHours, 21);
    assert.equal(r.hoursLow, 18.9);
    assert.equal(r.hoursHigh, 23.1);
    assert.equal(r.priceCents, 115500);
  });

  it("applies handwriting/quality uplift and rush, and never divides by zero", () => {
    const base = {
      focusPages: 100,
      nonFocusPages: 0,
      handwrittenPages: 100,
      poorQualityPages: 0,
      issuesToReview: 0,
      analysisMinutes: 0,
      hourlyRateCents: 10000,
      rushPct: 50,
    };
    const r = calculateEstimate(base);
    assert.equal(r.focusHours, 2.5);
    assert.equal(r.upliftHours, Math.round(2.5 * DEFAULT_RATES.handwrittenUpliftPct) / 100);
    assert.equal(r.handwrittenPct, 100);
    const zero = calculateEstimate({ ...base, focusPages: 0, handwrittenPages: 0 });
    assert.equal(zero.totalHours, 0);
    assert.equal(zero.priceCents, 0);
  });

  it("adds business days, skipping weekends", () => {
    // Friday 2026-12-04 + 1 business day = Monday 2026-12-07.
    const d = addBusinessDays(new Date("2026-12-04T12:00:00Z"), 1);
    assert.equal(d.toISOString().slice(0, 10), "2026-12-07");
  });
});
