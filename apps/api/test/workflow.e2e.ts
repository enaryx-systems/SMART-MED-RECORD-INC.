// End-to-end SOP journey against a real database, through the services (no
// HTTP/Clerk): client submits → MMR → estimate → assignment → production →
// review → audit/release → send to client → follow-up → paid → closed.
// Creates throwaway synthetic users/org/case and deletes them afterwards.
//
//   pnpm run test:e2e   (works in any shell — the scheduler is disabled below)
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "crypto";
import { NestFactory } from "@nestjs/core";
import { PDFDocument } from "pdf-lib";
import { Role } from "@prisma/client";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/common/prisma/prisma.service";
import { StorageService } from "../src/common/storage/storage.service";
import { WorkflowService } from "../src/modules/workflow/workflow.service";
import { DeliverablesService } from "../src/modules/deliverables/deliverables.service";
import { InvoicesService } from "../src/modules/invoices/invoices.service";
import { CasesService } from "../src/modules/cases/cases.service";
import { IndexingService } from "../src/modules/indexing/indexing.service";
import type { AuthUser } from "../src/common/auth/auth-user";
import type { DeliverableContent } from "../src/modules/deliverables/content";

// The hourly follow-up sweep is read at module init, so this is early enough.
process.env.DISABLE_SCHEDULER = "true";

