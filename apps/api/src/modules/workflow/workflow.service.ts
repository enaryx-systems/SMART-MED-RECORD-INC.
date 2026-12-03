import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from "@nestjs/common";
import {
  Prisma,
  Role,
  type Case,
  type CaseStatus,
  type LineStatus,
  type OrderLine,
  type ServiceCode,
} from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { MailerService, portalUrl } from "../../common/email/mailer.service";
import { AuditService } from "../../common/audit/audit.service";
import { SettingsService } from "../../common/settings/settings.service";
import type { AuthUser } from "../../common/auth/auth-user";
import { CasesService } from "../cases/cases.service";
import { DOI_OPTIONAL_CASE_TYPES, SERVICE_NAME } from "../cases/case-catalog";
import { DeliverablesService } from "../deliverables/deliverables.service";
import { qaPassed } from "../deliverables/qa";
import {
  DELIVERED_STAGES,
  separationOfDutiesError,
  transitionCase,
  transitionLine,
  type CaseEvent,
  type LineEvent,
  type SideEffect,
} from "./case-workflow";
import { addBusinessDays, calculateEstimate, type EstimateInputs } from "./estimate";
import { formatMoney, formatUsDate } from "./formatting";
import type {
  AssignLineDto,
  AuditDecisionDto,
  EstimateDto,
  ReviewDecisionDto,
} from "./dto/workflow.dto";

type Tx = Prisma.TransactionClient;

const STATUS_TEXT = (s: string) => s.toLowerCase().replace(/_/g, " ");

/**
 * Orchestrates the SOP: applies the pure state machines in case-workflow.ts,
 * persists the result with an optimistic status guard (so two clicks can't
 * both apply), writes the case timeline, and sends emails after commit.
 */
/** Before production: records in, not started yet (the last two only on older cases). */
const STARTABLE_STAGES = new Set<CaseStatus>([
  "RECORDS_RECEIVED",
  "AWAITING_APPROVAL",
  "APPROVED_ASSIGNED",
]);
const ACK_STAGES = new Set<CaseStatus>([
  ...STARTABLE_STAGES,
  "IN_PROCESSING",
  "UNDER_REVIEW",
  "FINAL_AUDIT",
]);
/** An estimate (internal pricing) can be prepared or revised until delivery. */
const ESTIMATE_STAGES = ACK_STAGES;

@Injectable()
export class WorkflowService {
  private readonly logger = new Logger(WorkflowService.name);

