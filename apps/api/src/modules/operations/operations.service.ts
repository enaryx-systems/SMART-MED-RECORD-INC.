import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { LeadStatus, OrgKind, Prisma, Role, type Certainty } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { AuditService } from "../../common/audit/audit.service";
import { MailerService, portalUrl } from "../../common/email/mailer.service";
import { SettingsService, type PortalSettings } from "../../common/settings/settings.service";
import { DEFAULT_EMAIL_TEMPLATES } from "../../common/email/email-templates";
import { parsePagination, type PageQuery } from "../../common/pagination/pagination";
import type { AuthUser } from "../../common/auth/auth-user";
import { CasesService } from "../cases/cases.service";
import { UsersService } from "../users/users.service";

export interface MissingRecordInput {
  period: string;
  provider?: string;
  needed: string;
  certainty: Certainty;
  statement?: string;
  pageRefs?: number[];
}

export const PORTAL_REGISTRATION = "Portal registration";

export interface LeadInput {
  name: string;
  firm: string;
  email: string;
  phone?: string;
  practiceArea?: string;
  caseVolume?: string;
  message?: string;
}

// Operations support: missing records (Delivery Mail table), leads/CRM
// (SOP step 1), settings, email templates, audit & email logs.
@Injectable()
export class OperationsService {
  constructor(
    private prisma: PrismaService,
    private cases: CasesService,
    private audit: AuditService,
    private mailer: MailerService,
    private settings: SettingsService,
    private users: UsersService,
  ) {}

  // ------------------------------------------------------ missing records

  async listMissing(user: AuthUser, caseId: string) {
    await this.cases.findOne(user, caseId);
    return this.prisma.missingRecord.findMany({ where: { caseId }, orderBy: { createdAt: "asc" } });
  }

  async addMissing(user: AuthUser, caseId: string, dto: MissingRecordInput) {
    await this.cases.findOne(user, caseId);
    const row = await this.prisma.missingRecord.create({
      data: { caseId, ...dto, pageRefs: dto.pageRefs ?? [] },
    });
    void this.audit.log(user, { action: "missing.add", caseId });
    return row;
  }

  private async missingFor(user: AuthUser, id: string) {
    const row = await this.prisma.missingRecord.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Item not found.");
    await this.cases.findOne(user, row.caseId);
    return row;
  }

  async updateMissing(
    user: AuthUser,
    id: string,
    dto: Partial<MissingRecordInput> & { status?: string },
  ) {
    const row = await this.missingFor(user, id);
    if (user.role === Role.CLIENT) {
      // Firms can only confirm they've supplied an item.
      if (Object.keys(dto).some((k) => k !== "status") || dto.status !== "RECEIVED")
        throw new ForbiddenException();
    }
    if (dto.status && !["OPEN", "REQUESTED", "RECEIVED", "DISMISSED"].includes(dto.status))
      throw new BadRequestException("Unknown status.");
    const updated = await this.prisma.missingRecord.update({ where: { id: row.id }, data: dto });
    void this.audit.log(user, { action: "missing.update", caseId: row.caseId });
    return updated;
  }

  async deleteMissing(user: AuthUser, id: string) {
    const row = await this.missingFor(user, id);
    await this.prisma.missingRecord.delete({ where: { id: row.id } });
    void this.audit.log(user, { action: "missing.delete", caseId: row.caseId });
    return { ok: true };
  }

  async requestMissing(user: AuthUser, caseId: string) {
    const c = await this.cases.findOne(user, caseId);
    const open = await this.prisma.missingRecord.count({ where: { caseId, status: "OPEN" } });
    if (open === 0) throw new BadRequestException("There are no open missing-record items.");
    await this.prisma.$transaction([
      this.prisma.missingRecord.updateMany({
        where: { caseId, status: "OPEN" },
        data: { status: "REQUESTED" },
      }),
      this.prisma.caseEvent.create({
        data: {
          caseId,
          authorId: user.id,
          type: "NOTE",
          body: `Missing records requested from the client (${open}).`,
        },
      }),
    ]);
    await this.mailer.sendTemplate({
      key: "MISSING_RECORDS",
      to: c.contactEmail || c.owner.email,
      caseId,
      values: {
        "Client Name": c.contactName || c.owner.name,
        "Case Reference": c.caseNumber,
        "Missing Records Count": String(open),
        "Portal Link": portalUrl(`/portal/cases/${caseId}`),
      },
    });
    return { requested: open };
  }

  // ----------------------------------------------------------------- leads

