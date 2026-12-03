import type { CaseStatus, LineStatus } from "@prisma/client";

// SOP section 7 case lifecycle as a pure function (Build Spec §6). Callers
// persist the result and run the side effects; nothing here touches the DB.

export type CaseEvent =
  | { type: "SUBMIT"; hasRecords: boolean; serviceCount: number }
  | { type: "RECORDS_UPLOADED" }
  | { type: "START_PROCESSING"; allLinesAssigned: boolean }
  | { type: "SYNC_LINES"; lineStatuses: LineStatus[] }
  /** The coordinator's "Send to client": publishes deliverables, files and invoice. */
  | { type: "SEND_TO_CLIENT" }
  | { type: "FOLLOW_UP_DUE" }
  | { type: "INVOICE_OVERDUE" }
  | { type: "INVOICE_PAID"; openRevisions: number }
  | { type: "HOLD"; reason: string }
  | { type: "RESUME" }
  | { type: "CANCEL" };

export type SideEffect =
  | "EMAIL_RECORDS_RECEIVED"
  | "EMAIL_ASSIGNMENT"
  | "EMAIL_DELIVERY"
  | "EMAIL_FOLLOW_UP"
  | "EMAIL_ON_HOLD"
  | "EMAIL_PAYMENT_REMINDER"
  | "CREATE_ORDER_LINES"
  | "LOCK_RELEASES";

export interface CaseState {
  status: CaseStatus;
  statusBeforeHold?: CaseStatus | null;
}

export type TransitionResult =
  | { ok: true; status: CaseStatus; statusBeforeHold?: CaseStatus | null; effects: SideEffect[] }
  | { ok: false; error: string };

const fail = (error: string): TransitionResult => ({ ok: false, error });
const to = (
  status: CaseStatus,
  effects: SideEffect[] = [],
  statusBeforeHold?: CaseStatus | null,
): TransitionResult => ({ ok: true, status, effects, statusBeforeHold });

/** Statuses a case can be put on hold from: active work before delivery. */
const HOLDABLE = new Set<CaseStatus>([
  "RECORDS_REQUESTED",
  "RECORDS_RECEIVED",
  "AWAITING_APPROVAL",
  "APPROVED_ASSIGNED",
  "IN_PROCESSING",
  "UNDER_REVIEW",
  "FINAL_AUDIT",
]);

const TERMINAL = new Set<CaseStatus>(["CLOSED", "CANCELED"]);

/** Production order of line statuses, used to derive the case's stage. */
const LINE_RANK: Record<LineStatus, number> = {
  NOT_STARTED: 0,
  IN_PRODUCTION: 1,
  RETURNED: 1,
  REVISION_REQUESTED: 1,
  NEEDS_UPDATE: 1,
  UNDER_REVIEW: 2,
  FINAL_AUDIT: 3,
  RELEASED: 4,
};

/**
 * The case stage implied by its lines (the slowest line decides). Once every
 * line is released the case waits in FINAL_AUDIT ("ready to send"): delivery
 * is the coordinator's explicit Send to client, never automatic.
 */
export function stageFromLines(lineStatuses: LineStatus[]): CaseStatus | null {
  if (lineStatuses.length === 0) return null;
  const min = Math.min(...lineStatuses.map((s) => LINE_RANK[s]));
  if (min >= 3) return "FINAL_AUDIT";
  if (min >= 2) return "UNDER_REVIEW";
  return "IN_PROCESSING";
}

const PRODUCTION_STAGES = new Set<CaseStatus>(["IN_PROCESSING", "UNDER_REVIEW", "FINAL_AUDIT"]);
/** Records are in and production hasn't started. */
const STARTABLE = new Set<CaseStatus>([
  "RECORDS_RECEIVED",
  "AWAITING_APPROVAL",
  "APPROVED_ASSIGNED",
]);
/** Submitted and not yet delivered: Send to client may deliver from here. */
const SENDABLE = new Set<CaseStatus>([
  "RECORDS_REQUESTED",
  "RECORDS_RECEIVED",
  "AWAITING_APPROVAL",
  "APPROVED_ASSIGNED",
  ...PRODUCTION_STAGES,
]);
export const DELIVERED_STAGES = new Set<CaseStatus>(["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING"]);

