import { getAuthToken } from "@/lib/auth/token";
import { ApiError, request } from "@/lib/api/client";
import type { Case, Paginated } from "@/lib/types/portal";
import type {
  AuditEntry,
  DeliverableContent,
  EmailLogEntry,
  EmailTemplate,
  ExportFormat,
  Lead,
  LineWorkspace,
  MissingRecord,
  PortalSettings,
  QaCheck,
  QueueLine,
  ReportRange,
  Reports,
  StaffOption,
} from "@/lib/types/deliverable";

// SOP workflow API: submit → estimate → assignment → production →
// review → final audit → delivery → follow-up → closure.

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export interface EstimateInput {
  focusPages: number;
  nonFocusPages: number;
  handwrittenPages: number;
  poorQualityPages: number;
  issuesToReview: number;
  analysisMinutes: number;
  hourlyRateCents?: number;
  comments?: string;
  lines?: { lineId: string; hoursLow?: number; hoursHigh?: number; priceCents?: number }[];
}

export const saveEstimate = (caseId: string, input: EstimateInput) =>
  request<Case>(`/cases/${caseId}/estimate`, { method: "PUT", body: JSON.stringify(input) });
export const holdCase = (caseId: string, reason: string) =>
  post<Case>(`/cases/${caseId}/hold`, { reason });
export const resumeCase = (caseId: string) => post<Case>(`/cases/${caseId}/resume`);
export const cancelCase = (caseId: string, reason: string) =>
  post<Case>(`/cases/${caseId}/cancel`, { reason });
/** Publishes deliverables, uploaded files and the invoice to the client, and emails them. */
export const sendToClient = (caseId: string) => post<Case>(`/cases/${caseId}/send-to-client`);
export const startProcessing = (caseId: string) => post<Case>(`/cases/${caseId}/start`);
export const runSweep = () => post<{ followUps: number; overdue: number }>(`/admin/sweep`);

export const fetchStaffOptions = () => request<StaffOption[]>("/staff/options");
export const assignLine = (
  lineId: string,
  input: {
    producerId?: string | null;
    reviewerId?: string | null;
    auditorId?: string | null;
    separationOverrideReason?: string;
  },
) => request<unknown>(`/lines/${lineId}/assign`, { method: "PATCH", body: JSON.stringify(input) });

export const acknowledgeLine = (lineId: string) => post<{ ok: true }>(`/lines/${lineId}/ack`);
export const submitLine = (lineId: string) => post<{ ok: true }>(`/lines/${lineId}/submit`);
export const reviewLine = (lineId: string, decision: "PASS" | "RETURN", notes?: string) =>
  post<{ ok: true }>(`/lines/${lineId}/review`, { decision, notes });
export const auditLine = (
  lineId: string,
  decision: "RELEASE" | "RETURN",
  readThrough: boolean,
  notes?: string,
) =>
  post<{ ok: true; passed: boolean; checks: QaCheck[] }>(`/lines/${lineId}/audit`, {
    decision,
    readThrough,
    notes,
  });
export const requestRevision = (lineId: string, text: string) =>
  post<{ ok: true }>(`/lines/${lineId}/revision`, { text });

export const fetchQueue = (as?: "producer" | "reviewer" | "auditor") =>
  request<{ active: QueueLine[]; done: QueueLine[] }>(`/work/queue${as ? `?as=${as}` : ""}`);

export const fetchWorkspace = (lineId: string) =>
  request<LineWorkspace>(`/lines/${lineId}/workspace`);
export const saveContent = (lineId: string, content: DeliverableContent, baseUpdatedAt: string) =>
  request<{ id: string; version: number; updatedAt: string; content: DeliverableContent }>(
    `/lines/${lineId}/content`,
    { method: "PUT", body: JSON.stringify({ content, baseUpdatedAt }) },
  );
export const addLineComment = (
  lineId: string,
  input: { text: string; anchor?: string; type?: string; internal?: boolean },
) => post<unknown>(`/lines/${lineId}/comments`, input);
export const toggleCommentResolved = (lineId: string, commentId: string) =>
  request<unknown>(`/lines/${lineId}/comments/${commentId}/resolve`, { method: "PATCH" });

export const generateMmr = (caseId: string) =>
  post<{ pageCount: number; skipped: string[] }>(`/cases/${caseId}/mmr/generate`);

const FILENAME_RE = /filename\*=UTF-8''([^;]+)/;

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};
/** Unique, typed name if the server's file name can't be read (never a bare "download"). */
function fallbackName(mime: string) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `Smart Med Records ${stamp}.${EXT[mime.split(";")[0]] ?? "bin"}`;
}

/** Authenticated binary fetch (exports, merged records). */
async function fetchBlob(path: string): Promise<{ blob: Blob; fileName: string }> {
  const token = await getAuthToken();
  const res = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.message ?? "Download failed.", res.status);
  }
  const match = FILENAME_RE.exec(res.headers.get("Content-Disposition") ?? "");
  const blob = await res.blob();
  return { blob, fileName: match ? decodeURIComponent(match[1]) : fallbackName(blob.type) };
}

export async function downloadExport(lineId: string, format: ExportFormat, version?: number) {
  const { blob, fileName } = await fetchBlob(
    `/lines/${lineId}/export?format=${format}${version ? `&version=${version}` : ""}`,
  );
  saveBlob(blob, fileName);
}