  /** Public: a website demo request, or a portal "Request access" registration. */
  async createLead(dto: LeadInput, source: "Website" | typeof PORTAL_REGISTRATION = "Website") {
    const lead = await this.prisma.lead.create({ data: { ...dto, source } });
    const coordinators = await this.prisma.user.findMany({
      where: { role: Role.ADMIN, isActive: true },
      select: { email: true },
    });
    for (const c of coordinators) {
      await this.mailer.sendTemplate({
        key: "LEAD_RECEIVED",
        to: c.email,
        values: {
          "Client Name": dto.name,
          "Firm Name": dto.firm,
          "Portal Link": portalUrl("/portal/admin/leads"),
        },
      });
    }
    return { ok: true, id: lead.id };
  }

  async listLeads(query: PageQuery & { status?: string; search?: string }) {
    const { page, pageSize, skip, take } = parsePagination(query);
    const where: Prisma.LeadWhereInput = {
      ...(query.status && (Object.values(LeadStatus) as string[]).includes(query.status)
        ? { status: query.status as LeadStatus }
        : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: "insensitive" } },
              { firm: { contains: query.search.trim(), mode: "insensitive" } },
              { email: { contains: query.search.trim(), mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.lead.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
      this.prisma.lead.count({ where }),
    ]);
    return { data, total, page, pageSize };
  }

  async updateLead(
    user: AuthUser,
    id: string,
    dto: { status?: LeadStatus; notes?: string; source?: string },
  ) {
    const lead = await this.prisma.lead.update({ where: { id }, data: dto }).catch(() => null);
    if (!lead) throw new NotFoundException("Lead not found.");
    void this.audit.log(user, { action: "lead.update", target: id });
    return lead;
  }

  async addLead(user: AuthUser, dto: LeadInput & { source?: string }) {
    const lead = await this.prisma.lead.create({ data: { ...dto, source: dto.source ?? "Phone" } });
    void this.audit.log(user, { action: "lead.add", target: lead.id });
    return lead;
  }

  /** "Convert to firm": creates the client organization from the lead. */
  async convertLead(user: AuthUser, id: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException("Lead not found.");
    if (lead.status === "CONVERTED")
      throw new BadRequestException("This lead was already converted.");
    const [org] = await this.prisma.$transaction([
      this.prisma.organization.create({ data: { name: lead.firm, kind: OrgKind.CLIENT_FIRM } }),
      this.prisma.lead.update({ where: { id }, data: { status: "CONVERTED" } }),
    ]);
    void this.audit.log(user, { action: "lead.convert", target: org.id });
    return org;
  }

  /**
   * "Approve": verifies a lead into a client login — puts the person in an
   * existing client firm or a new one named after the lead's firm, creates
   * their account with the password the admin will share, and marks the
   * lead converted. A new firm is created in the same write as the account,
   * so a failed account never leaves an empty firm behind.
   */
  async approveLead(
    user: AuthUser,
    id: string,
    dto: { name: string; email: string; password: string; organizationId?: string },
  ) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException("Lead not found.");
    if (lead.status === "CONVERTED")
      throw new BadRequestException("This lead was already approved.");

    let organizationId = "";
    if (dto.organizationId) {
      const found = await this.prisma.organization.findUnique({
        where: { id: dto.organizationId },
        select: { kind: true },
      });
      if (!found || found.kind !== OrgKind.CLIENT_FIRM)
        throw new BadRequestException("Choose a client firm.");
      organizationId = dto.organizationId;
    }
    // No firm picked → the account creates a new one named after the lead's.
    const account = await this.users.create(
      {
        name: dto.name,
        email: dto.email,
        password: dto.password,
        role: Role.CLIENT,
        organizationId,
      },
      { newFirmName: organizationId ? undefined : lead.firm },
    );
    const org = account.organization;

