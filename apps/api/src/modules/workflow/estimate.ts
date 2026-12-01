// Estimate Calculator (Indexing workbook sheet / Build Spec §7.4.4) as a pure
// function, so the portal, the XLSX export and tests all agree on the maths.

export interface EstimateRates {
  focusPagesPerHour: number;
  nonFocusPagesPerHour: number;
  /** Extra time, as a % of reading time, for handwritten pages. */
  handwrittenUpliftPct: number;
  /** Extra time, as a % of reading time, for poor-quality pages. */
  poorQualityUpliftPct: number;
  /** Width of the low–high band around the point estimate, in %. */
  bandPct: number;
}

export const DEFAULT_RATES: EstimateRates = {
  focusPagesPerHour: 40,
  nonFocusPagesPerHour: 60,
  handwrittenUpliftPct: 25,
  poorQualityUpliftPct: 15,
  bandPct: 10,
};

export interface EstimateInputs {
  focusPages: number;
  nonFocusPages: number;
  handwrittenPages: number;
  poorQualityPages: number;
  issuesToReview: number;
  /** "Time taken for analysing", in minutes (default 60). */
  analysisMinutes: number;
  /** Hourly rate in cents, used for the price. */
  hourlyRateCents: number;
  /** Rush surcharge in %, applied to the price. */
  rushPct: number;
  comments?: string;
}

export interface EstimateResult {
  totalPages: number;
  focusHours: number;
  nonFocusHours: number;
  upliftHours: number;
  analysisHours: number;
  totalHours: number;
  hoursLow: number;
  hoursHigh: number;
  handwrittenPct: number;
  poorQualityPct: number;
  priceCents: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const safeDiv = (a: number, b: number) => (b > 0 ? a / b : 0);

export function calculateEstimate(
  inputs: EstimateInputs,
  rates: EstimateRates = DEFAULT_RATES,
): EstimateResult {
  const totalPages = inputs.focusPages + inputs.nonFocusPages;
  const focusHours = safeDiv(inputs.focusPages, rates.focusPagesPerHour);
  const nonFocusHours = safeDiv(inputs.nonFocusPages, rates.nonFocusPagesPerHour);
  const reading = focusHours + nonFocusHours;
  const hwShare = safeDiv(inputs.handwrittenPages, totalPages);
  const pqShare = safeDiv(inputs.poorQualityPages, totalPages);
  const upliftHours =
    reading * hwShare * (rates.handwrittenUpliftPct / 100) +
    reading * pqShare * (rates.poorQualityUpliftPct / 100);
  const analysisHours = inputs.analysisMinutes / 60;
  const totalHours = reading + upliftHours + analysisHours;
  const band = rates.bandPct / 100;
  const hoursHigh = round2(totalHours * (1 + band));
  const price = hoursHigh * inputs.hourlyRateCents * (1 + inputs.rushPct / 100);

  return {
    totalPages,
    focusHours: round2(focusHours),
    nonFocusHours: round2(nonFocusHours),
    upliftHours: round2(upliftHours),
    analysisHours: round2(analysisHours),
    totalHours: round2(totalHours),
    hoursLow: round2(totalHours * (1 - band)),
    hoursHigh,
    handwrittenPct: round2(hwShare * 100),
    poorQualityPct: round2(pqShare * 100),
    // Quote against the high end so the client is never billed above it.
    priceCents: Math.round(price),
  };
}

/** Adds N business days (Mon–Fri) to a date, for the EDD. */
export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d;
}
