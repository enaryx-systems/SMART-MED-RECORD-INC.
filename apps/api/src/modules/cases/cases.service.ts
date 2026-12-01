import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { CaseStatus, CaseType, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { EmailService } from "../../common/email/email.service";
import type { AuthUser } from "../../common/auth/auth-user";
import { parsePagination, parseSort, type PageQuery } from "../../common/pagination/pagination";
import { CreateCaseDto } from "./dto/create-case.dto";
import { UpdateCaseDto } from "./dto/update-case.dto";
import { UpdateCaseStatusDto } from "./dto/update-case-status.dto";
import { AssignCaseDto } from "./dto/assign-case.dto";
import { CreateCaseEventDto } from "./dto/create-case-event.dto";
import { UpdateCaseTrackerDto } from "./dto/update-case-tracker.dto";
import { DOI_OPTIONAL_CASE_TYPES } from "./case-catalog";

const ALL_STATUSES: CaseStatus[] = [
  "DRAFT",
  "NEW",
  "IN_PROGRESS",
  "ON_HOLD",
  "AWAITING_DELIVERY",
  "DELIVERED",
  "CANCELED",
];

const CASE_SORT_COLUMNS = ["createdAt", "caseNumber", "matterName", "status", "dueAt"] as const;

export interface ListCasesQuery extends PageQuery {
  status?: string;
  caseType?: string;
  organizationId?: string;
  reviewerId?: string;
  ownerId?: string;
  createdFrom?: string;
  createdTo?: string;
  search?: string;
}

const CASE_STATUS_VALUES = new Set<string>(ALL_STATUSES);
const CASE_TYPE_VALUES = new Set<string>(Object.values(CaseType));

function parseMultiValue<T extends string>(raw: string | undefined, allowed: Set<string>): T[] {
  return (raw
    ?.split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((v) => allowed.has(v)) ?? []) as T[];
}

// "YYYY-MM-DD" → Date at UTC midnight (columns are @db.Date); null clears.
function toDate(value: string | null | undefined) {
  if (value === undefined) return undefined;
  return value === null ? null : new Date(value);
}

function defined<T extends object>(obj: T) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

// Maps the writable case fields from the DTO onto Prisma data. Only keys the
// caller sent are included, so PATCH leaves the rest untouched.
function caseFields(dto: UpdateCaseDto) {
  const doiUnknown = dto.dateOfInjuryUnknown;
  return defined({
    matterName: dto.matterName,
    caseType: dto.caseType,
    patientName: dto.patientName,
    patientDob: toDate(dto.patientDob),
    patientSex: dto.patientSex,
    dateOfInjury: doiUnknown === true ? null : toDate(dto.dateOfInjury),
    dateOfInjuryUnknown: doiUnknown,
    incidentDescription: dto.incidentDescription,
    insuredName: dto.insuredName,
    claimNumber: dto.claimNumber,
    attorneyName: dto.attorneyName,
    contactName: dto.contactName,
    contactEmail: dto.contactEmail,
    contactPhone: dto.contactPhone,
    caseOverview: dto.caseOverview,
    caseIssues: dto.caseIssues,
    specificInstructions: dto.specificInstructions,
    services: dto.services,
    serviceOptions:
      dto.serviceOptions === undefined
        ? undefined
        : (dto.serviceOptions as unknown as Prisma.InputJsonValue),
    otherServicesNote: dto.otherServicesNote,
    deliverySpeed: dto.deliverySpeed,
    pdfReference: dto.pdfReference,
    batesReference: dto.batesReference,
  });
}

function parseIdList(raw: string | undefined): string[] {
  return (
    raw
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean) ?? []
  );
}

@Injectable()
export class CasesService {
  constructor(
    private prisma: PrismaService,
    private email: EmailService,
  ) {}

  private scopeFor(user: AuthUser) {
    switch (user.role) {
      case Role.CLIENT:
        return { organizationId: user.organizationId };
      case Role.REVIEWER:
        return { assignedReviewerId: user.id };
      case Role.ADMIN:
      default:
        return {};
    }
  }