  constructor(
    private prisma: PrismaService,
    private cases: CasesService,
    private deliverables: DeliverablesService,
    private mailer: MailerService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  // ----------------------------------------------------------- case core

  /**
   * Applies a case event inside `tx`. Throws on an invalid transition, or on
   * a conflict when the status changed underneath us.
   */
  private async applyCase(
    tx: Tx,
    c: Pick<Case, "id" | "status" | "statusBeforeHold">,
    event: CaseEvent,
    actorId: string,
    extra: Prisma.CaseUpdateManyMutationInput = {},
    note?: string,
  ): Promise<{ status: CaseStatus; effects: SideEffect[] }> {
    const result = transitionCase(
      { status: c.status, statusBeforeHold: c.statusBeforeHold },
      event,
    );
    if (!result.ok) throw new BadRequestException(result.error);
    if (result.status === c.status && Object.keys(extra).length === 0) {
      return { status: c.status, effects: result.effects };
    }
    const data: Prisma.CaseUpdateManyMutationInput = { ...extra, status: result.status };
    if (result.statusBeforeHold !== undefined) data.statusBeforeHold = result.statusBeforeHold;
    const res = await tx.case.updateMany({ where: { id: c.id, status: c.status }, data });
    if (res.count !== 1)
      throw new ConflictException("This case changed in the meantime. Refresh and try again.");
    if (result.status !== c.status) {
      await tx.caseEvent.create({
        data: {
          caseId: c.id,
          authorId: actorId,
          type: "STATUS_CHANGE",
          body: `Status changed from ${STATUS_TEXT(c.status)} to ${STATUS_TEXT(result.status)}.${note ? ` ${note}` : ""}`,
        },
      });
    }
    return { status: result.status, effects: result.effects };
  }

  /** Derives the case stage from its lines (IN_PROCESSING → … → DELIVERED). */
  private async syncCase(tx: Tx, caseId: string, actorId: string) {
    const c = await tx.case.findUniqueOrThrow({
      where: { id: caseId },
      include: { lines: { select: { status: true } } },
    });
    const result = transitionCase(c, {
      type: "SYNC_LINES",
      lineStatuses: c.lines.map((l) => l.status),
    });
    if (!result.ok || result.status === c.status)
      return { status: c.status, effects: [] as SideEffect[] };
    return this.applyCase(
      tx,
      c,
      { type: "SYNC_LINES", lineStatuses: c.lines.map((l) => l.status) },
      actorId,
      result.status === "DELIVERED" ? { deliveredAt: new Date() } : {},
    );
  }

  private async applyLine(
    tx: Tx,
    line: OrderLine,
    event: LineEvent,
    actorId: string,
    extra: Prisma.OrderLineUpdateManyMutationInput = {},
  ) {
    const r = transitionLine(line.status, event);
    if (!r.ok) throw new BadRequestException(r.error);
    const res = await tx.orderLine.updateMany({
      where: { id: line.id, status: line.status },
      data: { ...extra, status: r.status },
    });
    if (res.count !== 1)
      throw new ConflictException("This service changed in the meantime. Refresh and try again.");
    await tx.caseEvent.create({
      data: {
        caseId: line.caseId,
        authorId: actorId,
        type: "LINE_STATUS",
        body: `${SERVICE_NAME[line.service]}: ${STATUS_TEXT(line.status)} → ${STATUS_TEXT(r.status)}.`,
      },
    });
    return r.status;
  }

  // ------------------------------------------------------------- effects

  /** Runs email side effects after commit. Never throws (actions succeeded). */
  private async runEffects(
    caseId: string,
    effects: SideEffect[],
    extra: { reason?: string; lineIds?: string[] } = {},
  ) {
    if (effects.length === 0) return;
    try {
      const c = await this.prisma.case.findUniqueOrThrow({
        where: { id: caseId },
        include: {
          owner: { select: { name: true, email: true } },
          organization: { select: { name: true } },
          lines: { include: { producer: true, reviewer: true, auditor: true } },
          missingRecords: { where: { status: "OPEN" }, select: { id: true } },
          invoiceLineItem: { include: { invoice: true } },
        },
      });
      const base = {
        "Client Name": c.contactName || c.owner.name,
        "Firm Name": c.organization.name,
        "Case Reference": c.caseNumber,
        "Portal Link": portalUrl(`/portal/cases/${c.id}`),
        Services: c.lines.map((l) => SERVICE_NAME[l.service]).join(", "),
        EDD: c.dueAt ? formatUsDate(c.dueAt) : "to be confirmed",
      };
      const to = c.contactEmail || c.owner.email;
      for (const effect of effects) {
        switch (effect) {
          case "EMAIL_RECORDS_RECEIVED":
            await this.mailer.sendTemplate({ key: "RECORDS_RECEIVED", to, caseId, values: base });
            break;
          case "EMAIL_ASSIGNMENT": {
            const targetLines = extra.lineIds
              ? c.lines.filter((l) => extra.lineIds!.includes(l.id))
              : c.lines;
            const people = new Map<string, { name: string; email: string; services: string[] }>();
            for (const l of targetLines)
              for (const p of [l.producer, l.reviewer, l.auditor])
                if (p) {
                  const cur = people.get(p.id) ?? { name: p.name, email: p.email, services: [] };
                  cur.services.push(SERVICE_NAME[l.service]);
                  people.set(p.id, cur);
                }
            for (const p of people.values()) {
              await this.mailer.sendTemplate({
                key: "ASSIGNMENT",
                to: p.email,
                caseId,
                values: {
                  ...base,
                  "Staff Name": p.name,
                  Services: [...new Set(p.services)].join(", "),
                  "Portal Link": portalUrl("/portal/work"),
                },
              });
            }
            break;
          }
          case "EMAIL_DELIVERY": {
            const inv = c.invoiceLineItem?.invoice;
            await this.mailer.sendTemplate({
              key: "DELIVERY",
              to,
              caseId,
              values: {
                ...base,
                "Deliverable Names": base.Services,
                "Invoice Summary": inv
                  ? `Invoice ${inv.number} for ${formatMoney(inv.amountCents)}, due ${formatUsDate(inv.dueAt)}, is available in the portal.`
                  : "An invoice will follow.",
                "Missing Records Count": String(c.missingRecords.length),
              },
            });
            break;
          }
          case "EMAIL_FOLLOW_UP": {
            const inv = c.invoiceLineItem?.invoice;
            await this.mailer.sendTemplate({
              key: "FOLLOW_UP",
              to,
              caseId,
              values: {
                ...base,
                "Delivery Date": c.deliveredAt ? formatUsDate(c.deliveredAt) : "",
                "Invoice Number": inv?.number ?? "invoice to follow",
                "Amount Due": inv ? formatMoney(inv.amountCents) : "",
              },
            });
            break;
          }
          case "EMAIL_PAYMENT_REMINDER": {
            const inv = c.invoiceLineItem?.invoice;
            if (inv)
              await this.mailer.sendTemplate({
                key: "PAYMENT_REMINDER",
                to,
                caseId,
                values: {
                  ...base,
                  "Invoice Number": inv.number,
                  "Amount Due": formatMoney(inv.amountCents),
                },
              });
            break;
          }
          case "EMAIL_ON_HOLD":
            await this.mailer.sendTemplate({
              key: "ON_HOLD",
              to,
              caseId,
              values: { ...base, Reason: extra.reason ?? "" },
            });
            break;
          default:
            break;
        }
      }
    } catch (err) {
      this.logger.warn(`side effects failed for case ${caseId}: ${(err as Error).message}`);
    }
  }

  // ------------------------------------------------------- client intake

  async submit(user: AuthUser, caseId: string) {
    const found = await this.cases.findOne(user, caseId);
    const missing: string[] = [];
    if (!found.matterName || found.matterName.trim().length < 2) missing.push("case name");
    if (!found.patientName?.trim()) missing.push("patient name");
    if (
      !found.dateOfInjury &&
      !found.dateOfInjuryUnknown &&
      !DOI_OPTIONAL_CASE_TYPES.has(found.caseType)
    )
      missing.push("date of injury");
    if (found.services.length === 0) missing.push("services");
    if (missing.length > 0)
      throw new BadRequestException(`Missing required fields: ${missing.join(", ")}.`);

    const effects = await this.prisma.$transaction(async (tx) => {
      const records = await tx.document.count({ where: { caseId, kind: "CLIENT_UPLOAD" } });
      const r = await this.applyCase(
        tx,
        found,
        { type: "SUBMIT", hasRecords: records > 0, serviceCount: found.services.length },
        user.id,
        { submittedAt: new Date() },
      );
      if (r.effects.includes("CREATE_ORDER_LINES")) {
        await tx.orderLine.createMany({
          data: found.services.map((service) => ({ caseId, service })),
          skipDuplicates: true,
        });
      }
      return r.effects;
    });
    void this.audit.log(user, { action: "case.submit", caseId });
    await this.runEffects(caseId, effects);
    return this.cases.findOne(user, caseId);
  }

  /** Called after a client uploads records (DocumentsService). */
  async recordsUploaded(user: AuthUser, caseId: string) {
    const c = await this.prisma.case.findUnique({ where: { id: caseId } });
    if (!c || c.status === "DRAFT") return;
    try {
      const effects = await this.prisma.$transaction(async (tx) => {
        const r = await this.applyCase(tx, c, { type: "RECORDS_UPLOADED" }, user.id);
        if (
          r.status === c.status &&
          !["RECORDS_REQUESTED", "RECORDS_RECEIVED"].includes(c.status)
        ) {
          await tx.caseEvent.create({
            data: {
              caseId,
              authorId: user.id,
              type: "NOTE",
              body: "Additional records received — regenerate the merged records to append them.",
            },
          });
        }
        return r.effects;
      });
      await this.runEffects(caseId, effects);
    } catch (err) {
      this.logger.warn(`records-uploaded transition skipped: ${(err as Error).message}`);
    }
  }

  // ------------------------------------------------------------- estimate

  /** The expected delivery date, counted from the start of processing. */
  private async dueFrom(c: Pick<Case, "dueAt" | "deliverySpeed">, start: Date) {
    if (c.dueAt) return {};
    const settings = await this.settings.get();
    const sla =
      c.deliverySpeed === "EXPEDITED" ? settings.rushSlaBusinessDays : settings.slaBusinessDays;
    return { dueAt: addBusinessDays(start, sla) };
  }

  async saveEstimate(user: AuthUser, caseId: string, dto: EstimateDto) {
    let c = await this.cases.findOne(user, caseId);
    // Cases submitted before order lines existed: create the missing lines
    // so every ordered service gets its share of hours and price.
    if (c.services.some((s) => !c.lines.some((l) => l.service === s))) {
      await this.prisma.orderLine.createMany({
        data: c.services.map((service) => ({ caseId, service })),
        skipDuplicates: true,
      });
      c = await this.cases.findOne(user, caseId);
    }
    if (!ESTIMATE_STAGES.has(c.status)) {
      throw new BadRequestException(
        "Estimates can be prepared once records are received and before delivery.",
      );
    }
    const settings = await this.settings.get();
    const inputs: EstimateInputs = {
      focusPages: dto.focusPages,
      nonFocusPages: dto.nonFocusPages,
      handwrittenPages: dto.handwrittenPages,
      poorQualityPages: dto.poorQualityPages,
      issuesToReview: dto.issuesToReview,
      analysisMinutes: dto.analysisMinutes,
      hourlyRateCents: dto.hourlyRateCents ?? settings.hourlyRateCents,
      rushPct: c.deliverySpeed === "EXPEDITED" ? settings.rushPct : 0,
      comments: dto.comments,
    };
    const result = calculateEstimate(inputs, settings.rates);
    const lineIds = new Set(c.lines.map((l) => l.id));
    for (const l of dto.lines ?? [])
      if (!lineIds.has(l.lineId)) throw new BadRequestException("Unknown service line.");

    // Default split: equal share of hours/price per service, overridable per line.
    const n = Math.max(1, c.lines.length);
    const overrides = new Map((dto.lines ?? []).map((l) => [l.lineId, l]));
    const lineData = c.lines.map((l) => {
      const o = overrides.get(l.id);
      return {
        id: l.id,
        estHoursLow: o?.hoursLow ?? Math.round((result.hoursLow / n) * 100) / 100,
        estHoursHigh: o?.hoursHigh ?? Math.round((result.hoursHigh / n) * 100) / 100,
        priceCents: o?.priceCents ?? Math.round(result.priceCents / n),
      };
    });
    // No catalog services (legacy free-text orders): price the case as a whole.
    const totalPrice = lineData.length
      ? lineData.reduce((s, l) => s + l.priceCents, 0)
      : result.priceCents;
    const sla =
      c.deliverySpeed === "EXPEDITED" ? settings.rushSlaBusinessDays : settings.slaBusinessDays;

    await this.prisma.$transaction(async (tx) => {
      await tx.case.update({
        where: { id: c.id },
        data: {
          estimate: { inputs, result, rates: settings.rates } as unknown as Prisma.InputJsonValue,
          estHoursLow: result.hoursLow,
          estHoursHigh: result.hoursHigh,
          estimatePriceCents: totalPrice,
          estimatorId: user.id,
          dueAt: addBusinessDays(new Date(), sla),
        },
      });
      for (const l of lineData) {
        await tx.orderLine.update({
          where: { id: l.id },
          data: {
            estHoursLow: l.estHoursLow,
            estHoursHigh: l.estHoursHigh,
            priceCents: l.priceCents,
          },
        });
      }
      await tx.caseEvent.create({
        data: { caseId: c.id, authorId: user.id, type: "NOTE", body: "Estimate updated." },
      });
    });
    void this.audit.log(user, { action: "estimate.save", caseId });
    return this.cases.findOne(user, caseId);
  }

  // ----------------------------------------------------------- operations

  async hold(user: AuthUser, caseId: string, reason: string) {
    const c = await this.cases.findOne(user, caseId);
    const effects = await this.prisma.$transaction((tx) =>
      this.applyCase(
        tx,
        c,
        { type: "HOLD", reason },
        user.id,
        { onHoldReason: reason },
        `Reason: ${reason}`,
      ).then((r) => r.effects),
    );
    void this.audit.log(user, { action: "case.hold", caseId });
    await this.runEffects(caseId, effects, { reason });
    return this.cases.findOne(user, caseId);
  }

  async resume(user: AuthUser, caseId: string) {
    const c = await this.cases.findOne(user, caseId);
    await this.prisma.$transaction((tx) =>
      this.applyCase(tx, c, { type: "RESUME" }, user.id, { onHoldReason: null }),
    );
    void this.audit.log(user, { action: "case.resume", caseId });
    return this.cases.findOne(user, caseId);
  }

  async cancel(user: AuthUser, caseId: string, reason: string) {
    const c = await this.cases.findOne(user, caseId);
    await this.prisma.$transaction((tx) =>
      this.applyCase(tx, c, { type: "CANCEL" }, user.id, {}, `Reason: ${reason}`),
    );
    void this.audit.log(user, { action: "case.cancel", caseId });
    return this.cases.findOne(user, caseId);
  }

  /**
   * "Send to client": the one moment deliverables, uploaded files and the
   * case invoice become visible in the client portal. Every service is
   * released as it stands (no review gate), the case is delivered (or, when
   * already delivered, what was added since is re-shared), the client is
   * emailed and it's logged on the timeline.
   */
  async sendToClient(user: AuthUser, caseId: string) {
    const c = await this.cases.findOne(user, caseId);
    const lines = await this.prisma.orderLine.findMany({ where: { caseId } });
    const check = transitionCase(c, { type: "SEND_TO_CLIENT" });
    if (!check.ok) throw new BadRequestException(check.error);

    // Each line's newest version; unsent drafts (incl. edits after an earlier send) go out now.
    const latest = new Map(
      await Promise.all(
        lines.map(async (l) => [l.id, await this.deliverables.latest(l.id)] as const),
      ),
    );
    const now = new Date();
    const firstSend = !DELIVERED_STAGES.has(c.status);

    const effects = await this.prisma.$transaction(async (tx) => {
      for (const line of lines) {
        let working = latest.get(line.id);
        // On an already-sent line, a draft that was only opened (never saved) stays put.
        if (
          line.status === "RELEASED" &&
          working &&
          !working.releasedAt &&
          working.updatedAt.getTime() - working.createdAt.getTime() <= 1000
        )
          working = null;
        if (line.status !== "RELEASED") {
          await this.applyLine(tx, line, { type: "FORCE_RELEASE" }, user.id, {
            currentVersion: working?.version ?? 0,
          });
        } else if (working && !working.releasedAt) {
          await tx.orderLine.update({
            where: { id: line.id },
            data: { currentVersion: working.version },
          });
        }
        if (working && !working.releasedAt)
          await tx.deliverable.update({
            where: { id: working.id },
            data: { releasedAt: now, releasedById: user.id },
          });
      }
      const fresh = await tx.case.findUniqueOrThrow({ where: { id: caseId } });
      const r = await this.applyCase(tx, fresh, { type: "SEND_TO_CLIENT" }, user.id, {
        sentToClientAt: now,
        ...(firstSend ? { deliveredAt: now } : {}),
      });
      await tx.caseEvent.create({
        data: {
          caseId,
          authorId: user.id,
          type: "RELEASE",
          body: firstSend
            ? "Deliverables, files and invoice sent to the client."
            : "Updated deliverables and files sent to the client.",
        },
      });
      return r.effects;
    });
    void this.audit.log(user, { action: "case.send_to_client", caseId });
    await this.runEffects(caseId, effects);
    return this.cases.findOne(user, caseId);
  }

  /** Coordinator adds a service (e.g. a Medical Chronology) to a live case. */
  async addService(user: AuthUser, caseId: string, service: ServiceCode) {
    const c = await this.cases.findOne(user, caseId);
    if (["DRAFT", "CLOSED", "CANCELED"].includes(c.status))
      throw new BadRequestException("Services can't be added at this stage.");
    if (c.lines.some((l) => l.service === service))
      throw new BadRequestException(`${SERVICE_NAME[service]} is already on this case.`);
    await this.prisma.$transaction([
      this.prisma.case.update({ where: { id: c.id }, data: { services: { push: service } } }),
      this.prisma.orderLine.create({ data: { caseId: c.id, service } }),
      this.prisma.caseEvent.create({
        data: {
          caseId: c.id,
          authorId: user.id,
          type: "NOTE",
          body: `${SERVICE_NAME[service]} added to the order.`,
        },
      }),
    ]);
    void this.audit.log(user, { action: "case.add-service", caseId, target: service });
    return this.cases.findOne(user, caseId);
  }

  async startProcessing(user: AuthUser, caseId: string) {
    const c = await this.cases.findOne(user, caseId);
    const allAssigned =
      c.lines.length > 0 && c.lines.every((l) => l.producerId && l.reviewerId && l.auditorId);
    const due = await this.dueFrom(c, new Date());
    const effects = await this.prisma.$transaction((tx) =>
      this.applyCase(
        tx,
        c,
        { type: "START_PROCESSING", allLinesAssigned: allAssigned },
        user.id,
        due,
      ).then((r) => r.effects),
    );
    await this.runEffects(caseId, effects);
    return this.cases.findOne(user, caseId);
  }

  async setDuplicate(user: AuthUser, caseId: string, isDuplicate: boolean) {
    await this.cases.updateTracker(user, caseId, { isDuplicate });
    return this.cases.findOne(user, caseId);
  }

  // ------------------------------------------------------------ assignment

  private async staffOk(id: string | null | undefined, roles: Role[]) {
    if (!id) return true;
    const u = await this.prisma.user.findFirst({
      where: { id, isActive: true, role: { in: roles } },
    });
    return !!u;
  }

  async assignLine(user: AuthUser, lineId: string, dto: AssignLineDto) {
    const line = await this.deliverables.lineFor(user, lineId);
    if (["DRAFT", "CANCELED", "CLOSED"].includes(line.case.status)) {
      throw new BadRequestException("Services can't be assigned at this stage.");
    }
    const next = {
      producerId: dto.producerId === undefined ? line.producerId : dto.producerId,
      reviewerId: dto.reviewerId === undefined ? line.reviewerId : dto.reviewerId,
      auditorId: dto.auditorId === undefined ? line.auditorId : dto.auditorId,
    };
    if (!(await this.staffOk(next.producerId, [Role.PRODUCER, Role.ADMIN])))
      throw new BadRequestException("The producer must be an active Producer.");
    if (!(await this.staffOk(next.reviewerId, [Role.REVIEWER, Role.ADMIN])))
      throw new BadRequestException("The reviewer must be an active Reviewer.");
    if (!(await this.staffOk(next.auditorId, [Role.AUDITOR, Role.ADMIN])))
      throw new BadRequestException("The auditor must be an active Auditor.");
    const sod = separationOfDutiesError(next);
    if (sod && !dto.separationOverrideReason)
      throw new BadRequestException(`${sod} Give an override reason to proceed.`);

    const changed = [
      next.producerId !== line.producerId,
      next.reviewerId !== line.reviewerId,
      next.auditorId !== line.auditorId,
    ].some(Boolean);
    await this.prisma.$transaction(async (tx) => {
      await tx.orderLine.update({
        where: { id: line.id },
        data: { ...next, sodOverrideReason: sod ? dto.separationOverrideReason : null },
      });
      await tx.caseEvent.create({
        data: {
          caseId: line.caseId,
          authorId: user.id,
          type: "ASSIGNMENT",
          body: `${SERVICE_NAME[line.service]} assigned.${sod ? ` Separation-of-duties override: ${dto.separationOverrideReason}` : ""}`,
        },
      });
    });
    void this.audit.log(user, { action: "line.assign", caseId: line.caseId, target: line.service });
    // Staff are told as soon as they're assigned, once the records are in.
    if (changed && line.case.status !== "RECORDS_REQUESTED") {
      await this.runEffects(line.caseId, ["EMAIL_ASSIGNMENT"], { lineIds: [line.id] });
    }
    return this.deliverables.lineFor(user, lineId);
  }

  // ----------------------------------------------------------- production

  async acknowledge(user: AuthUser, lineId: string) {
    const line = await this.deliverables.lineFor(user, lineId);
    if (user.role !== Role.ADMIN && line.producerId !== user.id)
      throw new ForbiddenException("Only the assigned producer can acknowledge.");
    if (!ACK_STAGES.has(line.case.status)) {
      throw new BadRequestException("Processing can't start until the records are received.");
    }
    const effects = await this.prisma.$transaction(async (tx) => {
      await this.applyLine(tx, line, { type: "ACKNOWLEDGE" }, user.id, {
        acknowledgedAt: new Date(),
      });
      const c = await tx.case.findUniqueOrThrow({
        where: { id: line.caseId },
        include: { lines: true },
      });
      if (STARTABLE_STAGES.has(c.status)) {
        const allAssigned = c.lines.every((l) => l.producerId && l.reviewerId && l.auditorId);
        if (allAssigned)
          return (
            await this.applyCase(
              tx,
              c,
              { type: "START_PROCESSING", allLinesAssigned: true },
              user.id,
              await this.dueFrom(c, new Date()),
            )
          ).effects;
      }
      return [] as SideEffect[];
    });
    void this.audit.log(user, {
      action: "line.acknowledge",
      caseId: line.caseId,
      target: line.service,
    });
    // Email C already went out at assignment; don't resend on START_PROCESSING here.
    await this.runEffects(
      line.caseId,
      effects.filter((e) => e !== "EMAIL_ASSIGNMENT"),
    );
    return { ok: true };
  }

  async submitLine(user: AuthUser, lineId: string) {
    const line = await this.deliverables.lineFor(user, lineId);
    if (user.role !== Role.ADMIN && line.producerId !== user.id)
      throw new ForbiddenException("Only the assigned producer can submit.");
    const has = await this.deliverables.hasLineContent(line);
    const effects = await this.prisma.$transaction(async (tx) => {
      await this.applyLine(tx, line, { type: "SUBMIT", hasContent: has }, user.id);
      return (await this.syncCase(tx, line.caseId, user.id)).effects;
    });
    void this.audit.log(user, { action: "line.submit", caseId: line.caseId, target: line.service });
    await this.runEffects(line.caseId, effects);
    return { ok: true };
  }

  async review(user: AuthUser, lineId: string, dto: ReviewDecisionDto) {
    const line = await this.deliverables.lineFor(user, lineId);
    if (user.role !== Role.ADMIN && line.reviewerId !== user.id)
      throw new ForbiddenException("Only the assigned reviewer can decide.");
    if (user.role !== Role.ADMIN && line.producerId === user.id && !line.sodOverrideReason)
      throw new ForbiddenException("You produced this service, so you can't review it.");
    const event: LineEvent =
      dto.decision === "PASS" ? { type: "PASS" } : { type: "RETURN", notes: dto.notes ?? "" };
    const effects = await this.prisma.$transaction(async (tx) => {
      await this.applyLine(tx, line, event, user.id);
      await tx.review.create({
        data: {
          orderLineId: line.id,
          reviewerId: user.id,
          decision: dto.decision,
          notes: dto.notes,
        },
      });
      return (await this.syncCase(tx, line.caseId, user.id)).effects;
    });
    void this.audit.log(user, {
      action: `line.review.${dto.decision.toLowerCase()}`,
      caseId: line.caseId,
      target: line.service,
    });
    await this.runEffects(line.caseId, effects);
    return { ok: true };
  }

  /** Final audit: QA checklist must pass to release; release locks the version. */
  async audit_(user: AuthUser, lineId: string, dto: AuditDecisionDto) {
    const line = await this.deliverables.lineFor(user, lineId);
    if (user.role !== Role.ADMIN && line.auditorId !== user.id)
      throw new ForbiddenException("Only the assigned auditor can decide.");
    if (
      user.role !== Role.ADMIN &&
      [line.producerId, line.reviewerId].includes(user.id) &&
      !line.sodOverrideReason
    )
      throw new ForbiddenException(
        "The final auditor must be independent of production and review.",
      );

    const latest = await this.deliverables.latest(line.id);
    const checks =
      line.service === "MMR"
        ? []
        : latest
          ? await this.deliverables.qa(line, this.deliverables.parse(latest.content))
          : [];
    const passed =
      line.service === "MMR"
        ? !!line.case.mmrStorageKey && dto.readThrough
        : !!latest && qaPassed(checks, dto.readThrough);
    const openRevision = await this.prisma.revision.findFirst({
      where: { orderLineId: line.id, status: "OPEN" },
    });

    const effects = await this.prisma.$transaction(async (tx) => {
      await tx.qaChecklist.create({
        data: {
          orderLineId: line.id,
          auditorId: user.id,
          items: {
            checks,
            readThrough: dto.readThrough,
            notes: dto.notes ?? null,
          } as unknown as Prisma.InputJsonValue,
          passed,
        },
      });
      if (dto.decision === "RETURN") {
        await this.applyLine(tx, line, { type: "RETURN", notes: dto.notes ?? "" }, user.id);
      } else {
        const now = new Date();
        await this.applyLine(tx, line, { type: "RELEASE", qaPassed: passed }, user.id, {
          currentVersion: latest?.version ?? 0,
        });
        if (latest) {
          await tx.deliverable.update({
            where: { id: latest.id },
            data: { releasedAt: now, releasedById: user.id },
          });
        } else if (line.service === "MMR") {
          await tx.deliverable.create({
            data: {
              orderLineId: line.id,
              version: 1,
              content: {
                schema: 1,
                service: "MMR",
                title: "Merged Medical Records",
                patient: line.case.patientName ?? "",
                sections: [],
              },
              releasedAt: now,
              releasedById: user.id,
            },
          });
        }
        await tx.caseEvent.create({
          data: {
            caseId: line.caseId,
            authorId: user.id,
            type: "RELEASE",
            body: `${SERVICE_NAME[line.service]} v${latest?.version ?? 1} released.`,
          },
        });
        if (openRevision) {
          await tx.revision.update({
            where: { id: openRevision.id },
            data: { status: "DONE", createdVersion: latest?.version },
          });
        }
        // A revision on a delivered case goes straight to the client (they're
        // emailed below), so it counts as sent.
        if (DELIVERED_STAGES.has(line.case.status))
          await tx.case.update({ where: { id: line.caseId }, data: { sentToClientAt: now } });
      }
      return (await this.syncCase(tx, line.caseId, user.id)).effects;
    });
    void this.audit.log(user, {
      action: `line.audit.${dto.decision.toLowerCase()}`,
      caseId: line.caseId,
      target: line.service,
    });
    await this.runEffects(line.caseId, effects);
    if (dto.decision === "RELEASE" && openRevision) {
      const c = await this.prisma.case.findUniqueOrThrow({
        where: { id: line.caseId },
        include: { owner: true },
      });
      await this.mailer.sendTemplate({
        key: "REVISION_COMPLETED",
        to: c.contactEmail || c.owner.email,
        caseId: c.id,
        values: {
          "Client Name": c.contactName || c.owner.name,
          "Case Reference": c.caseNumber,
          "Deliverable Names": SERVICE_NAME[line.service],
          "Portal Link": portalUrl(`/portal/cases/${c.id}`),
        },
      });
    }
    return { ok: true, passed, checks };
  }

  /** Client asks for changes to a delivered service: new version, back to production. */
  async requestRevision(user: AuthUser, lineId: string, text: string) {
    const line = await this.deliverables.lineFor(user, lineId);
    if (user.role !== Role.CLIENT && user.role !== Role.ADMIN) throw new ForbiddenException();
    await this.prisma.$transaction(async (tx) => {
      await this.applyLine(tx, line, { type: "REQUEST_REVISION" }, user.id);
      await tx.revision.create({ data: { orderLineId: line.id, requestedById: user.id, text } });
      await tx.caseEvent.create({
        data: {
          caseId: line.caseId,
          authorId: user.id,
          type: "REVISION",
          body: `Revision requested for ${SERVICE_NAME[line.service]}.`,
        },
      });
    });
    // The next version (copy of the release) is created on first edit.
    void this.audit.log(user, {
      action: "line.revision",
      caseId: line.caseId,
      target: line.service,
    });
    const c = await this.prisma.case.findUniqueOrThrow({
      where: { id: line.caseId },
      include: { owner: true },
    });
    await this.mailer.sendTemplate({
      key: "REVISION_RECEIVED",
      to: c.contactEmail || c.owner.email,
      caseId: c.id,
      values: {
        "Client Name": c.contactName || c.owner.name,
        "Case Reference": c.caseNumber,
        "Deliverable Names": SERVICE_NAME[line.service],
        "Portal Link": portalUrl(`/portal/cases/${c.id}`),
      },
    });
    return { ok: true };
  }

  // ----------------------------------------------------- follow-up & close

  /** Daily sweep: delivered ≥N days → follow-up (E); overdue invoice → payment pending. */
  async sweep(): Promise<{ followUps: number; overdue: number }> {
    const settings = await this.settings.get();
    const system = await this.systemActorId();
    if (!system) return { followUps: 0, overdue: 0 };
    const cutoff = new Date(Date.now() - settings.followUpDays * 86_400_000);
    let followUps = 0;
    let overdue = 0;

    const due = await this.prisma.case.findMany({
      where: { status: "DELIVERED", deliveredAt: { lte: cutoff } },
      take: 200,
    });
    for (const c of due) {
      try {
        const effects = await this.prisma.$transaction((tx) =>
          this.applyCase(tx, c, { type: "FOLLOW_UP_DUE" }, system).then((r) => r.effects),
        );
        await this.runEffects(c.id, effects);
        followUps++;
      } catch (err) {
        this.logger.warn(`follow-up skipped for ${c.id}: ${(err as Error).message}`);
      }
    }

    const late = await this.prisma.case.findMany({
      where: {
        status: "FOLLOW_UP",
        invoiceLineItem: { invoice: { status: "PENDING", dueAt: { lt: new Date() } } },
      },
      take: 200,
    });
    for (const c of late) {
      try {
        const effects = await this.prisma.$transaction((tx) =>
          this.applyCase(tx, c, { type: "INVOICE_OVERDUE" }, system).then((r) => r.effects),
        );
        await this.runEffects(c.id, effects);
        overdue++;
      } catch (err) {
        this.logger.warn(`overdue skipped for ${c.id}: ${(err as Error).message}`);
      }
    }
    return { followUps, overdue };
  }

  /** Called when an invoice is paid: closes its delivered cases (SOP 14–15). */
  async invoicePaid(actor: AuthUser, invoiceId: string) {
    const items = await this.prisma.invoiceLineItem.findMany({
      where: { invoiceId },
      include: { case: { include: { lines: { include: { revisions: true } } } } },
    });
    for (const item of items) {
      const c = item.case;
      const openRevisions = c.lines
        .flatMap((l) => l.revisions)
        .filter((r) => r.status === "OPEN").length;
      try {
        await this.prisma.$transaction((tx) =>
          this.applyCase(tx, c, { type: "INVOICE_PAID", openRevisions }, actor.id, {
            closedAt: new Date(),
          }),
        );
        void this.audit.log(actor, { action: "case.close", caseId: c.id });
      } catch {
        // Not yet delivered, or revisions open — stays as is.
      }
    }
  }

  private async systemActorId() {
    const admin = await this.prisma.user.findFirst({
      where: { role: Role.ADMIN, isActive: true },
      orderBy: { createdAt: "asc" },
    });
    return admin?.id ?? null;
  }

  // ---------------------------------------------------------- staff queues

  /** Lines waiting on this user, by role (producer / reviewer / auditor queues). */
  async myQueue(user: AuthUser, as: "producer" | "reviewer" | "auditor") {
    const roleField =
      as === "producer" ? "producerId" : as === "reviewer" ? "reviewerId" : "auditorId";
    const statuses: LineStatus[] =
      as === "producer"
        ? ["NOT_STARTED", "IN_PRODUCTION", "RETURNED", "REVISION_REQUESTED", "NEEDS_UPDATE"]
        : as === "reviewer"
          ? ["UNDER_REVIEW"]
          : ["FINAL_AUDIT"];
    const where: Prisma.OrderLineWhereInput = {
      ...(user.role === Role.ADMIN ? {} : { [roleField]: user.id }),
      case: { status: { notIn: ["DRAFT", "CANCELED", "CLOSED"] } },
    };
    const [active, done] = await Promise.all([
      this.prisma.orderLine.findMany({
        where: { ...where, status: { in: statuses } },
        include: {
          case: {
            select: {
              id: true,
              caseNumber: true,
              matterName: true,
              patientName: true,
              dueAt: true,
              status: true,
              mmrPageCount: true,
              organization: { select: { name: true } },
            },
          },
          producer: { select: { id: true, name: true } },
          reviewer: { select: { id: true, name: true } },
          auditor: { select: { id: true, name: true } },
        },
        orderBy: [{ case: { dueAt: "asc" } }, { createdAt: "asc" }],
        take: 200,
      }),
      this.prisma.orderLine.findMany({
        where: { ...where, status: { notIn: statuses } },
        include: {
          case: {
            select: { id: true, caseNumber: true, matterName: true, dueAt: true, status: true },
          },
        },
        orderBy: { updatedAt: "desc" },
        take: 50,
      }),
    ]);
    return { active, done };
  }

  async staffOptions() {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: [Role.PRODUCER, Role.REVIEWER, Role.AUDITOR, Role.ADMIN] },
      },
      select: { id: true, name: true, role: true, specialty: true },
      orderBy: { name: "asc" },
    });
    // Current open workload per person (lines not yet released).
    const lines = await this.prisma.orderLine.findMany({
      where: {
        status: { not: "RELEASED" },
        case: { status: { notIn: ["CANCELED", "CLOSED", "DRAFT"] } },
      },
      select: { producerId: true, reviewerId: true, auditorId: true, estHoursHigh: true },
    });
    const load = new Map<string, { lines: number; hours: number }>();
    for (const l of lines)
      for (const id of [l.producerId, l.reviewerId, l.auditorId])
        if (id) {
          const cur = load.get(id) ?? { lines: 0, hours: 0 };
          cur.lines++;
          cur.hours += l.estHoursHigh ? Number(l.estHoursHigh) : 0;
          load.set(id, cur);
        }
    return users.map((u) => ({ ...u, load: load.get(u.id) ?? { lines: 0, hours: 0 } }));
  }
}