const tag = `e2e-${Date.now()}`;
const step = (msg: string) => console.log(`✓ ${msg}`);

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error"] });
  const prisma = app.get(PrismaService);
  const storage = app.get(StorageService);
  const workflow = app.get(WorkflowService);
  const deliverables = app.get(DeliverablesService);
  const invoices = app.get(InvoicesService);
  const cases = app.get(CasesService);
  const indexing = app.get(IndexingService);

  const firm = await prisma.organization.create({ data: { name: `${tag} firm` } });
  const internal = await prisma.organization.create({
    data: { name: `${tag} internal`, kind: "INTERNAL" },
  });
  const mk = (role: Role, organizationId: string) =>
    prisma.user.create({
      data: {
        email: `${tag}-${role.toLowerCase()}@example.com`,
        clerkUserId: `${tag}-${role}`,
        name: `${role} ${tag}`,
        role,
        organizationId,
      },
    });
  const [client, admin, producer, reviewer, auditor] = await Promise.all([
    mk("CLIENT", firm.id),
    mk("ADMIN", internal.id),
    mk("PRODUCER", internal.id),
    mk("REVIEWER", internal.id),
    mk("AUDITOR", internal.id),
  ]);
  const as = (u: typeof client): AuthUser => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    organizationId: u.organizationId,
  });

  try {
    // 1. Client creates and submits a case with a record upload.
    const created = await cases.create(as(client), {
      matterName: "Demo v. Example",
      caseType: "MOTOR_VEHICLE_ACCIDENT",
      patientName: "Jordan Demo",
      patientSex: "M",
      dateOfInjury: "2025-06-16",
      services: ["LOI"],
    });
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    const key = `${created.id}/${randomUUID()}.pdf`;
    await storage.upload(key, Buffer.from(await pdf.save()), "application/pdf");
    await prisma.document.create({
      data: {
        caseId: created.id,
        fileName: "records.pdf",
        storageKey: key,
        mimeType: "application/pdf",
        size: 100,
        uploadedById: client.id,
      },
    });
    let c = await workflow.submit(as(client), created.id);
    assert.equal(c.status, "RECORDS_RECEIVED");
    assert.equal(c.lines.length, 1);
    step("submit → RECORDS_RECEIVED with one order line (email A)");

    // 2. Coordinator merges records, estimates, sends; client approves.
    const mmr = await deliverables.generateMmr(as(admin), c.id);
    assert.equal(mmr.pageCount, 2);
    step("MMR generated (2 stamped pages)");

    // Indexing: form rows validated against the MMR; summary feeds the estimate.
    const row = { provider: "Synthetic Hospital", occurrence: "ER Record", focus: true };
    await assert.rejects(
      () => indexing.create(as(client), c.id, { ...row, date: "2025-06-17", pageRefs: [1] }),
      /staff/,
    );
    await assert.rejects(() =>
      indexing.create(as(producer), c.id, { ...row, date: "2025-06-17", pageRefs: [1] }),
    );
    await assert.rejects(
      () =>
        indexing.create(as(admin), c.id, {
          ...row,
          occurrence: "Not A Type",
          date: "2025-06-17",
          pageRefs: [1],
        }),
      /document type/,
    );
    await assert.rejects(
      () => indexing.create(as(admin), c.id, { ...row, date: "2025-06-17", pageRefs: [3] }),
      /beyond/,
    );
    await assert.rejects(() => indexing.create(as(admin), c.id, { ...row, pageRefs: [1] }), /date/);
    await indexing.create(as(admin), c.id, { ...row, date: "2025-06-17", pageRefs: [1] });
    await assert.rejects(
      () => indexing.create(as(admin), c.id, { ...row, date: "2025-06-17", pageRefs: [1, 2] }),
      /already indexed/,
    );
    await indexing.create(as(admin), c.id, {
      ...row,
      occurrence: "Medical Bills",
      focus: false,
      dateUnknown: true,
      handwritten: "Handwritten",
      pageRefs: [2],
    });
    const idx = await indexing.get(as(admin), c.id);
    assert.equal(idx.summary.indexedPages, 2);
    assert.equal(idx.summary.unindexedCount, 0);
    assert.equal(idx.summary.focusPages, 1);
    assert.equal(idx.summary.nonFocusPages, 1);
    assert.equal(idx.summary.handwrittenPages, 1);
    assert.equal(idx.summary.phaseIV.length, 2);
    assert.ok(idx.providers.case.includes("Synthetic Hospital"));
    const wb = await indexing.exportXlsx(as(admin), c.id);
    assert.ok(wb.bytes.length > 3000);
    step("indexing: validation, coverage, Phase I/III/IV summary, 4-sheet workbook");

    await workflow.saveEstimate(as(admin), c.id, {
      focusPages: 2,
      nonFocusPages: 0,
      handwrittenPages: 0,
      poorQualityPages: 0,
      issuesToReview: 1,
      analysisMinutes: 60,
    });
    assert.equal(c.status, "RECORDS_RECEIVED");
    step("estimate saved (internal pricing; no client approval step)");

    // 3. Assignment enforces separation of duties.
    const lineId = c.lines[0].id;
    await assert.rejects(
      () =>
        workflow.assignLine(as(admin), lineId, {
          producerId: admin.id,
          reviewerId: admin.id,
          auditorId: auditor.id,
        }),
      /different people/,
    );
    await workflow.assignLine(as(admin), lineId, {
      producerId: producer.id,
      reviewerId: reviewer.id,
      auditorId: auditor.id,
    });
    step("separation of duties enforced; line assigned");

    // 4. Producer acknowledges → case IN_PROCESSING; edits content in the portal.
    await assert.rejects(() => workflow.acknowledge(as(reviewer), lineId));
    await workflow.acknowledge(as(producer), lineId);
    c = await cases.findOne(as(admin), c.id);
    assert.equal(c.status, "IN_PROCESSING");
    // Fill from index: the LOI gets one row per post-injury visit; running it
    // again adds nothing. The Word view renders the same layout as downloads.
    await assert.rejects(() => workflow.submitLine(as(producer), lineId), /content/);
    const filled = await deliverables.prefill(as(producer), lineId);
    assert.equal(filled.added, 1);
    assert.equal((await deliverables.prefill(as(producer), lineId)).added, 0);
    await assert.rejects(() => deliverables.prefill(as(reviewer), lineId));
    const html = await deliverables.preview(as(producer), lineId);
    assert.match(html, /06\/17\/2025/);
    step("fill from index (rows in date order, re-run safe) + Word view preview");
    let ws = await deliverables.workspace(as(producer), lineId);
    assert.ok(ws.canEdit && ws.deliverable?.content);
    const content = ws.deliverable!.content as DeliverableContent;
    const table = content.sections[0];
    assert.equal(table.kind, "table");
    const edited: DeliverableContent = {
      ...content,
      sections: [
        {
          ...table,
          rows: [
            {
              id: "r1",
              cells: { date: "06/17/2025", diagnosis: "Cervical strain", plan: "Physical therapy" },
              pageRefs: [1, 2],
            },
          ],
        } as typeof table,
      ],
    };
    await deliverables.save(as(producer), lineId, {
      content: edited,
      baseUpdatedAt: ws.deliverable!.updatedAt.toISOString(),
    });
    await assert.rejects(
      () =>
        deliverables.save(as(producer), lineId, {
          content: edited,
          baseUpdatedAt: ws.deliverable!.updatedAt.toISOString(),
        }),
      /changed/,
    );
    step("producer edits in portal; stale save rejected (optimistic concurrency)");
    await workflow.submitLine(as(producer), lineId);
    c = await cases.findOne(as(admin), c.id);
    assert.equal(c.status, "UNDER_REVIEW");
    step("submit → UNDER_REVIEW");

    // 5. Reviewer returns once, then passes.
    await workflow.review(as(reviewer), lineId, { decision: "RETURN", notes: "Check the date" });
    await workflow.submitLine(as(producer), lineId);
    await workflow.review(as(reviewer), lineId, { decision: "PASS" });
    c = await cases.findOne(as(admin), c.id);
    assert.equal(c.status, "FINAL_AUDIT");
    step("review return → resubmit → pass → FINAL_AUDIT");

    // 6. Auditor: QA must pass and read-through is required.
    ws = await deliverables.workspace(as(auditor), lineId);
    const failing = ws.qa!.filter((q) => q.blocking && !q.passed);
    assert.deepEqual(failing, [], JSON.stringify(failing));
    await assert.rejects(() =>
      workflow.audit_(as(auditor), lineId, { decision: "RELEASE", readThrough: false }),
    );
    await workflow.audit_(as(auditor), lineId, { decision: "RELEASE", readThrough: true });
    c = await cases.findOne(as(admin), c.id);
    assert.equal(c.status, "FINAL_AUDIT");
    // Released but not sent: the client can't see it yet.
    await assert.rejects(() =>
      deliverables.workspace(as(client), lineId).then((w) => {
        if (!w.deliverable) throw new Error("hidden");
      }),
    );
    step("QA passes → released → waits for Send to client");

    await workflow.sendToClient(as(admin), c.id);
    c = await cases.findOne(as(admin), c.id);
    assert.equal(c.status, "DELIVERED");
    assert.ok(c.deliveredAt && c.sentToClientAt);
    const seen = await deliverables.workspace(as(client), lineId);
    assert.ok(seen.deliverable, "client sees the sent deliverable");
    step("Send to client → DELIVERED (email D), visible to the client");

    // 7. Client downloads are locked until paid; staff can preview.
    await assert.rejects(() => deliverables.export(as(client), lineId, "XLSX"), /invoice/);
    const xlsx = await deliverables.export(as(admin), lineId, "XLSX");
    assert.ok(xlsx.bytes.length > 1000);
    step(`export works (${xlsx.fileName})`);

    // 8. Follow-up after 7 days, then invoice paid → CLOSED.
    await prisma.case.update({
      where: { id: c.id },
      data: { deliveredAt: new Date(Date.now() - 8 * 86_400_000) },
    });
    await workflow.sweep();
    c = await cases.findOne(as(admin), c.id);
    assert.equal(c.status, "FOLLOW_UP");
    step("sweep → FOLLOW_UP (email E)");
    const invoice = await invoices.create(as(admin), {
      organizationId: firm.id,
      dueAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      lineItems: [{ caseId: c.id, description: "Review", amountCents: 10000 }],
    });
    await invoices.markPaid(as(admin), invoice.id);
    c = await cases.findOne(as(admin), c.id);
    assert.equal(c.status, "CLOSED");
    const xlsxClient = await deliverables.export(as(client), lineId, "XLSX");
    assert.ok(xlsxClient.bytes.length > 1000);
    step("invoice paid → CLOSED; client download unlocked");

    // Second case: coordinator adds a Medical Chronology to a live case
    // that didn't order one; its form fills from the index.
    const c2 = await cases.create(as(client), {
      matterName: "Second v. Example",
      caseType: "MOTOR_VEHICLE_ACCIDENT",
      patientName: "Alex Sample",
      patientSex: "F",
      dateOfInjury: "2025-06-16",
      services: ["PRE"],
    });
    const key2 = `${c2.id}/${randomUUID()}.pdf`;
    const pdf2 = await PDFDocument.create();
    pdf2.addPage();
    await storage.upload(key2, Buffer.from(await pdf2.save()), "application/pdf");
    await prisma.document.create({
      data: {
        caseId: c2.id,
        fileName: "r.pdf",
        storageKey: key2,
        mimeType: "application/pdf",
        size: 100,
        uploadedById: client.id,
      },
    });
    await workflow.submit(as(client), c2.id);
    await deliverables.generateMmr(as(admin), c2.id);
    await indexing.create(as(admin), c2.id, {
      provider: "Synthetic Hospital",
      occurrence: "ER Record",
      focus: true,
      date: "2025-06-17",
      pageRefs: [1],
    });
    // Coordinator adds a Medical Chronology; its form fills from the index.
    const withMc = await workflow.addService(as(admin), c2.id, "MC");
    await assert.rejects(() => workflow.addService(as(admin), c2.id, "MC"), /already/);
    const mcLine = withMc.lines.find((l) => l.service === "MC")!;
    const mcWs = await deliverables.workspace(as(admin), mcLine.id);
    assert.ok(mcWs.canEdit);
    const mcFill = await deliverables.prefill(as(admin), mcLine.id);
    assert.equal(mcFill.added, 1); // the ER visit (bills are paperwork, skipped)
    const mcContent = (await deliverables.workspace(as(admin), mcLine.id)).deliverable!.content!;
    const detailedRows = (
      mcContent.sections.find((s) => s.id === "detailed") as {
        rows: { banner?: string; cells: Record<string, string>; pageRefs: number[] }[];
      }
    ).rows.filter((r) => r.banner === undefined);
    assert.equal(detailedRows[0].cells.date, "06/17/2025");
    assert.equal(detailedRows[0].cells.facility, "Synthetic Hospital");
    assert.deepEqual(detailedRows[0].pageRefs, [1]);
    assert.match(detailedRows[0].cells.events, /^ER Record:\nChief Complaint:/);
    step("add Medical Chronology to a live case; chronology form filled from the index");
    await assert.rejects(() => workflow.addService(as(admin), c.id, "TC"), /stage/);
    const emails = await prisma.emailLog.findMany({
      where: { caseId: c.id },
      select: { templateKey: true },
    });
    console.log(`  emails logged: ${emails.map((e) => e.templateKey).join(", ")}`);
    const audit = await prisma.auditLog.count({ where: { caseId: c.id } });
    console.log(`  audit entries: ${audit}`);
    console.log("\nALL WORKFLOW STEPS PASSED");
  } finally {
    const ids = [client, admin, producer, reviewer, auditor].map((u) => u.id);
    await prisma.invoice.deleteMany({ where: { organizationId: firm.id } });
    await prisma.case.deleteMany({ where: { organizationId: firm.id } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.organization.deleteMany({ where: { id: { in: [firm.id, internal.id] } } });
    // BullMQ can block close() when Redis is down; don't wait on it.
    await Promise.race([app.close(), new Promise((r) => setTimeout(r, 3000))]);
  }
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
