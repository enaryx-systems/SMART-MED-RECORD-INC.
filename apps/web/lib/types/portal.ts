export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type SortDir = "asc" | "desc";

export type Role = "CLIENT" | "ADMIN" | "PRODUCER" | "REVIEWER" | "AUDITOR" | "BILLING";

export const ROLES: Role[] = ["CLIENT", "ADMIN", "PRODUCER", "REVIEWER", "AUDITOR", "BILLING"];

export const ROLE_LABEL: Record<Role, string> = {
  CLIENT: "Client",
  ADMIN: "Admin / Coordinator",
  PRODUCER: "Producer",
  REVIEWER: "Reviewer",
  AUDITOR: "Final Auditor",
  BILLING: "Billing",
};

// One solid color per role, reused for avatars/badges so a role reads the
// same color everywhere in the portal.
export const ROLE_COLOR: Record<Role, string> = {
  CLIENT: "#00856F",
  ADMIN: "#00453A",
  PRODUCER: "#2F6F9F",
  REVIEWER: "#B78A3D",
  AUDITOR: "#8A3D5C",
  BILLING: "#7C5295",
};

// SOP section 7 lifecycle (mirrors apps/api CaseStatus).
export type CaseStatus =
  | "DRAFT"
  | "RECORDS_REQUESTED"
  | "RECORDS_RECEIVED"
  | "AWAITING_APPROVAL"
  | "APPROVED_ASSIGNED"
  | "IN_PROCESSING"
  | "UNDER_REVIEW"
  | "FINAL_AUDIT"
  | "DELIVERED"
  | "FOLLOW_UP"
  | "PAYMENT_PENDING"
  | "CLOSED"
  | "ON_HOLD"
  | "CANCELED";

export const CASE_STATUSES: CaseStatus[] = [
  "DRAFT",
  "RECORDS_REQUESTED",
  "RECORDS_RECEIVED",
  "AWAITING_APPROVAL",
  "APPROVED_ASSIGNED",
  "IN_PROCESSING",
  "UNDER_REVIEW",
  "FINAL_AUDIT",
  "DELIVERED",
  "FOLLOW_UP",
  "PAYMENT_PENDING",
  "CLOSED",
  "ON_HOLD",
  "CANCELED",
];

export const STATUS_LABEL: Record<CaseStatus, string> = {
  DRAFT: "Draft",
  RECORDS_REQUESTED: "Records Requested",
  RECORDS_RECEIVED: "Records Received",
  AWAITING_APPROVAL: "Awaiting Approval",
  APPROVED_ASSIGNED: "Approved / Assigned",
  IN_PROCESSING: "In Processing",
  UNDER_REVIEW: "Under Review",
  FINAL_AUDIT: "Final Audit",
  DELIVERED: "Delivered",
  FOLLOW_UP: "Follow-Up",
  PAYMENT_PENDING: "Payment Pending",
  CLOSED: "Closed",
  ON_HOLD: "On Hold",
  CANCELED: "Canceled",
};

// Tints/shades of the brand hues (pine, emerald, gold, ink) — kept in-palette
// rather than introducing arbitrary new colors for chart/status differentiation.
export const STATUS_COLOR: Record<CaseStatus, string> = {
  DRAFT: "#94A3A0",
  RECORDS_REQUESTED: "#7FA99B",
  RECORDS_RECEIVED: "#00856F",
  AWAITING_APPROVAL: "#C79A3F",
  APPROVED_ASSIGNED: "#2F7F6C",
  IN_PROCESSING: "#00453A",
  UNDER_REVIEW: "#2F6F9F",
  FINAL_AUDIT: "#4FB39E",
  DELIVERED: "#8A6425",
  FOLLOW_UP: "#A57B3A",
  PAYMENT_PENDING: "#B5651D",
  CLOSED: "#3E4A45",
  ON_HOLD: "#B78A3D",
  CANCELED: "#6B7568",
};

/** Statuses the firm still waits on (deadline matters). */
export const OPEN_CASE_STATUSES: CaseStatus[] = [
  "RECORDS_REQUESTED",
  "RECORDS_RECEIVED",
  "AWAITING_APPROVAL",
  "APPROVED_ASSIGNED",
  "IN_PROCESSING",
  "UNDER_REVIEW",
  "FINAL_AUDIT",
  "ON_HOLD",
];

export type LineStatus =
  | "NOT_STARTED"
  | "IN_PRODUCTION"
  | "UNDER_REVIEW"
  | "RETURNED"
  | "FINAL_AUDIT"
  | "RELEASED"
  | "REVISION_REQUESTED"
  | "NEEDS_UPDATE";