  async list(user: AuthUser, query: ListCasesQuery) {
    const { page, pageSize, skip, take } = parsePagination(query);
    const { column, dir } = parseSort(query, CASE_SORT_COLUMNS, "createdAt");
    const statuses = parseMultiValue<CaseStatus>(query.status, CASE_STATUS_VALUES);
    const caseTypes = parseMultiValue<CaseType>(query.caseType, CASE_TYPE_VALUES);
    const where = {
      ...this.scopeFor(user),
      ...(statuses.length === 1
        ? { status: statuses[0] }
        : statuses.length > 1
          ? { status: { in: statuses } }
          : {}),
      ...(caseTypes.length === 1
        ? { caseType: caseTypes[0] }
        : caseTypes.length > 1
          ? { caseType: { in: caseTypes } }
          : {}),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
      ...(() => {
        const reviewerIds = parseIdList(query.reviewerId);
        if (reviewerIds.length === 1) return { assignedReviewerId: reviewerIds[0] };
        if (reviewerIds.length > 1) return { assignedReviewerId: { in: reviewerIds } };
        return {};
      })(),
      ...(() => {
        const ownerIds = parseIdList(query.ownerId);
        if (ownerIds.length === 1) return { ownerId: ownerIds[0] };
        if (ownerIds.length > 1) return { ownerId: { in: ownerIds } };
        return {};
      })(),
      ...(query.createdFrom || query.createdTo
        ? {
            createdAt: {
              ...(query.createdFrom ? { gte: new Date(query.createdFrom) } : {}),
              ...(query.createdTo ? { lte: new Date(query.createdTo) } : {}),
            },
          }
        : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { matterName: { contains: query.search.trim(), mode: "insensitive" as const } },
              { caseNumber: { contains: query.search.trim(), mode: "insensitive" as const } },
              { patientName: { contains: query.search.trim(), mode: "insensitive" as const } },
              { claimNumber: { contains: query.search.trim(), mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.case.findMany({
        where,
        orderBy: { [column]: dir },
        skip,
        take,
        include: {
          owner: { select: { name: true, email: true } },
          organization: { select: { id: true, name: true } },
          assignedReviewer: { select: { id: true, name: true } },
        },
      }),
      this.prisma.case.count({ where }),
    ]);

    return { data, total, page, pageSize };
  }

  private statsScope(user: AuthUser, organizationId?: string) {
    return {
      ...this.scopeFor(user),
      ...(organizationId ? { organizationId } : {}),
    };
  }

  async stats(user: AuthUser, organizationId?: string) {
    const where = this.statsScope(user, organizationId);

    const [grouped, byOrg, byReviewer] = await Promise.all([
      this.prisma.case.groupBy({ by: ["status"], where, _count: { _all: true } }),
      this.prisma.case.groupBy({ by: ["organizationId"], where, _count: { _all: true } }),
      this.prisma.case.groupBy({ by: ["assignedReviewerId"], where, _count: { _all: true } }),
    ]);

    const counts = Object.fromEntries(ALL_STATUSES.map((s) => [s, 0])) as Record<
      CaseStatus,
      number
    >;
    for (const row of grouped) counts[row.status] = row._count._all;

    const orgIds = byOrg.map((r) => r.organizationId);
    const orgs = orgIds.length
      ? await this.prisma.organization.findMany({
          where: { id: { in: orgIds } },
          select: { id: true, name: true },
        })
      : [];
    const orgNameById = new Map(orgs.map((o) => [o.id, o.name]));
    const byOrganization = byOrg
      .map((row) => ({
        organizationId: row.organizationId,
        organizationName: orgNameById.get(row.organizationId) ?? "Unknown",
        count: row._count._all,
      }))
      .sort((a, b) => b.count - a.count);

    const reviewerIds = byReviewer
      .map((r) => r.assignedReviewerId)
      .filter((id): id is string => !!id);
    const reviewers = reviewerIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: reviewerIds } },
          select: { id: true, name: true },
        })
      : [];
    const reviewerNameById = new Map(reviewers.map((r) => [r.id, r.name]));
    const byReviewerList = byReviewer
      .filter((row) => row.assignedReviewerId)
      .map((row) => ({
        reviewerId: row.assignedReviewerId as string,
        reviewerName: reviewerNameById.get(row.assignedReviewerId as string) ?? "Unknown",
        count: row._count._all,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      counts,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
      byOrganization,
      byReviewer: byReviewerList,
    };
  }

  async create(user: AuthUser, dto: CreateCaseDto) {
    return this.prisma.$transaction(async (tx) => {
      const seq = await tx.caseNumberSequence.update({
        where: { id: 1 },
        data: { value: { increment: 1 } },
      });
      const caseNumber = `SMR-${String(seq.value).padStart(5, "0")}`;
      return tx.case.create({
        data: {
          ...caseFields(dto),
          caseNumber,
          matterName: dto.matterName,
          caseType: dto.caseType,
          status: "DRAFT",
          organizationId: user.organizationId,
          ownerId: user.id,
        },
      });
    });
  }

  async findOne(user: AuthUser, id: string) {
    const found = await this.prisma.case.findFirst({
      where: { id, ...this.scopeFor(user) },
      include: {
        owner: { select: { name: true, email: true } },
        organization: { select: { id: true, name: true } },
        assignedReviewer: { select: { id: true, name: true } },
      },
    });
    if (!found) throw new NotFoundException("Case not found.");
    return found;
  }

  async update(user: AuthUser, id: string, dto: UpdateCaseDto) {
    const found = await this.findOne(user, id);
    if (found.status !== "DRAFT") {
      throw new ForbiddenException("Only draft cases can be edited.");
    }

    return this.prisma.case.update({
      where: { id: found.id },
      data: caseFields(dto),
    });
  }

  async submit(user: AuthUser, id: string) {
    const found = await this.findOne(user, id);
    if (found.status !== "DRAFT") {
      throw new ForbiddenException("This case has already been submitted.");
    }

    const missing: string[] = [];
    if (!found.matterName || found.matterName.trim().length < 2) missing.push("case name");
    if (!found.caseType) missing.push("case type");
    if (!found.patientName?.trim()) missing.push("patient name");
    if (
      !found.dateOfInjury &&
      !found.dateOfInjuryUnknown &&
      !DOI_OPTIONAL_CASE_TYPES.has(found.caseType)
    ) {
      missing.push("date of injury");
    }
    if (found.services.length === 0) missing.push("services");
    if (missing.length > 0) {
      throw new BadRequestException(`Missing required fields: ${missing.join(", ")}.`);
    }

    return this.prisma.case.update({
      where: { id: found.id },
      data: { status: "NEW", submittedAt: new Date() },
    });
  }

  async updateStatus(user: AuthUser, id: string, dto: UpdateCaseStatusDto) {
    const found = await this.findOne(user, id);
    const [updated] = await this.prisma.$transaction([
      this.prisma.case.update({
        where: { id: found.id },
        data: { status: dto.status },
      }),
      this.prisma.caseEvent.create({
        data: {
          caseId: found.id,
          authorId: user.id,
          type: "STATUS_CHANGE",
          body: `Status changed from ${found.status} to ${dto.status}.`,
        },
      }),
    ]);
    void this.email.send({
      to: found.owner.email,
      subject: `Case ${found.caseNumber} status updated`,
      text: `Your case ${found.caseNumber} (${found.matterName}) is now ${dto.status}.`,
    });
    return updated;
  }

  async assign(user: AuthUser, id: string, dto: AssignCaseDto) {
    const found = await this.findOne(user, id);
    const reviewerId = dto.assignedReviewerId ?? null;

    if (reviewerId) {
      const reviewer = await this.prisma.user.findFirst({
        where: { id: reviewerId, role: Role.REVIEWER, isActive: true },
      });
      if (!reviewer) throw new BadRequestException("Reviewer not found.");
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.case.update({
        where: { id: found.id },
        data: { assignedReviewerId: reviewerId },
      }),
      this.prisma.caseEvent.create({
        data: {
          caseId: found.id,
          authorId: user.id,
          type: "ASSIGNMENT",
          body: reviewerId ? `Case assigned to reviewer.` : `Case unassigned.`,
        },
      }),
    ]);
    return updated;
  }

  async updateTracker(user: AuthUser, id: string, dto: UpdateCaseTrackerDto) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.case.findFirst({
        where: { id, ...this.scopeFor(user) },
        select: { id: true, estHoursLow: true, estHoursHigh: true },
      });
      if (!found) throw new NotFoundException("Case not found.");

      const low = dto.estHoursLow !== undefined ? dto.estHoursLow : found.estHoursLow?.toNumber();
      const high =
        dto.estHoursHigh !== undefined ? dto.estHoursHigh : found.estHoursHigh?.toNumber();
      if (low != null && high != null && low > high) {
        throw new BadRequestException("Estimated hours: low must not exceed high.");
      }

      const updated = await tx.case.update({
        where: { id: found.id },
        data: defined({
          estHoursLow: dto.estHoursLow,
          estHoursHigh: dto.estHoursHigh,
          prodHours: dto.prodHours,
          isDuplicate: dto.isDuplicate,
        }),
      });
      await tx.caseEvent.create({
        data: {
          caseId: found.id,
          authorId: user.id,
          type: "NOTE",
          body:
            dto.isDuplicate === undefined
              ? "Tracker hours updated."
              : dto.isDuplicate
                ? "Case flagged as a duplicate."
                : "Duplicate flag cleared.",
        },
      });
      return updated;
    });
  }

  async listEvents(user: AuthUser, id: string) {
    await this.findOne(user, id);
    return this.prisma.caseEvent.findMany({
      where: { caseId: id },
      orderBy: { createdAt: "asc" },
      include: { author: { select: { name: true, role: true } } },
    });
  }

  async addEvent(user: AuthUser, id: string, dto: CreateCaseEventDto) {
    await this.findOne(user, id);
    return this.prisma.caseEvent.create({
      data: {
        caseId: id,
        authorId: user.id,
        type: "NOTE",
        body: dto.body,
      },
      include: { author: { select: { name: true, role: true } } },
    });
  }
}
