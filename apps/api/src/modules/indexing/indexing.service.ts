import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Role, type IndexEntry } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { AuditService } from "../../common/audit/audit.service";
import { SettingsService } from "../../common/settings/settings.service";
import type { AuthUser } from "../../common/auth/auth-user";
import { CasesService } from "../cases/cases.service";
import { CASE_TYPE_LABEL } from "../cases/case-catalog";
import { buildTemplate } from "../deliverables/templates";
import { renderXlsx } from "../deliverables/exporters/xlsx";
import type { DeliverableContent, TableSection } from "../deliverables/content";
import { formatPdfRef, formatUsDate } from "../workflow/formatting";
import { DOCUMENT_TYPES, HANDWRITING_OPTIONS } from "./document-types";

export interface IndexEntryInput {
  date?: string | null; // YYYY-MM-DD
  dateUnknown?: boolean;
  provider: string;
  occurrence: string;
  occurrenceDetail?: string | null;
  pageRefs: number[];
  focus: boolean;
  handwritten?: string | null;
  duplicateOf?: string | null;
  generalComment?: string | null;
  codedById?: string | null;
}

const WRITERS = new Set<Role>([Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR]);
const TYPES = new Set<string>(DOCUMENT_TYPES);
const HW = new Set<string>(HANDWRITING_OPTIONS);

/** "1, 2, 3, 7" → "1-3, 7" for error messages. */
const pages = (list: number[]) => formatPdfRef(list);

/**
 * The case's Indexing sheet (Build Spec §8.3): one row per document in the
 * merged records. Rows are validated against the MMR (real pages, no page in
 * two rows) and roll up into the Estimate Calculator's Phase I/III/IV.
 */
