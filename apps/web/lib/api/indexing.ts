import { getAuthToken } from "@/lib/auth/token";
import { ApiError, request } from "@/lib/api/client";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

export interface IndexEntry {
  id: string;
  caseId: string;
  date: string | null;
  dateUnknown: boolean;
  provider: string;
  occurrence: string;
  occurrenceDetail: string | null;
  pageRefs: number[];
  pageCount: number;
  focus: boolean;
  handwritten: string | null;
  duplicateOf: string | null;
  generalComment: string | null;
  codedById: string | null;
  createdAt: string;
}

export interface IndexSummary {
  totalPages: number;
  focusPages: number;
  nonFocusPages: number;
  handwrittenPages: number;
  handwrittenPct: number;
  poorQualityPages: number;
  poorQualityPct: number;
  duplicatePages: number;
  indexedPages: number;
  unindexed: string;
  unindexedCount: number;
  phaseIV: {
    type: string;
    pages: number;
    focusPages: number;
    nonFocusPages: number;
    focusHours: number;
    nonFocusHours: number;
    totalHours: number;
  }[];
}

export interface CaseIndex {
  entries: IndexEntry[];
  summary: IndexSummary;
  caseType: string;
  mmrPageCount: number;
  documentTypes: string[];
  handwritingOptions: string[];
  providers: { case: string[]; other: string[] };
  coders: { id: string; name: string }[];
  rates: { focus: number; nonFocus: number };
}

export interface IndexEntryInput {
  date: string | null;
  dateUnknown: boolean;
  provider: string;
  occurrence: string;
  occurrenceDetail: string | null;
  pageRefs: number[];
  focus: boolean;
  handwritten: string | null;
  duplicateOf: string | null;
  generalComment: string | null;
  codedById: string | null;
}

export const fetchCaseIndex = (caseId: string) => request<CaseIndex>(`/cases/${caseId}/index`);
export const addIndexEntry = (caseId: string, input: IndexEntryInput) =>
  request<IndexEntry>(`/cases/${caseId}/index`, { method: "POST", body: JSON.stringify(input) });
export const updateIndexEntry = (id: string, input: IndexEntryInput) =>
  request<IndexEntry>(`/index-entries/${id}`, { method: "PATCH", body: JSON.stringify(input) });
export const deleteIndexEntry = (id: string) =>
  request<unknown>(`/index-entries/${id}`, { method: "DELETE" });

const FILENAME_RE = /filename\*=UTF-8''([^;]+)/;

export async function downloadIndexWorkbook(caseId: string) {
  const token = await getAuthToken();
  const res = await fetch(`${API_URL}/cases/${caseId}/index/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.message ?? "Download failed.", res.status);
  }
  const match = FILENAME_RE.exec(res.headers.get("Content-Disposition") ?? "");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = match ? decodeURIComponent(match[1]) : "Indexing.xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
