import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { CaseStatus, LineStatus } from "@prisma/client";
import {
  canEditLine,
  separationOfDutiesError,
  stageFromLines,
  transitionCase,
  transitionLine,
  type CaseEvent,
} from "../src/modules/workflow/case-workflow";

function expectTo(from: CaseStatus, event: CaseEvent, status: CaseStatus) {
  const r = transitionCase({ status: from }, event);
  assert.equal(r.ok, true, r.ok ? "" : r.error);
  if (r.ok) assert.equal(r.status, status);
  return r;
}

function expectFail(from: CaseStatus, event: CaseEvent) {
  const r = transitionCase({ status: from }, event);
  assert.equal(r.ok, false, `expected ${from} + ${event.type} to be rejected`);
}

describe("case workflow", () => {
  it("submit with records → RECORDS_RECEIVED and sends email A", () => {
    const r = expectTo(
      "DRAFT",
      { type: "SUBMIT", hasRecords: true, serviceCount: 2 },
      "RECORDS_RECEIVED",
    );
    assert.ok(r.ok && r.effects.includes("EMAIL_RECORDS_RECEIVED"));
    assert.ok(r.ok && r.effects.includes("CREATE_ORDER_LINES"));
  });

  it("submit without records → RECORDS_REQUESTED", () => {
    expectTo("DRAFT", { type: "SUBMIT", hasRecords: false, serviceCount: 1 }, "RECORDS_REQUESTED");
  });

  it("submit needs a service and a draft", () => {
    expectFail("DRAFT", { type: "SUBMIT", hasRecords: true, serviceCount: 0 });
    expectFail("RECORDS_RECEIVED", { type: "SUBMIT", hasRecords: true, serviceCount: 1 });
  });

  it("upload completes a records request but never moves a case backwards", () => {
    expectTo("RECORDS_REQUESTED", { type: "RECORDS_UPLOADED" }, "RECORDS_RECEIVED");
    expectTo("IN_PROCESSING", { type: "RECORDS_UPLOADED" }, "IN_PROCESSING");
  });

  it("estimate → approval control point", () => {
    expectFail("RECORDS_RECEIVED", { type: "SEND_ESTIMATE", estimateSaved: false });
    expectFail("RECORDS_REQUESTED", { type: "SEND_ESTIMATE", estimateSaved: true });
    const sent = expectTo(
      "RECORDS_RECEIVED",
      { type: "SEND_ESTIMATE", estimateSaved: true },
      "AWAITING_APPROVAL",
    );
    assert.ok(sent.ok && sent.effects.includes("EMAIL_APPROVAL_REQUEST"));
    const approved = expectTo("AWAITING_APPROVAL", { type: "APPROVE" }, "APPROVED_ASSIGNED");
    assert.ok(approved.ok && approved.effects.includes("RECORD_APPROVAL"));
    expectFail("RECORDS_RECEIVED", { type: "APPROVE" });
  });

  it("decline puts the case on hold with a reason", () => {
    expectFail("AWAITING_APPROVAL", { type: "DECLINE", reason: " " });
    const r = expectTo("AWAITING_APPROVAL", { type: "DECLINE", reason: "Too costly" }, "ON_HOLD");
    assert.ok(r.ok && r.statusBeforeHold === "AWAITING_APPROVAL");
  });

  it("processing starts only once every line is assigned", () => {
    expectFail("APPROVED_ASSIGNED", { type: "START_PROCESSING", allLinesAssigned: false });
    expectFail("AWAITING_APPROVAL", { type: "START_PROCESSING", allLinesAssigned: true });
    expectTo(
      "APPROVED_ASSIGNED",
      { type: "START_PROCESSING", allLinesAssigned: true },
      "IN_PROCESSING",
    );
  });

  it("case stage follows the slowest line", () => {
    expectTo(
      "IN_PROCESSING",
      { type: "SYNC_LINES", lineStatuses: ["UNDER_REVIEW", "FINAL_AUDIT"] },
      "UNDER_REVIEW",
    );
    expectTo(
      "UNDER_REVIEW",
      { type: "SYNC_LINES", lineStatuses: ["FINAL_AUDIT", "RELEASED"] },
      "FINAL_AUDIT",
    );
    const done = expectTo(
      "FINAL_AUDIT",
      { type: "SYNC_LINES", lineStatuses: ["RELEASED", "RELEASED"] },
      "DELIVERED",
    );
    assert.ok(done.ok && done.effects.includes("EMAIL_DELIVERY"));
    // A returned line moves the case back to processing.
    expectTo(
      "FINAL_AUDIT",
      { type: "SYNC_LINES", lineStatuses: ["RETURNED", "RELEASED"] },
      "IN_PROCESSING",
    );
    // Sync never touches cases outside production.
    expectTo(
      "DELIVERED",
      { type: "SYNC_LINES", lineStatuses: ["REVISION_REQUESTED"] },
      "DELIVERED",
    );
  });

  it("follow-up, payment and closure", () => {
    expectTo("DELIVERED", { type: "FOLLOW_UP_DUE" }, "FOLLOW_UP");
    expectFail("FINAL_AUDIT", { type: "FOLLOW_UP_DUE" });
    expectTo("FOLLOW_UP", { type: "INVOICE_OVERDUE" }, "PAYMENT_PENDING");
    expectTo("PAYMENT_PENDING", { type: "INVOICE_PAID", openRevisions: 0 }, "CLOSED");
    expectTo("FOLLOW_UP", { type: "INVOICE_PAID", openRevisions: 0 }, "CLOSED");
    expectFail("FOLLOW_UP", { type: "INVOICE_PAID", openRevisions: 1 });
    expectFail("IN_PROCESSING", { type: "INVOICE_PAID", openRevisions: 0 });
  });

  it("hold and resume restore the previous status", () => {
    expectFail("IN_PROCESSING", { type: "HOLD", reason: "" });
    expectFail("DELIVERED", { type: "HOLD", reason: "x" });
    const held = expectTo("IN_PROCESSING", { type: "HOLD", reason: "Unreadable pages" }, "ON_HOLD");
    assert.ok(held.ok);
    const resumed = transitionCase(
      { status: "ON_HOLD", statusBeforeHold: "IN_PROCESSING" },
      { type: "RESUME" },
    );
    assert.ok(resumed.ok && resumed.status === "IN_PROCESSING");
    expectFail("IN_PROCESSING", { type: "RESUME" });
  });

  it("cancel and terminal states", () => {
    expectTo("RECORDS_RECEIVED", { type: "CANCEL" }, "CANCELED");
    expectFail("DELIVERED", { type: "CANCEL" });
    expectFail("CLOSED", { type: "HOLD", reason: "x" });
    expectFail("CANCELED", { type: "RESUME" });
  });
});