@Injectable()
export class IndexingService {
  constructor(
    private prisma: PrismaService,
    private cases: CasesService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  private async caseFor(user: AuthUser, caseId: string, write = false) {
    const c = await this.cases.findOne(user, caseId);
    if (write && !WRITERS.has(user.role))
      throw new ForbiddenException("Only staff can edit the index.");
    if (write && ["DRAFT", "CANCELED", "CLOSED"].includes(c.status))
      throw new BadRequestException("The index can't be edited at this stage.");
    return c;
  }

  // ------------------------------------------------------------------ read

  async get(user: AuthUser, caseId: string) {
    const c = await this.caseFor(user, caseId);
    const entries = await this.prisma.indexEntry.findMany({
      where: { caseId },
      orderBy: { createdAt: "asc" },
    });
    entries.sort((a, b) => (a.pageRefs[0] ?? 1e9) - (b.pageRefs[0] ?? 1e9));
    const settings = await this.settings.get();
    const isStaff = user.role !== Role.CLIENT;

    // Provider picker: this case's providers first, then ones used on other
    // cases (staff only — firms see their own case's list).
    const caseProviders = [...new Set(entries.map((e) => e.provider))].sort();
    const others = isStaff
      ? await this.prisma.indexEntry.groupBy({
          by: ["provider"],
          where: { caseId: { not: caseId } },
          _count: { _all: true },
          orderBy: { _count: { provider: "desc" } },
          take: 300,
        })
      : [];
    const otherProviders = others.map((o) => o.provider).filter((p) => !caseProviders.includes(p));

    const coders = isStaff
      ? await this.prisma.user.findMany({
          where: {
            isActive: true,
            role: { in: [Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR] },
          },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [];

    return {
      entries,
      summary: this.summarize(entries, c.mmrPageCount, settings.rates),
      caseType: CASE_TYPE_LABEL[c.caseType] ?? c.caseType,
      mmrPageCount: c.mmrPageCount,
      documentTypes: DOCUMENT_TYPES,
      handwritingOptions: HANDWRITING_OPTIONS,
      providers: { case: caseProviders, other: otherProviders },
      coders,
      rates: {
        focus: settings.rates.focusPagesPerHour,
        nonFocus: settings.rates.nonFocusPagesPerHour,
      },
    };
  }

  /** Phase I/III/IV of the Estimate Calculator, computed from the index. */
  summarize(
    entries: IndexEntry[],
    mmrPageCount: number,
    rates: { focusPagesPerHour: number; nonFocusPagesPerHour: number },
  ) {
    const live = entries.filter((e) => !e.duplicateOf);
    const indexed = new Set(entries.flatMap((e) => e.pageRefs));
    const missing: number[] = [];
    for (let p = 1; p <= mmrPageCount; p++) if (!indexed.has(p)) missing.push(p);

    const byType = new Map<string, { type: string; focusPages: number; nonFocusPages: number }>();
    for (const e of live) {
      const row = byType.get(e.occurrence) ?? {
        type: e.occurrence,
        focusPages: 0,
        nonFocusPages: 0,
      };
      if (e.focus) row.focusPages += e.pageCount;
      else row.nonFocusPages += e.pageCount;
      byType.set(e.occurrence, row);
    }
    const phaseIV = [...byType.values()]
      .sort(
        (a, b) => DOCUMENT_TYPES.indexOf(a.type as never) - DOCUMENT_TYPES.indexOf(b.type as never),
      )
      .map((r) => {
        const focusHours = rates.focusPagesPerHour ? r.focusPages / rates.focusPagesPerHour : 0;
        const nonFocusHours = rates.nonFocusPagesPerHour
          ? r.nonFocusPages / rates.nonFocusPagesPerHour
          : 0;
        return {
          ...r,
          pages: r.focusPages + r.nonFocusPages,
          focusHours,
          nonFocusHours,
          totalHours: focusHours + nonFocusHours,
        };
      });

    const focusPages = live.filter((e) => e.focus).reduce((s, e) => s + e.pageCount, 0);
    const nonFocusPages = live.filter((e) => !e.focus).reduce((s, e) => s + e.pageCount, 0);
    const handwrittenPages = live.filter((e) => e.handwritten).reduce((s, e) => s + e.pageCount, 0);
    const poorQualityPages = live
      .filter((e) => e.handwritten === "Illegible")
      .reduce((s, e) => s + e.pageCount, 0);
    const duplicatePages = entries
      .filter((e) => e.duplicateOf)
      .reduce((s, e) => s + e.pageCount, 0);
    const total = focusPages + nonFocusPages;
    return {
      totalPages: total,
      focusPages,
      nonFocusPages,
      handwrittenPages,
      handwrittenPct: total ? Math.round((handwrittenPages / total) * 1000) / 10 : 0,
      poorQualityPages,
      poorQualityPct: total ? Math.round((poorQualityPages / total) * 1000) / 10 : 0,
      duplicatePages,
      indexedPages: indexed.size,
      unindexed: formatPdfRef(missing),
      unindexedCount: missing.length,
      phaseIV,
    };
  }

  // ----------------------------------------------------------------- write

  private validate(dto: IndexEntryInput, mmrPageCount: number, others: IndexEntry[]) {
    const errors: string[] = [];
    if (!dto.provider?.trim()) errors.push("Provider is required.");
    if (!TYPES.has(dto.occurrence)) errors.push("Choose a document type from the list.");
    if (!dto.dateUnknown && !dto.date)
      errors.push("Enter the date, or tick “Unknown” (exported as 00/00/0000).");
    if (dto.date) {
      // One day of leeway: a coder east of UTC can be on "tomorrow" already.
      const d = new Date(`${dto.date}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) errors.push("Date is invalid.");
      else if (d.getTime() > Date.now() + 86_400_000) errors.push("Date is in the future.");
    }
    const refs = [...new Set(dto.pageRefs)].sort((a, b) => a - b);
    if (refs.length === 0) errors.push("PDF REF (page numbers) is required, e.g. 4-6.");
    if (mmrPageCount > 0) {
      const outside = refs.filter((p) => p > mmrPageCount);
      if (outside.length)
        errors.push(
          `Pages ${pages(outside)} are beyond the merged records (${mmrPageCount} pages).`,
        );
    }
    const taken = new Set(others.flatMap((e) => e.pageRefs));
    const clash = refs.filter((p) => taken.has(p));
    if (clash.length) errors.push(`Pages ${pages(clash)} are already indexed in another row.`);
    if (dto.handwritten && !HW.has(dto.handwritten)) errors.push("Unknown handwriting option.");
    if (errors.length) throw new BadRequestException(errors.join(" "));
    return refs;
  }

  private data(dto: IndexEntryInput, refs: number[], user: AuthUser) {
    return {
      date: dto.dateUnknown || !dto.date ? null : new Date(`${dto.date}T00:00:00Z`),
      dateUnknown: !!dto.dateUnknown || !dto.date,
      provider: dto.provider.trim(),
      occurrence: dto.occurrence,
      occurrenceDetail: dto.occurrenceDetail?.trim() || null,
      pageRefs: refs,
      pageCount: refs.length,
      focus: dto.focus,
      handwritten: dto.handwritten || null,
      duplicateOf: dto.duplicateOf?.trim() || null,
      generalComment: dto.generalComment?.trim() || null,
      codedById: dto.codedById || user.id,
    };
  }

  async create(user: AuthUser, caseId: string, dto: IndexEntryInput) {
    const c = await this.caseFor(user, caseId, true);
    const others = await this.prisma.indexEntry.findMany({ where: { caseId } });
    const refs = this.validate(dto, c.mmrPageCount, others);
    const row = await this.prisma.indexEntry.create({
      data: { caseId, ...this.data(dto, refs, user) },
    });
    void this.audit.log(user, { action: "index.add", caseId, target: dto.occurrence });
    return row;
  }

  private async entryFor(user: AuthUser, id: string) {
    const entry = await this.prisma.indexEntry.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException("Index row not found.");
    const c = await this.caseFor(user, entry.caseId, true);
    return { entry, c };
  }

  async update(user: AuthUser, id: string, dto: IndexEntryInput) {
    const { entry, c } = await this.entryFor(user, id);
    const others = await this.prisma.indexEntry.findMany({
      where: { caseId: entry.caseId, id: { not: id } },
    });
    const refs = this.validate(dto, c.mmrPageCount, others);
    const row = await this.prisma.indexEntry.update({
      where: { id },
      data: this.data(dto, refs, user),
    });
    void this.audit.log(user, {
      action: "index.edit",
      caseId: entry.caseId,
      target: dto.occurrence,
    });
    return row;
  }

  async remove(user: AuthUser, id: string) {
    const { entry } = await this.entryFor(user, id);
    await this.prisma.indexEntry.delete({ where: { id } });
    void this.audit.log(user, { action: "index.delete", caseId: entry.caseId });
    return { ok: true };
  }

  // ---------------------------------------------------------------- export

  /** The 4-sheet Indexing workbook (Estimate Calculator, Pivot, Indexing, Sorted). */
  async exportXlsx(user: AuthUser, caseId: string) {
    const c = await this.caseFor(user, caseId);
    if (user.role === Role.BILLING) throw new ForbiddenException();
    const entries = await this.prisma.indexEntry.findMany({ where: { caseId } });
    entries.sort((a, b) => (a.pageRefs[0] ?? 1e9) - (b.pageRefs[0] ?? 1e9));
    const settings = await this.settings.get();
    const coderIds = [...new Set(entries.map((e) => e.codedById).filter(Boolean) as string[])];
    const coders = coderIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: coderIds } },
          select: { id: true, name: true },
        })
      : [];
    const coderName = new Map(coders.map((u) => [u.id, u.name]));

    const content = buildTemplate("IDX", {
      patientName: c.patientName?.trim() || c.matterName,
      caseName: c.matterName,
      caseTypeLabel: CASE_TYPE_LABEL[c.caseType] ?? "Injury",
      dateOfInjury: null,
      patientDob: null,
      patientSex: null,
      incidentDescription: null,
      insuredName: null,
      claimNumber: null,
      attorneyName: null,
      options: {},
    }) as DeliverableContent;
    const table = content.sections[0] as TableSection;
    table.rows = entries.map((e) => ({
      id: e.id,
      pageRefs: e.pageRefs,
      cells: {
        date: e.dateUnknown || !e.date ? "00/00/0000" : formatUsDate(e.date),
        provider: e.provider,
        occurrence: e.occurrenceDetail ? `${e.occurrence} — ${e.occurrenceDetail}` : e.occurrence,
        pageCount: String(e.pageCount),
        focus: e.focus ? "F" : "NF",
        commentsHW: e.handwritten ?? "",
        commentsDuplicate: e.duplicateOf ? `Duplicate of ${e.duplicateOf}` : "",
        generalComments: e.generalComment ?? "",
        codedBy: (e.codedById && coderName.get(e.codedById)) || "",
      },
    }));

    const s = this.summarize(entries, c.mmrPageCount, settings.rates);
    const saved = (c.estimate ?? null) as {
      inputs?: { issuesToReview?: number; analysisMinutes?: number; comments?: string };
    } | null;
    const bytes = await renderXlsx(content, {
      estimate: {
        caseType: CASE_TYPE_LABEL[c.caseType] ?? c.caseType,
        rates: settings.rates,
        inputs: {
          focusPages: s.focusPages,
          nonFocusPages: s.nonFocusPages,
          handwrittenPages: s.handwrittenPages,
          poorQualityPages: s.poorQualityPages,
          issuesToReview: saved?.inputs?.issuesToReview ?? 1,
          analysisMinutes: saved?.inputs?.analysisMinutes ?? 60,
          hourlyRateCents: settings.hourlyRateCents,
          rushPct: 0,
          comments: saved?.inputs?.comments,
        },
      },
    });
    void this.audit.log(user, { action: "index.export", caseId });
    return { bytes, fileName: `Indexing - ${c.patientName?.trim() || c.caseNumber}.xlsx` };
  }
}
