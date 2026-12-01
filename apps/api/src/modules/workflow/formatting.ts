// Shared deliverable conventions (Build Spec §3): dates, PDF REF, money.

/** [4,5,6,18,19,20,21,22,23] → "4-6, 18-23". Keeps first-seen order of runs. */
export function formatPdfRef(pages: number[]): string {
  const unique = [...new Set(pages.filter((p) => Number.isInteger(p) && p > 0))].sort(
    (a, b) => a - b,
  );
  const runs: string[] = [];
  for (let i = 0; i < unique.length; i++) {
    const start = unique[i];
    let end = start;
    while (i + 1 < unique.length && unique[i + 1] === end + 1) end = unique[++i];
    runs.push(start === end ? `${start}` : `${start}-${end}`);
  }
  return runs.join(", ");
}

/** "4-6, 18" → [4,5,6,18]. Ignores junk; caps ranges to avoid huge arrays. */
export function parsePdfRef(text: string, maxPage = 100_000): number[] {
  const pages = new Set<number>();
  for (const part of text.split(/[,;\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    if (hi > maxPage || hi - lo > 5000) continue;
    for (let p = lo; p <= hi; p++) if (p > 0) pages.add(p);
  }
  return [...pages].sort((x, y) => x - y);
}

/** ISO date (YYYY-MM-DD…) → MM/DD/YYYY; missing/invalid → 00/00/0000. */
export function formatUsDate(iso: string | Date | null | undefined): string {
  if (!iso) return "00/00/0000";
  const s = typeof iso === "string" ? iso : iso.toISOString();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : "00/00/0000";
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** ISO date → "October 12, 2024" (narrative prose). */
export function formatLongDate(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const s = typeof iso === "string" ? iso : iso.toISOString();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return "";
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** 466908 → "$4,669.08". */
export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** "$4,669.08" / "4669.08" → 466908; invalid → null. */
export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/** 3-digit zero-padded MMR page stamp, widening past 999. */
export function mmrStamp(page: number, totalPages: number): string {
  return String(page).padStart(Math.max(3, String(totalPages).length), "0");
}
