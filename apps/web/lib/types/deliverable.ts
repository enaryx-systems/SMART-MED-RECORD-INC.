import type { CaseStatus, LineStatus, PersonRef, Role, ServiceCode } from "@/lib/types/portal";

// Mirrors apps/api/src/modules/deliverables/content.ts — the structured
// document every service is edited as, inside the portal.

export interface Para {
  id: string;
  text: string;
  pageRefs: number[];
  comment?: string;
  verified?: boolean;
}

export interface Row {
  id: string;
  cells: Record<string, string>;
  pageRefs: number[];
  banner?: string;
  comment?: string;
  verified?: boolean;
}

export interface Column {
  key: string;
  header: string;
  width?: number;
  type?: "text" | "multiline" | "date" | "money" | "number";
  humanInput?: boolean;
}

export interface Field {
  key: string;
  label: string;
  value: string;
  multiline?: boolean;
  humanInput?: boolean;
  blankOk?: boolean;
}

export type Section =
  | { id: string; kind: "static"; title?: string; text: string }
  | {
      id: string;
      kind: "paragraphs";
      title: string;
      items: Para[];
      requirePdfRef?: boolean;
      refLabel?: string;
    }
  | { id: string; kind: "list"; title: string; items: Para[]; humanInput?: boolean }
  | { id: string; kind: "fields"; title?: string; fields: Field[] }
  | {
      id: string;
      kind: "table";
      title?: string;
      columns: Column[];
      rows: Row[];
      pdfRefHeader: string | null;
      serial?: boolean;
      fixedRows?: boolean;
    };

export interface DeliverableContent {
  schema: 1;
  service: ServiceCode;
  title: string;
  patient: string;
  confidential?: boolean;
  sections: Section[];
}

export interface QaCheck {
  key: string;
  label: string;
  passed: boolean;
  blocking: boolean;
  detail?: string;
}

export interface DeliverableComment {
  id: string;
  anchor: string | null;
  type: string;
  text: string;
  authorId: string;
  internal: boolean;
  resolved: boolean;
  createdAt: string;
}

export interface LineWorkspace {
  line: {
    id: string;
    service: ServiceCode;
    status: LineStatus;
    producerId: string | null;
    reviewerId: string | null;
    auditorId: string | null;
    producer: PersonRef | null;
    reviewer: PersonRef | null;
    auditor: PersonRef | null;
    sodOverrideReason: string | null;
    acknowledgedAt: string | null;
    currentVersion: number;
    case: {
      id: string;
      caseNumber: string;
      matterName: string;
      patientName: string | null;
      patientSex: "M" | "F" | "X" | null;
      patientDob: string | null;
      caseType: string;
      dateOfInjury: string | null;
      status: CaseStatus;
      organizationId: string;
      mmrPageCount: number;
      mmrGeneratedAt: string | null;
      dueAt: string | null;
    };
  };
  serviceName: string;
  formats: ExportFormat[];
  deliverable: {
    id: string;
    version: number;
    releasedAt: string | null;
    updatedAt: string;
    content: DeliverableContent | null;
  } | null;
  canEdit: boolean;
  versions: { id: string; version: number; releasedAt: string | null; updatedAt: string }[];
  comments: DeliverableComment[];
  reviews: {
    id: string;
    reviewerId: string;
    decision: "PASS" | "RETURN";
    notes: string | null;
    createdAt: string;
  }[];
  revisions: {
    id: string;
    requestedById: string;
    text: string;
    status: string;
    createdAt: string;
  }[];
  authors: { id: string; name: string; role: Role }[];
  qa: QaCheck[] | null;
}

export type ExportFormat = "XLSX" | "DOCX" | "PDF" | "PDF_LINKED";

export const FORMAT_LABEL: Record<ExportFormat, string> = {
  XLSX: "Excel",
  DOCX: "Word",
  PDF: "PDF",
  PDF_LINKED: "Hyperlinked PDF",
};