export const LINE_STATUS_LABEL: Record<LineStatus, string> = {
  NOT_STARTED: "Not started",
  IN_PRODUCTION: "In production",
  UNDER_REVIEW: "Under review",
  RETURNED: "Returned",
  FINAL_AUDIT: "Final audit",
  RELEASED: "Released",
  REVISION_REQUESTED: "Revision requested",
  NEEDS_UPDATE: "Needs update",
};

export const LINE_STATUS_COLOR: Record<LineStatus, string> = {
  NOT_STARTED: "#94A3A0",
  IN_PRODUCTION: "#00453A",
  UNDER_REVIEW: "#2F6F9F",
  RETURNED: "#B5651D",
  FINAL_AUDIT: "#4FB39E",
  RELEASED: "#8A6425",
  REVISION_REQUESTED: "#B78A3D",
  NEEDS_UPDATE: "#C79A3F",
};

export interface PersonRef {
  id: string;
  name: string;
}

export interface OrderLine {
  id: string;
  caseId: string;
  service: ServiceCode;
  status: LineStatus;
  producerId: string | null;
  reviewerId: string | null;
  auditorId: string | null;
  producer?: PersonRef | null;
  reviewer?: PersonRef | null;
  auditor?: PersonRef | null;
  sodOverrideReason: string | null;
  acknowledgedAt: string | null;
  estHoursLow: string | null;
  estHoursHigh: string | null;
  priceCents: number | null;
  currentVersion: number;
  updatedAt: string;
}

export type CaseType =
  | "PERSONAL_INJURY"
  | "MEDICAL_MALPRACTICE"
  | "MASS_TORT_CLASS_ACTION"
  | "SSD_CLAIMS"
  | "NURSING_HOME"
  | "SEXUAL_ABUSE_CASES"
  | "WORKERS_COMPENSATION"
  | "MOTOR_VEHICLE_ACCIDENT"
  | "WORK_INJURY"
  | "PREMISES_LIABILITY"
  | "PRODUCT_LIABILITY"
  | "OTHER";

export const CASE_TYPE_LABEL: Record<CaseType, string> = {
  MOTOR_VEHICLE_ACCIDENT: "Motor Vehicle Accident",
  PERSONAL_INJURY: "Personal Injury",
  PREMISES_LIABILITY: "Premises Liability",
  WORK_INJURY: "Work Injury",
  MEDICAL_MALPRACTICE: "Medical Malpractice",
  MASS_TORT_CLASS_ACTION: "Mass Tort/Class Action",
  SSD_CLAIMS: "SSD Claims",
  NURSING_HOME: "Nursing Home",
  SEXUAL_ABUSE_CASES: "Sexual Abuse Cases",
  WORKERS_COMPENSATION: "Worker Compensation",
  PRODUCT_LIABILITY: "Product Liability",
  OTHER: "Others",
};

export type ServiceCode =
  | "MMR"
  | "IDX"
  | "EXH"
  | "MC"
  | "MC_CS"
  | "NS"
  | "AT"
  | "LOI"
  | "TC"
  | "PRE"
  | "PAIN"
  | "RAD"
  | "PL"
  | "BS"
  | "DL"
  | "IME"
  | "MO"
  | "DS";

export interface ServiceOptions {
  accidentTimelineLayout?: "PHASED" | "GRAPHIC";
  chronologyFocus?: "POST_INJURY" | "PRIOR_AND_POST";
}

export type PatientSex = "M" | "F" | "X";

export const PATIENT_SEX_LABEL: Record<PatientSex, string> = {
  M: "Male",
  F: "Female",
  X: "Other / not specified",
};

export type DeliverySpeed = "STANDARD" | "EXPEDITED";

export const DELIVERY_SPEED_LABEL: Record<DeliverySpeed, string> = {
  STANDARD: "1 Week TAT",
  EXPEDITED: "Expedited",
};

export type DocumentKind = "CLIENT_UPLOAD" | "DELIVERABLE";

export type CaseEventType =
  | "ESTIMATE_SENT"
  | "APPROVAL"
  | "LINE_STATUS"
  | "RELEASE"
  | "REVISION"
  | "EMAIL_SENT"
  | "NOTE"
  | "STATUS_CHANGE"
  | "ASSIGNMENT"
  | "DOCUMENT_UPLOADED"
  | "INVOICE_ISSUED"
  | "INVOICE_PAID"
  | "INVOICE_UPDATED";

export type InvoiceStatus = "PENDING" | "PAID";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  organizationId: string;
  organizationName: string;
}

export interface OrgRef {
  id: string;
  name: string;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive?: boolean;
  createdAt?: string;
  organizationId?: string;
  organization?: OrgRef;
  _count?: { cases: number; assignedCases?: number };
}

export interface BulkCreateUserRow {
  name: string;
  email: string;
  role: string;
  organization?: string;
}

export interface BulkCreateResult {
  created: number;
  failed: number;
  results: { row: number; email: string; status: "created" | "failed"; error?: string }[];
}