export function transitionCase(state: CaseState, event: CaseEvent): TransitionResult {
  const { status } = state;
  if (TERMINAL.has(status)) return fail(`This case is ${status.toLowerCase()}.`);

  switch (event.type) {
    case "SUBMIT":
      if (status !== "DRAFT") return fail("This case has already been submitted.");
      if (event.serviceCount < 1) return fail("Select at least one service.");
      return event.hasRecords
        ? to("RECORDS_RECEIVED", ["CREATE_ORDER_LINES", "EMAIL_RECORDS_RECEIVED"])
        : to("RECORDS_REQUESTED", ["CREATE_ORDER_LINES"]);

    case "RECORDS_UPLOADED":
      // Additional records later on never move the case backwards.
      return status === "RECORDS_REQUESTED"
        ? to("RECORDS_RECEIVED", ["EMAIL_RECORDS_RECEIVED"])
        : to(status);

    case "START_PROCESSING":
      // No client approval step: processing starts once records are in.
      // (AWAITING_APPROVAL / APPROVED_ASSIGNED only exist on older cases.)
      if (!STARTABLE.has(status)) return fail("Records must be received before processing starts.");
      if (!event.allLinesAssigned)
        return fail("Every service needs a producer, reviewer and auditor.");
      return to("IN_PROCESSING", ["EMAIL_ASSIGNMENT"]);

    case "SYNC_LINES": {
      if (!PRODUCTION_STAGES.has(status)) return to(status);
      const stage = stageFromLines(event.lineStatuses);
      return to(stage ?? status);
    }

    case "SEND_TO_CLIENT": {
      // Sending again after delivery shares newly added files / revisions.
      if (DELIVERED_STAGES.has(status)) return to(status, ["EMAIL_DELIVERY"]);
      if (!SENDABLE.has(status))
        return fail(
          status === "ON_HOLD"
            ? "Resume the case before sending it."
            : "This case can't be sent to the client now.",
        );
      return to("DELIVERED", ["LOCK_RELEASES", "EMAIL_DELIVERY"]);
    }

    case "FOLLOW_UP_DUE":
      if (status !== "DELIVERED") return fail("Only delivered cases move to follow-up.");
      return to("FOLLOW_UP", ["EMAIL_FOLLOW_UP"]);

    case "INVOICE_OVERDUE":
      if (status !== "FOLLOW_UP") return fail("Only cases in follow-up become payment pending.");
      return to("PAYMENT_PENDING", ["EMAIL_PAYMENT_REMINDER"]);

    case "INVOICE_PAID":
      if (!["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING"].includes(status))
        return fail("Only delivered cases can be closed.");
      if (event.openRevisions > 0) return fail("Resolve open revisions before closing.");
      return to("CLOSED");

    case "HOLD":
      if (!HOLDABLE.has(status)) return fail("This case can't be put on hold now.");
      if (!event.reason.trim()) return fail("A reason is required to put a case on hold.");
      return to("ON_HOLD", ["EMAIL_ON_HOLD"], status);

    case "RESUME":
      if (status !== "ON_HOLD") return fail("This case is not on hold.");
      return to(state.statusBeforeHold ?? "RECORDS_RECEIVED", [], null);

    case "CANCEL":
      if (status === "DELIVERED" || status === "FOLLOW_UP" || status === "PAYMENT_PENDING")
        return fail("Delivered cases can't be canceled.");
      return to("CANCELED");
  }
}

// ---------------------------------------------------------------------------
// Order line lifecycle (Build Spec §6 "Order line status").

export type LineEvent =
  | { type: "ACKNOWLEDGE" }
  | { type: "SUBMIT"; hasContent: boolean }
  | { type: "PASS" }
  | { type: "RETURN"; notes: string }
  | { type: "RELEASE"; qaPassed: boolean }
  /** Send to client releases every line as it stands (no review gate). */
  | { type: "FORCE_RELEASE" }
  | { type: "REQUEST_REVISION" }
  | { type: "DATA_CHANGED" };

export type LineResult = { ok: true; status: LineStatus } | { ok: false; error: string };

const EDITABLE_BY_PRODUCER = new Set<LineStatus>([
  "IN_PRODUCTION",
  "RETURNED",
  "REVISION_REQUESTED",
  "NEEDS_UPDATE",
]);

export function transitionLine(status: LineStatus, event: LineEvent): LineResult {
  const ok = (s: LineStatus): LineResult => ({ ok: true, status: s });
  const no = (error: string): LineResult => ({ ok: false, error });

  switch (event.type) {
    case "ACKNOWLEDGE":
      return status === "NOT_STARTED" ? ok("IN_PRODUCTION") : no("Already acknowledged.");
    case "SUBMIT":
      if (!EDITABLE_BY_PRODUCER.has(status)) return no("This service is not in production.");
      if (!event.hasContent) return no("Add content before submitting for review.");
      return ok("UNDER_REVIEW");
    case "PASS":
      return status === "UNDER_REVIEW" ? ok("FINAL_AUDIT") : no("This service is not in review.");
    case "RETURN":
      if (status !== "UNDER_REVIEW" && status !== "FINAL_AUDIT")
        return no("Only services in review or audit can be returned.");
      if (!event.notes.trim()) return no("Notes are required when returning work.");
      return ok("RETURNED");
    case "RELEASE":
      if (status !== "FINAL_AUDIT") return no("This service is not in final audit.");
      if (!event.qaPassed) return no("The QA checklist must pass before release.");
      return ok("RELEASED");
    case "FORCE_RELEASE":
      if (status === "RELEASED") return no("This service is already released.");
      return ok("RELEASED");
    case "REQUEST_REVISION":
      return status === "RELEASED"
        ? ok("REVISION_REQUESTED")
        : no("Revisions can be requested on delivered services only.");
    case "DATA_CHANGED":
      return status === "RELEASED" || status === "NOT_STARTED" ? ok(status) : ok("NEEDS_UPDATE");
  }
}

/** Which line statuses each staff role may edit content in. */
export function canEditLine(role: string, status: LineStatus): boolean {
  // Admins can keep correcting after a send: editing a released line starts
  // the next version, which goes out with the next "Send to client".
  if (role === "ADMIN") return true;
  if (role === "PRODUCER") return EDITABLE_BY_PRODUCER.has(status);
  if (role === "REVIEWER") return status === "UNDER_REVIEW";
  if (role === "AUDITOR") return status === "FINAL_AUDIT";
  return false;
}

/** Producer, reviewer and auditor on one line must be three different people. */
export function separationOfDutiesError(ids: {
  producerId?: string | null;
  reviewerId?: string | null;
  auditorId?: string | null;
}): string | null {
  const set = [ids.producerId, ids.reviewerId, ids.auditorId].filter(Boolean) as string[];
  return new Set(set).size === set.length
    ? null
    : "Producer, reviewer and auditor must be three different people.";
}
