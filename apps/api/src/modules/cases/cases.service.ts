import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { CaseStatus, CaseType, Prisma, Role } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth-user";
import { parsePagination, parseSort, type PageQuery } from "../../common/pagination/pagination";
import { CreateCaseDto } from "./dto/create-case.dto";
import { UpdateCaseDto } from "./dto/update-case.dto";
import { AssignCaseDto } from "./dto/assign-case.dto";
import { CreateCaseEventDto } from "./dto/create-case-event.dto";
import { UpdateCaseTrackerDto } from "./dto/update-case-tracker.dto";

const ALL_STATUSES = Object.values(CaseStatus);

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
  constructor(private prisma: PrismaService) {}

  // Tenant / assignment scope applied to every case query. Staff see cases
  // where they hold any role on any order line (plus the legacy case-level
  // reviewer); BILLING has no case-content access (CLAUDE.md). A DRAFT case
  // is the client's own until they submit it: staff never see it.
  scopeFor(user: AuthUser): Prisma.CaseWhereInput {
    if (user.role === Role.CLIENT) return { organizationId: user.organizationId };
    return { AND: [{ status: { not: CaseStatus.DRAFT } }, this.staffScope(user)] };
  }

  private staffScope(user: AuthUser): Prisma.CaseWhereInput {
    switch (user.role) {
      case Role.PRODUCER:
        return { lines: { some: { producerId: user.id } } };
      case Role.AUDITOR:
        return { lines: { some: { auditorId: user.id } } };
      case Role.REVIEWER:
        return {
          OR: [{ assignedReviewerId: user.id }, { lines: { some: { reviewerId: user.id } } }],
        };
      case Role.ADMIN:
        return {};
      default:
        return { id: "__none__" };
    }
  }

  async list(user: AuthUser, query: ListCasesQuery) {
    const { page, pageSize, skip, take } = parsePagination(query);
    const { column, dir } = parseSort(query, CASE_SORT_COLUMNS, "createdAt");
    const statuses = parseMultiValue<CaseStatus>(query.status, CASE_STATUS_VALUES);
    const caseTypes = parseMultiValue<CaseType>(query.caseType, CASE_TYPE_VALUES);
    const filters: Prisma.CaseWhereInput = {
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
    // AND keeps the scope's own OR (reviewers) separate from the search OR.
    const where: Prisma.CaseWhereInput = { AND: [this.scopeFor(user), filters] };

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
          lines: {
            select: {
              id: true,
              service: true,
              status: true,
              currentVersion: true,
              estHoursLow: true,
              estHoursHigh: true,
              producer: { select: { id: true, name: true } },
              reviewer: { select: { id: true, name: true } },
              auditor: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.case.count({ where }),
    ]);

    return { data, total, page, pageSize };
  }

  private statsScope(user: AuthUser, organizationId?: string): Prisma.CaseWhereInput {
    return { AND: [this.scopeFor(user), organizationId ? { organizationId } : {}] };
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
      where: { AND: [{ id }, this.scopeFor(user)] },
      include: {
        owner: { select: { name: true, email: true } },
        organization: { select: { id: true, name: true } },
        assignedReviewer: { select: { id: true, name: true } },
        lines: {
          orderBy: { createdAt: "asc" },
          include: {
            producer: { select: { id: true, name: true } },
            reviewer: { select: { id: true, name: true } },
            auditor: { select: { id: true, name: true } },
            // Staff see whether a draft has been saved (the client never sees drafts).
            ...(user.role === Role.CLIENT
              ? {}
              : {
                  deliverables: {
                    orderBy: { version: "desc" as const },
                    take: 1,
                    select: { version: true, createdAt: true, updatedAt: true, releasedAt: true },
                  },
                }),
          },
        },
      },
    });
    if (!found) throw new NotFoundException("Case not found.");
    return {
      ...found,
      lines: found.lines.map(
        ({
          deliverables,
          ...l
        }: (typeof found.lines)[number] & {
          deliverables?: {
            version: number;
            createdAt: Date;
            updatedAt: Date;
            releasedAt: Date | null;
          }[];
        }) => {
          const d = deliverables?.[0];
          return {
            ...l,
            // An unreleased version saved at least once after it was created.
            // (Releasing also bumps updatedAt, so released versions don't count.)
            draftSavedAt:
              d && !d.releasedAt && d.updatedAt.getTime() - d.createdAt.getTime() > 1000
                ? d.updatedAt
                : null,
            /** Newest version is released (sent) or holds saved content. */
            hasContent:
              !!d && (!!d.releasedAt || d.updatedAt.getTime() - d.createdAt.getTime() > 1000),
          };
        },
      ),
    };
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
        where: { AND: [{ id }, this.scopeFor(user)] },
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