export interface OrgCaseSummary {
  id: string;
  caseNumber: string;
  matterName: string;
  status: CaseStatus;
  createdAt: string;
}

export interface OrgUserSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
}

export interface Organization {
  id: string;
  name: string;
  createdAt: string;
  _count?: { users: number; cases: number };
  users?: OrgUserSummary[];
  cases?: OrgCaseSummary[];
}

export interface Case {
  id: string;
  caseNumber: string;
  matterName: string;
  caseType: CaseType;
  attorneyName: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  caseOverview: string | null;
  caseIssues: string | null;
  specificInstructions: string | null;
  patientName: string | null;
  /** ISO date-time at UTC midnight (DATE column). */
  patientDob: string | null;
  patientSex: PatientSex | null;
  dateOfInjury: string | null;
  dateOfInjuryUnknown: boolean;
  incidentDescription: string | null;
  insuredName: string | null;
  claimNumber: string | null;
  services: ServiceCode[];
  serviceOptions: ServiceOptions | null;
  /** Legacy free-text services from before the catalog; read-only. */
  servicesDesired: string[];
  additionalServices: string[];
  otherServicesNote: string | null;
  deliverySpeed: DeliverySpeed;
  pdfReference: boolean;
  batesReference: boolean;
  status: CaseStatus;
  statusBeforeHold: CaseStatus | null;
  onHoldReason: string | null;
  estimate: { inputs: EstimateInputs; result: EstimateResult } | null;
  estimatePriceCents: number | null;
  estimateSentAt: string | null;
  approvedAt: string | null;
  declineReason: string | null;
  deliveredAt: string | null;
  closedAt: string | null;
  mmrPageCount: number;
  mmrGeneratedAt: string | null;
  lines?: OrderLine[];
  isDuplicate: boolean;
  /** Prisma Decimal, serialized as a string. */
  estHoursLow: string | null;
  estHoursHigh: string | null;
  prodHours: string | null;
  dueAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  organizationId: string;
  organization?: OrgRef;
  ownerId: string;
  owner?: { name: string; email: string };
  assignedReviewerId: string | null;
  assignedReviewer?: { id: string; name: string } | null;
}

export interface EstimateInputs {
  focusPages: number;
  nonFocusPages: number;
  handwrittenPages: number;
  poorQualityPages: number;
  issuesToReview: number;
  analysisMinutes: number;
  hourlyRateCents: number;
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

export interface CaseStats {
  counts: Record<CaseStatus, number>;
  total: number;
  byOrganization: CaseOrgBreakdown[];
  byReviewer: CaseReviewerBreakdown[];
}

export type ExtractionStatus = "PENDING" | "PROCESSING" | "COMPLETE" | "FAILED";

export interface CaseDocument {
  id: string;
  caseId: string;
  fileName: string;
  mimeType: string;
  size: number;
  kind: DocumentKind;
  createdAt: string;
  locked: boolean;
  extraction?: { status: ExtractionStatus } | null;
}

export interface ExtractedRecord {
  documentType?: string | null;
  providerName?: string | null;
  datesOfService: string[];
  diagnoses: string[];
  summary?: string | null;
}

export interface DocumentExtraction {
  id: string;
  documentId: string;
  status: ExtractionStatus;
  extractedText: string | null;
  structuredData: ExtractedRecord | null;
  model: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CaseSummary {
  id: string;
  caseId: string;
  summary: string;
  model: string | null;
  generatedAt: string;
}

export interface SearchResult {
  score: number;
  caseId: string;
  caseNumber?: string;
  matterName?: string;
  documentId: string;
  fileName?: string;
  snippet: string;
}

export interface CaseEvent {
  id: string;
  caseId: string;
  authorId: string;
  author?: { name: string; role: Role };
  type: CaseEventType;
  body: string | null;
  createdAt: string;
}

export interface InvoiceLineItem {
  id: string;
  invoiceId: string;
  caseId: string;
  case: { id: string; caseNumber: string; matterName: string };
  description: string;
  amountCents: number;
}

export interface Invoice {
  id: string;
  number: string;
  organizationId: string;
  organization: OrgRef;
  amountCents: number;
  status: InvoiceStatus;
  dueAt: string;
  paidAt: string | null;
  createdAt: string;
  lineItems: InvoiceLineItem[];
}

export interface InvoiceCaseOption {
  id: string;
  caseNumber: string;
  status: CaseStatus;
  organization: { id: string; name: string };
}

export interface InvoiceSummary {
  outstandingCents: number;
  paidCents: number;
  pendingCount: number;
  paidCount: number;
}

export interface OrgOption {
  id: string;
  name: string;
}

export interface CaseOrgBreakdown {
  organizationId: string;
  organizationName: string;
  count: number;
}

export interface CaseReviewerBreakdown {
  reviewerId: string;
  reviewerName: string;
  count: number;
}
