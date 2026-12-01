import type { Role } from "@/lib/types/portal";

// Where each role lands, which URL prefix it owns, and where its case pages
// live. UX routing only — the API enforces RBAC on every request.

export const ROLE_HOME: Record<Role, string> = {
  CLIENT: "/portal/dashboard",
  ADMIN: "/portal/admin/dashboard",
  PRODUCER: "/portal/work",
  REVIEWER: "/portal/reviewer/dashboard",
  AUDITOR: "/portal/audit",
  BILLING: "/portal/finance/dashboard",
};

export const ROLE_PREFIX: Record<Role, string> = {
  CLIENT: "/portal", // CLIENT owns everything not claimed below
  ADMIN: "/portal/admin",
  PRODUCER: "/portal/work",
  REVIEWER: "/portal/reviewer",
  AUDITOR: "/portal/audit",
  BILLING: "/portal/finance",
};

export const CASE_PATH_PREFIX: Record<Role, string> = {
  CLIENT: "/portal/cases",
  ADMIN: "/portal/admin/cases",
  PRODUCER: "/portal/work/cases",
  REVIEWER: "/portal/reviewer/cases",
  AUDITOR: "/portal/audit/cases",
  BILLING: "/portal/cases",
};

export const OTHER_PREFIXES = [
  "/portal/admin",
  "/portal/work",
  "/portal/reviewer",
  "/portal/audit",
  "/portal/finance",
];

const SHARED_PATHS = ["/portal/support"];
// Case content: the per-service workspace, merged-records viewer and search.
// Same RBAC boundary as case documents (CLAUDE.md: BILLING never sees content).
const NON_BILLING_SHARED_PATHS = ["/portal/search", "/portal/line/", "/portal/mmr/"];

export function isAllowed(role: Role, pathname: string) {
  if (SHARED_PATHS.some((p) => pathname.startsWith(p))) return true;
  if (NON_BILLING_SHARED_PATHS.some((p) => pathname.startsWith(p))) return role !== "BILLING";
  if (role === "CLIENT") return !OTHER_PREFIXES.some((p) => pathname.startsWith(p));
  // ADMIN carries every staff permission server-side, so it gets the run of
  // every staff area here too.
  if (role === "ADMIN") return OTHER_PREFIXES.some((p) => pathname.startsWith(p));
  return pathname.startsWith(ROLE_PREFIX[role]);
}

/** The workspace URL for one ordered service — shared by every role. */
export const lineHref = (lineId: string) => `/portal/line/${lineId}`;
export const mmrHref = (caseId: string, page?: number) =>
  `/portal/mmr/${caseId}${page ? `?page=${page}` : ""}`;