export interface QueueLine {
  id: string;
  service: ServiceCode;
  status: LineStatus;
  updatedAt: string;
  estHoursHigh: string | null;
  producer?: PersonRef | null;
  reviewer?: PersonRef | null;
  auditor?: PersonRef | null;
  case: {
    id: string;
    caseNumber: string;
    matterName: string;
    patientName?: string | null;
    dueAt: string | null;
    status: CaseStatus;
    mmrPageCount?: number;
    organization?: { name: string };
  };
}

export interface MissingRecord {
  id: string;
  caseId: string;
  period: string;
  provider: string | null;
  needed: string;
  certainty: "CONFIRMATORY" | "PROBABLE";
  statement: string | null;
  pageRefs: number[];
  status: "OPEN" | "REQUESTED" | "RECEIVED" | "DISMISSED";
  createdAt: string;
}

export interface StaffOption {
  id: string;
  name: string;
  role: Role;
  specialty: string | null;
  load: { lines: number; hours: number };
}

export interface Lead {
  id: string;
  name: string;
  firm: string;
  email: string;
  phone: string | null;
  practiceArea: string | null;
  caseVolume: string | null;
  message: string | null;
  source: string;
  status: "NEW" | "CONTACTED" | "CONVERTED" | "LOST" | "REJECTED";
  notes: string | null;
  createdAt: string;
}

export interface EmailTemplate {
  key: string;
  label: string;
  subject: string;
  body: string;
  customized: boolean;
  defaultSubject: string;
  defaultBody: string;
}

export interface PortalSettings {
  rates: {
    focusPagesPerHour: number;
    nonFocusPagesPerHour: number;
    handwrittenUpliftPct: number;
    poorQualityUpliftPct: number;
    bandPct: number;
  };
  hourlyRateCents: number;
  rushPct: number;
  slaBusinessDays: number;
  rushSlaBusinessDays: number;
  followUpDays: number;
  paymentReminderDays: number[];
  gapThresholdDays: number;
  lockDeliverablesUntilPaid: boolean;
}

export interface AuditEntry {
  id: string;
  action: string;
  target: string | null;
  caseId: string | null;
  ip: string | null;
  createdAt: string;
  actor: { id: string; name: string; role: Role } | null;
}

export interface EmailLogEntry {
  id: string;
  caseId: string | null;
  templateKey: string;
  to: string;
  subject: string;
  status: string;
  createdAt: string;
  case?: { caseNumber: string } | null;
}

export type ReportRange = "30d" | "90d" | "12m" | "all";

/** GET /admin/reports — metrics are null when there's nothing to measure yet. */
export interface Reports {
  range: ReportRange;
  from: string | null;
  deliveredCases: number;
  avgTurnaroundDays: number | null;
  onTimePct: number | null;
  firstPassPct: number | null;
  reviewCount: number;
  revenueCents: number;
  invoicedCents: number;
  collectedCents: number;
  openCases: number;
  overdueCases: number;
  granularity: "week" | "month";
  trend: { start: string; delivered: number; revenueCents: number }[];
  byService: { service: ServiceCode; count: number }[];
  byFirm: {
    firm: string;
    cases: number;
    avgTurnaroundDays: number | null;
    onTimePct: number | null;
    revenueCents: number;
    collectedCents: number;
  }[];
}

// ------------------------------------------------------------ helpers

/** [4,5,6,18] → "4-6, 18" (mirrors the API formatter). */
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

/** "4-6, 18" → [4,5,6,18]. */
export function parsePdfRef(text: string): number[] {
  const pages = new Set<number>();
  for (const part of text.split(/[,;\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    if (hi - lo > 5000) continue;
    for (let p = lo; p <= hi; p++) if (p > 0) pages.add(p);
  }
  return [...pages].sort((x, y) => x - y);
}

export function formatCents(cents: number | null | undefined) {
  if (cents == null) return "—";
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** ISO date → MM/DD/YYYY, read in UTC (DATE columns). */
export function usDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${m}/${d}/${y}`;
}

let seq = 0;
export function newId(prefix = "r") {
  seq = (seq + 1) % 1_000_000;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Today's date as YYYY-MM-DD in the user's own timezone (for date inputs). */
export function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