    await this.prisma.lead.update({ where: { id }, data: { status: "CONVERTED" } });
    void this.audit.log(user, { action: "lead.approve", target: account.id });
    return { organization: org, user: account };
  }

  // -------------------------------------------------------------- settings

  getSettings() {
    return this.settings.get();
  }

  async updateSettings(user: AuthUser, patch: Partial<PortalSettings>) {
    const next = await this.settings.update(patch);
    void this.audit.log(user, { action: "settings.update" });
    return next;
  }

  // -------------------------------------------------------- email templates

  async listTemplates() {
    const overrides = await this.prisma.emailTemplate.findMany();
    const byKey = new Map(overrides.map((o) => [o.key, o]));
    return DEFAULT_EMAIL_TEMPLATES.map((t) => ({
      key: t.key,
      label: t.label,
      subject: byKey.get(t.key)?.subject ?? t.subject,
      body: byKey.get(t.key)?.body ?? t.body,
      customized: byKey.has(t.key),
      defaultSubject: t.subject,
      defaultBody: t.body,
    }));
  }

  private resetTemplate(key: string) {
    return this.prisma.emailTemplate.deleteMany({ where: { key } });
  }

  private saveTemplate(key: string, dto: { subject: string; body: string }) {
    return this.prisma.emailTemplate.upsert({
      where: { key },
      create: { key, ...dto },
      update: dto,
    });
  }

  async updateTemplate(user: AuthUser, key: string, dto: { subject: string; body: string } | null) {
    if (!DEFAULT_EMAIL_TEMPLATES.some((t) => t.key === key))
      throw new NotFoundException("Unknown template.");
    await (dto === null ? this.resetTemplate(key) : this.saveTemplate(key, dto));
    void this.audit.log(user, { action: "email-template.update", target: key });
    return this.listTemplates();
  }

  // ------------------------------------------------------------------ logs

  async auditLog(query: PageQuery & { caseId?: string; action?: string }) {
    const { page, pageSize, skip, take } = parsePagination(query);
    const where: Prisma.AuditLogWhereInput = {
      ...(query.caseId ? { caseId: query.caseId } : {}),
      ...(query.action ? { action: { startsWith: query.action } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
      this.prisma.auditLog.count({ where }),
    ]);
    const ids = [...new Set(rows.map((r) => r.actorId).filter(Boolean) as string[])];
    const actors = ids.length
      ? await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, role: true },
        })
      : [];
    const byId = new Map(actors.map((a) => [a.id, a]));
    return {
      data: rows.map((r) => ({ ...r, actor: r.actorId ? (byId.get(r.actorId) ?? null) : null })),
      total,
      page,
      pageSize,
    };
  }

  async emailLog(query: PageQuery & { caseId?: string }) {
    const { page, pageSize, skip, take } = parsePagination(query);
    const where: Prisma.EmailLogWhereInput = query.caseId ? { caseId: query.caseId } : {};
    const [data, total] = await Promise.all([
      this.prisma.emailLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
        include: { case: { select: { caseNumber: true } } },
      }),
      this.prisma.emailLog.count({ where }),
    ]);
    return { data, total, page, pageSize };
  }

  async caseEmails(user: AuthUser, caseId: string) {
    await this.cases.findOne(user, caseId);
    return this.prisma.emailLog.findMany({ where: { caseId }, orderBy: { createdAt: "desc" } });
  }

  /** Reports (Build Spec §7.8): turnaround, on-time %, volume and revenue. */
  async reports() {
    const delivered = await this.prisma.case.findMany({
      where: { deliveredAt: { not: null } },
      select: {
        submittedAt: true,
        deliveredAt: true,
        dueAt: true,
        organizationId: true,
        estimatePriceCents: true,
        lines: { select: { service: true } },
      },
    });
    const days = delivered
      .filter((c) => c.submittedAt && c.deliveredAt)
      .map((c) => (c.deliveredAt!.getTime() - c.submittedAt!.getTime()) / 86_400_000);
    const onTime = delivered.filter(
      (c) => c.dueAt && c.deliveredAt && c.deliveredAt <= c.dueAt,
    ).length;
    const byService = new Map<string, number>();
    for (const c of delivered)
      for (const l of c.lines) byService.set(l.service, (byService.get(l.service) ?? 0) + 1);
    const orgs = await this.prisma.organization.findMany({ select: { id: true, name: true } });
    const orgName = new Map(orgs.map((o) => [o.id, o.name]));
    const byFirm = new Map<string, { cases: number; revenueCents: number }>();
    for (const c of delivered) {
      const cur = byFirm.get(c.organizationId) ?? { cases: 0, revenueCents: 0 };
      cur.cases++;
      cur.revenueCents += c.estimatePriceCents ?? 0;
      byFirm.set(c.organizationId, cur);
    }
    const reviews = await this.prisma.review.groupBy({ by: ["decision"], _count: { _all: true } });
    return {
      deliveredCases: delivered.length,
      avgTurnaroundDays: days.length
        ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10
        : null,
      onTimePct: delivered.length ? Math.round((onTime / delivered.length) * 100) : null,
      byService: [...byService.entries()]
        .map(([service, count]) => ({ service, count }))
        .sort((a, b) => b.count - a.count),
      byFirm: [...byFirm.entries()]
        .map(([id, v]) => ({ firm: orgName.get(id) ?? id, ...v }))
        .sort((a, b) => b.cases - a.cases),
      reviewDecisions: Object.fromEntries(reviews.map((r) => [r.decision, r._count._all])),
    };
  }
}