describe("line workflow", () => {
  const go = (from: LineStatus, event: Parameters<typeof transitionLine>[1]) =>
    transitionLine(from, event);

  it("happy path: acknowledge → submit → pass → release", () => {
    let s: LineStatus = "NOT_STARTED";
    for (const ev of [
      { type: "ACKNOWLEDGE" },
      { type: "SUBMIT", hasContent: true },
      { type: "PASS" },
      { type: "RELEASE", qaPassed: true },
    ] as const) {
      const r = go(s, ev);
      assert.ok(r.ok, r.ok ? "" : r.error);
      if (r.ok) s = r.status;
    }
    assert.equal(s, "RELEASED");
  });

  it("guards", () => {
    assert.equal(go("IN_PRODUCTION", { type: "SUBMIT", hasContent: false }).ok, false);
    assert.equal(go("NOT_STARTED", { type: "SUBMIT", hasContent: true }).ok, false);
    assert.equal(go("FINAL_AUDIT", { type: "RELEASE", qaPassed: false }).ok, false);
    assert.equal(go("UNDER_REVIEW", { type: "RETURN", notes: "" }).ok, false);
    assert.equal(go("IN_PRODUCTION", { type: "PASS" }).ok, false);
    assert.equal(go("IN_PRODUCTION", { type: "REQUEST_REVISION" }).ok, false);
  });

  it("returns and revisions go back to production", () => {
    const ret = go("FINAL_AUDIT", { type: "RETURN", notes: "Fix row 3" });
    assert.ok(ret.ok && ret.status === "RETURNED");
    assert.ok(go("RETURNED", { type: "SUBMIT", hasContent: true }).ok);
    const rev = go("RELEASED", { type: "REQUEST_REVISION" });
    assert.ok(rev.ok && rev.status === "REVISION_REQUESTED");
    assert.ok(go("REVISION_REQUESTED", { type: "SUBMIT", hasContent: true }).ok);
  });

  it("data changes flag in-flight lines, not released ones", () => {
    const r1 = go("UNDER_REVIEW", { type: "DATA_CHANGED" });
    assert.ok(r1.ok && r1.status === "NEEDS_UPDATE");
    const r2 = go("RELEASED", { type: "DATA_CHANGED" });
    assert.ok(r2.ok && r2.status === "RELEASED");
  });

  it("edit rights follow the stage", () => {
    assert.equal(canEditLine("PRODUCER", "IN_PRODUCTION"), true);
    assert.equal(canEditLine("PRODUCER", "UNDER_REVIEW"), false);
    assert.equal(canEditLine("REVIEWER", "UNDER_REVIEW"), true);
    assert.equal(canEditLine("AUDITOR", "FINAL_AUDIT"), true);
    assert.equal(canEditLine("AUDITOR", "UNDER_REVIEW"), false);
    assert.equal(canEditLine("ADMIN", "RELEASED"), false);
    assert.equal(canEditLine("CLIENT", "IN_PRODUCTION"), false);
  });

  it("separation of duties", () => {
    assert.equal(
      separationOfDutiesError({ producerId: "a", reviewerId: "b", auditorId: "c" }),
      null,
    );
    assert.ok(separationOfDutiesError({ producerId: "a", reviewerId: "a", auditorId: "c" }));
    assert.equal(
      separationOfDutiesError({ producerId: "a", reviewerId: null, auditorId: null }),
      null,
    );
  });

  it("stageFromLines", () => {
    assert.equal(stageFromLines([]), null);
    assert.equal(stageFromLines(["NOT_STARTED", "RELEASED"]), "IN_PROCESSING");
  });
});