/** Hands a fetched file to the browser as a download. */
function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Downloads the case's Merged Medical Records PDF. */
export async function downloadMmr(caseId: string) {
  const { blob, fileName } = await fetchBlob(`/cases/${caseId}/mmr`);
  saveBlob(blob, fileName);
}

/** Which uploaded document sits on which MMR pages. */
export interface MmrContents {
  generatedAt: string | null;
  pageCount: number;
  documents: { fileName: string; start: number; end: number }[];
  skipped: string[];
}
export const fetchMmrContents = (caseId: string) =>
  request<MmrContents>(`/cases/${caseId}/mmr/contents`);

export async function fetchMmrUrl(caseId: string) {
  const { blob } = await fetchBlob(`/cases/${caseId}/mmr`);
  return URL.createObjectURL(blob);
}

// Missing records (Delivery Mail table).
export interface MissingRecordInput {
  period: string;
  provider?: string;
  needed: string;
  certainty: "CONFIRMATORY" | "PROBABLE";
  statement?: string;
  pageRefs?: number[];
}
export const fetchMissingRecords = (caseId: string) =>
  request<MissingRecord[]>(`/cases/${caseId}/missing-records`);
export const addMissingRecord = (caseId: string, input: MissingRecordInput) =>
  post<MissingRecord>(`/cases/${caseId}/missing-records`, input);
export const updateMissingRecord = (
  id: string,
  input: Partial<MissingRecordInput> & { status?: MissingRecord["status"] },
) =>
  request<MissingRecord>(`/missing-records/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
export const deleteMissingRecord = (id: string) =>
  request<unknown>(`/missing-records/${id}`, { method: "DELETE" });
export const requestMissingRecords = (caseId: string) =>
  post<{ requested: number }>(`/cases/${caseId}/missing-records/request`);
export const fetchCaseEmails = (caseId: string) =>
  request<EmailLogEntry[]>(`/cases/${caseId}/emails`);

// Leads, settings, templates, logs, reports.
export const submitLead = (input: Record<string, string>) => post<{ ok: true }>(`/leads`, input);
/** Portal "Request access": lands in Leads as a "Portal registration" for an admin to verify. */
export const requestAccess = (input: Record<string, string>) =>
  post<{ ok: true }>(`/leads`, { ...input, registration: true });
/** Approves a lead into a client login (existing firm, or a new one named after the lead's). */
export const approveLead = (
  id: string,
  input: { name: string; email: string; password: string; organizationId?: string },
) =>
  post<{ organization: { id: string; name: string }; user: { id: string; email: string } }>(
    `/admin/leads/${id}/approve`,
    input,
  );
export const fetchLeads = (params: { page?: number; status?: string; search?: string } = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.status) qs.set("status", params.status);
  if (params.search) qs.set("search", params.search);
  return request<Paginated<Lead>>(`/admin/leads?${qs.toString()}`);
};
export const addLead = (input: Record<string, string>) => post<Lead>(`/admin/leads`, input);
export const updateLead = (id: string, input: Partial<Pick<Lead, "status" | "notes" | "source">>) =>
  request<Lead>(`/admin/leads/${id}`, { method: "PATCH", body: JSON.stringify(input) });
export const convertLead = (id: string) =>
  post<{ id: string; name: string }>(`/admin/leads/${id}/convert`);

export const fetchSettings = () => request<PortalSettings>(`/admin/settings`);
export const updateSettings = (input: Partial<PortalSettings>) =>
  request<PortalSettings>(`/admin/settings`, { method: "PUT", body: JSON.stringify(input) });
export const fetchEmailTemplates = () => request<EmailTemplate[]>(`/admin/email-templates`);
export const updateEmailTemplate = (key: string, input: { subject: string; body: string }) =>
  request<EmailTemplate[]>(`/admin/email-templates/${key}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
export const resetEmailTemplate = (key: string) =>
  request<EmailTemplate[]>(`/admin/email-templates/${key}`, { method: "DELETE" });
export const fetchAuditLog = (page = 1, action?: string) =>
  request<Paginated<AuditEntry>>(
    `/admin/audit-log?page=${page}&pageSize=50${action ? `&action=${encodeURIComponent(action)}` : ""}`,
  );
export const fetchEmailLog = (page = 1) =>
  request<Paginated<EmailLogEntry>>(`/admin/email-log?page=${page}&pageSize=50`);
export const fetchReports = (range: ReportRange = "all") =>
  request<Reports>(`/admin/reports?range=${range}`);

// Fill a deliverable's template rows from the case's Indexing table.
export const PREFILL_SERVICES = new Set([
  "MC",
  "NS",
  "DL",
  "IME",
  "MO",
  "AT",
  "EXH",
  "IDX",
  "LOI",
  "TC",
  "PRE",
  "PAIN",
  "RAD",
  "PL",
]);
export const prefillFromIndex = (lineId: string, baseUpdatedAt?: string) =>
  post<{ added: number; skippedPrior: number }>(`/lines/${lineId}/prefill-index`, {
    baseUpdatedAt,
  });

/** The deliverable as a page (same layout as the Word/PDF download). */
export async function fetchPreviewHtml(lineId: string) {
  const token = await getAuthToken();
  const res = await fetch(`${API_URL}/lines/${lineId}/preview`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.message ?? "Preview failed.", res.status);
  }
  return res.text();
}

/** Coordinator adds a service (e.g. Medical Chronology) to a live case. */
export const addServiceToCase = (caseId: string, service: string) =>
  post<Case>(`/cases/${caseId}/services`, { service });
