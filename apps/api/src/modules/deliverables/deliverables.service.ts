import { randomUUID } from "crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { CommentType, Prisma, Role, type Case, type OrderLine } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { StorageService } from "../../common/storage/storage.service";
import { AuditService } from "../../common/audit/audit.service";
import { SettingsService } from "../../common/settings/settings.service";
import type { AuthUser } from "../../common/auth/auth-user";
import { CASE_TYPE_LABEL, SERVICE_FORMATS, SERVICE_NAME } from "../cases/case-catalog";
import { canEditLine } from "../workflow/case-workflow";
import { formatUsDate, parseMoney } from "../workflow/formatting";
import type { EstimateInputs, EstimateRates } from "../workflow/estimate";
import {
  contentSchema,
  hasContent,
  mergeEditable,
  type DeliverableContent,
  type TableSection,
} from "./content";
import { buildTemplate, type TemplateContext } from "./templates";
import { runQa, type QaCheck } from "./qa";
import { renderHtml, runningHeaderTemplate } from "./exporters/html";
import { renderDocx } from "./exporters/docx";
import { renderXlsx } from "./exporters/xlsx";
import { buildExhibits, buildMmr, framePages, htmlToPdf, linkedPdf } from "./exporters/pdf";
import { FRAMED, fileBaseName, type CaseHeader } from "./exporters/render-model";
import { PREFILL_SERVICES, prefillFromIndex } from "./prefill";
import { ageOn, salutation } from "./narrative";

export interface MmrContents {
  generatedAt: string | null;
  pageCount: number;
  documents: { fileName: string; start: number; end: number }[];
  skipped: string[];
}

export type ExportFormat = "XLSX" | "DOCX" | "PDF" | "PDF_LINKED";

const STAFF_ROLES = new Set<Role>([Role.PRODUCER, Role.REVIEWER, Role.AUDITOR]);
const MIME: Record<ExportFormat, string> = {
  XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  PDF: "application/pdf",
  PDF_LINKED: "application/pdf",
};
const EXT: Record<ExportFormat, string> = {
  XLSX: "xlsx",
  DOCX: "docx",
  PDF: "pdf",
  PDF_LINKED: "pdf",
};

type LineWithCase = OrderLine & { case: Case };

@Injectable()
export class DeliverablesService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private audit: AuditService,
    private settings: SettingsService,
  ) {}

  // ---------------------------------------------------------------- access

  /** Loads a line the user may see, or 404s (never reveals other tenants). */
  async lineFor(user: AuthUser, lineId: string): Promise<LineWithCase> {
    const line = await this.prisma.orderLine.findUnique({
      where: { id: lineId },
      include: { case: true },
    });
    if (!line || !this.canSeeLine(user, line)) throw new NotFoundException("Service not found.");
    return line;
  }

  canSeeLine(user: AuthUser, line: LineWithCase): boolean {
    if (user.role === Role.ADMIN) return true;
    if (user.role === Role.CLIENT) return line.case.organizationId === user.organizationId;
    if (STAFF_ROLES.has(user.role)) {
      return [line.producerId, line.reviewerId, line.auditorId].includes(user.id);
    }
    return false;
  }

  /** May this user edit the line's content right now? */
  canEdit(user: AuthUser, line: OrderLine): boolean {
    if (!canEditLine(user.role, line.status)) return false;
    if (user.role === Role.ADMIN) return true;
    if (user.role === Role.PRODUCER) return line.producerId === user.id;
    if (user.role === Role.REVIEWER) return line.reviewerId === user.id;
    if (user.role === Role.AUDITOR) return line.auditorId === user.id;
    return false;
  }

  // ------------------------------------------------------------- templates

  templateContext(c: Case): TemplateContext {
    const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
    const options = (c.serviceOptions ?? {}) as TemplateContext["options"];
    return {
      patientName: c.patientName?.trim() || c.matterName,
      caseName: c.matterName,
      caseTypeLabel: CASE_TYPE_LABEL[c.caseType] ?? "Injury",
      dateOfInjury: iso(c.dateOfInjury),
      patientDob: iso(c.patientDob),
      patientSex: c.patientSex,
      incidentDescription: c.incidentDescription,
      insuredName: c.insuredName,
      claimNumber: c.claimNumber,
      attorneyName: c.attorneyName,
      options,
    };
  }

  async latest(lineId: string) {
    return this.prisma.deliverable.findFirst({
      where: { orderLineId: lineId },
      orderBy: { version: "desc" },
    });
  }

  /**
   * What the client may see: versions released up to the case's last "Send to
   * client". Nothing before the first send.
   */
  clientVisible(c: Pick<Case, "sentToClientAt">) {
    return { releasedAt: { lte: c.sentToClientAt ?? new Date(0) } };
  }

  /** The client's view of a line: its latest version sent to them. */
  async latestReleased(line: LineWithCase) {
    return this.prisma.deliverable.findFirst({
      where: { orderLineId: line.id, ...this.clientVisible(line.case) },
      orderBy: { version: "desc" },
    });
  }

  parse(content: unknown): DeliverableContent {
    const parsed = contentSchema.safeParse(content);
    if (!parsed.success) throw new BadRequestException("Stored deliverable content is invalid.");
    return parsed.data;
  }

  /**
   * The editable working version: the latest unreleased one, created from
   * the template (v1) or copied from the last release (revisions).
   */
  async ensureWorkingVersion(line: LineWithCase) {
    const latest = await this.latest(line.id);
    if (latest && !latest.releasedAt) return latest;
    const content = latest
      ? (latest.content as Prisma.InputJsonValue)
      : (buildTemplate(
          line.service,
          this.templateContext(line.case),
        ) as unknown as Prisma.InputJsonValue);
    const version = (latest?.version ?? 0) + 1;
    try {
      return await this.prisma.deliverable.create({
        data: { orderLineId: line.id, version, content },
      });
    } catch (err) {
      // Two editors opened at once — the other request created it.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return (await this.latest(line.id))!;
      }
      throw err;
    }
  }

  // ------------------------------------------------------------- workspace

  async workspace(user: AuthUser, lineId: string) {
    const line = await this.lineFor(user, lineId);
    const isClient = user.role === Role.CLIENT;
    const editable = !isClient && this.canEdit(user, line);
    const deliverable = isClient
      ? await this.latestReleased(line)
      : editable
        ? await this.ensureWorkingVersion(line)
        : await this.latest(line.id);

    const [full, versions, comments, reviews, revisions] = await Promise.all([
      this.prisma.orderLine.findUnique({
        where: { id: line.id },
        include: {
          producer: { select: { id: true, name: true } },
          reviewer: { select: { id: true, name: true } },
          auditor: { select: { id: true, name: true } },
          case: {
            select: {
              id: true,
              caseNumber: true,
              matterName: true,
              patientName: true,
              patientSex: true,
              patientDob: true,
              caseType: true,
              dateOfInjury: true,
              status: true,
              organizationId: true,
              mmrPageCount: true,
              mmrGeneratedAt: true,
              dueAt: true,
            },
          },
        },
      }),
      this.prisma.deliverable.findMany({
        where: { orderLineId: line.id, ...(isClient ? this.clientVisible(line.case) : {}) },
        orderBy: { version: "desc" },
        select: { id: true, version: true, releasedAt: true, updatedAt: true },
      }),
      deliverable
        ? this.prisma.deliverableComment.findMany({
            where: { deliverableId: deliverable.id, ...(isClient ? { internal: false } : {}) },
            orderBy: { createdAt: "asc" },
          })
        : [],
      isClient
        ? []
        : this.prisma.review.findMany({
            where: { orderLineId: line.id },
            orderBy: { createdAt: "desc" },
          }),
      this.prisma.revision.findMany({
        where: { orderLineId: line.id },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const authorIds = [
      ...new Set([
        ...comments.map((c) => c.authorId),
        ...revisions.map((r) => r.requestedById),
        ...reviews.map((r) => r.reviewerId),
      ]),
    ];
    const authors = authorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: authorIds } },
          select: { id: true, name: true, role: true },
        })
      : [];

    const content = deliverable ? this.parse(deliverable.content) : null;
    const qa = !isClient && content ? await this.qa(line, content) : null;

    void this.audit.log(user, {
      action: "deliverable.view",
      caseId: line.caseId,
      target: line.service,
    });

    return {
      line: full,
      serviceName: SERVICE_NAME[line.service],
      formats: SERVICE_FORMATS[line.service] ?? ["PDF"],
      deliverable: deliverable
        ? {
            id: deliverable.id,
            version: deliverable.version,
            releasedAt: deliverable.releasedAt,
            updatedAt: deliverable.updatedAt,
            content,
          }
        : null,
      canEdit: editable,
      versions,
      comments,
      reviews,
      revisions,
      authors,
      qa,
    };
  }

  // --------------------------------------------------------------- editing

  async save(user: AuthUser, lineId: string, body: { content: unknown; baseUpdatedAt: string }) {
    const line = await this.lineFor(user, lineId);
    if (!this.canEdit(user, line))
      throw new ForbiddenException("You can't edit this service at its current stage.");
    const parsed = contentSchema.safeParse(body.content);
    if (!parsed.success) {
      throw new BadRequestException(
        `Invalid content: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`,
      );
    }
    const working = await this.ensureWorkingVersion(line);
    const merged = mergeEditable(this.parse(working.content), parsed.data);
    // Optimistic concurrency: only save over the version the editor loaded.
    const res = await this.prisma.deliverable.updateMany({
      where: { id: working.id, releasedAt: null, updatedAt: new Date(body.baseUpdatedAt) },
      data: { content: merged as unknown as Prisma.InputJsonValue },
    });
    if (res.count !== 1)
      throw new ConflictException(
        "Someone else changed this service. Reload to see their changes.",
      );
    void this.audit.log(user, {
      action: "deliverable.edit",
      caseId: line.caseId,
      target: `${line.service} v${working.version}`,
    });
    const fresh = await this.prisma.deliverable.findUnique({ where: { id: working.id } });
    return { id: fresh!.id, version: fresh!.version, updatedAt: fresh!.updatedAt, content: merged };
  }

  /**
   * "Fill from index": adds the template rows built from the case's Indexing
   * table (date-sorted visits, PDF REFs, block labels). Only adds rows; never
   * overwrites what a producer already wrote.
   */
  async prefill(user: AuthUser, lineId: string, baseUpdatedAt?: string) {
    const line = await this.lineFor(user, lineId);
    if (!PREFILL_SERVICES.has(line.service))
      throw new BadRequestException("This service isn't filled from the index.");
    if (!this.canEdit(user, line))
      throw new ForbiddenException("You can't edit this service at its current stage.");
    const entries = await this.prisma.indexEntry.findMany({ where: { caseId: line.caseId } });
    if (entries.length === 0)
      throw new BadRequestException(
        "The case has no index rows yet — index the merged records first.",
      );
    const working = await this.ensureWorkingVersion(line);
    if (baseUpdatedAt && working.updatedAt.toISOString() !== new Date(baseUpdatedAt).toISOString())
      throw new ConflictException("Save or reload your changes before filling from the index.");

    const coderIds = [...new Set(entries.map((e) => e.codedById).filter(Boolean) as string[])];
    const coders = coderIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: coderIds } },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(coders.map((c) => [c.id, c.name]));
    const options = (line.case.serviceOptions ?? {}) as {
      chronologyFocus?: "POST_INJURY" | "PRIOR_AND_POST";
    };
    const result = prefillFromIndex(this.parse(working.content), entries, {
      dateOfInjury: line.case.dateOfInjury ? line.case.dateOfInjury.toISOString() : null,
      eventLabel: CASE_TYPE_LABEL[line.case.caseType] ?? "Injury",
      chronologyFocus: options.chronologyFocus,
      coderName: (id) => (id ? (names.get(id) ?? "") : ""),
      patient: {
        name: line.case.patientName?.trim() || line.case.matterName,
        sex: line.case.patientSex ?? null,
        dob: line.case.patientDob ? line.case.patientDob.toISOString() : null,
      },
    });
    const res = await this.prisma.deliverable.updateMany({
      where: { id: working.id, releasedAt: null, updatedAt: working.updatedAt },
      data: { content: result.content as unknown as Prisma.InputJsonValue },
    });
    if (res.count !== 1)
      throw new ConflictException("Someone else changed this service. Reload and try again.");
    void this.audit.log(user, {
      action: "deliverable.prefill",
      caseId: line.caseId,
      target: `${line.service} +${result.added}`,
    });
    return { added: result.added, skippedPrior: result.skippedPrior };
  }

  /**
   * Deliverable printed to PDF. With `mmrPages` it ends in the placeholder
   * pages the hyperlinked PDF fills. Narrative Summary repeats its name/DOB
   * header on every page and gets the reference's page frame.
   */
  private async deliverablePdf(content: DeliverableContent, c: Case, mmrPages?: number) {
    const header = this.caseHeader(c);
    const headerTemplate = runningHeaderTemplate(content, header);
    const html = renderHtml(content, {
      header,
      linked: mmrPages !== undefined,
      mmrPages,
      runningHeader: !!headerTemplate,
    });
    const pdf = await htmlToPdf(html, { headerTemplate });
    return FRAMED.has(content.service) ? framePages(pdf) : pdf;
  }

  /** Patient name, DOB, DOI and case type for page headers and the demand letter. */
  caseHeader(c: Case): CaseHeader {
    const patient = c.patientName?.trim() || c.matterName;
    return {
      patient,
      dob: c.patientDob ? formatUsDate(c.patientDob) : null,
      doi: c.dateOfInjury ? formatUsDate(c.dateOfInjury) : null,
      event: CASE_TYPE_LABEL[c.caseType] ?? "Injury",
      sex: c.patientSex ?? null,
      salutation: salutation({
        patientName: patient,
        patientSex: c.patientSex ?? null,
        patientDob: null,
        dateOfInjury: null,
        eventLabel: "",
      }),
      ageAtInjury:
        c.patientDob && c.dateOfInjury
          ? ageOn(c.patientDob.toISOString(), c.dateOfInjury.toISOString())
          : null,
    };
  }

  /** Read-only page preview (the same layout the Word/PDF download uses). */
  async preview(user: AuthUser, lineId: string) {
    const line = await this.lineFor(user, lineId);
    const deliverable =
      user.role === Role.CLIENT ? await this.latestReleased(line) : await this.latest(line.id);
    if (!deliverable) throw new NotFoundException("There is nothing to preview yet.");
    return renderHtml(this.parse(deliverable.content), { header: this.caseHeader(line.case) });
  }

  async hasLineContent(line: LineWithCase) {
    if (line.service === "MMR") return !!line.case.mmrStorageKey;
    const latest = await this.latest(line.id);
    return !!latest && !latest.releasedAt && hasContent(this.parse(latest.content));
  }

  // ------------------------------------------------------------- comments

  async addComment(
    user: AuthUser,
    lineId: string,
    dto: { text: string; anchor?: string; type?: CommentType; internal?: boolean },
  ) {
    const line = await this.lineFor(user, lineId);
    if (user.role === Role.BILLING) throw new ForbiddenException();
    const deliverable =
      user.role === Role.CLIENT ? await this.latestReleased(line) : await this.latest(line.id);
    if (!deliverable) throw new BadRequestException("There is nothing to comment on yet.");
    const comment = await this.prisma.deliverableComment.create({
      data: {
        deliverableId: deliverable.id,
        anchor: dto.anchor ?? null,
        type: dto.type ?? "COMMENT",
        text: dto.text,
        authorId: user.id,
        internal: user.role !== Role.CLIENT && !!dto.internal,
      },
    });
    void this.audit.log(user, {
      action: "deliverable.comment",
      caseId: line.caseId,
      target: line.service,
    });
    return comment;
  }

  async resolveComment(user: AuthUser, lineId: string, commentId: string) {
    const line = await this.lineFor(user, lineId);
    if (user.role === Role.CLIENT) throw new ForbiddenException();
    const comment = await this.prisma.deliverableComment.findFirst({
      where: { id: commentId, deliverable: { orderLineId: line.id } },
    });
    if (!comment) throw new NotFoundException("Comment not found.");
    return this.prisma.deliverableComment.update({
      where: { id: comment.id },
      data: { resolved: !comment.resolved },
    });
  }

  // -------------------------------------------------------------------- QA

  async billingTotal(caseId: string): Promise<number | null> {
    const bs = await this.prisma.orderLine.findUnique({
      where: { caseId_service: { caseId, service: "BS" } },
    });
    if (!bs) return null;
    const d = await this.latest(bs.id);
    if (!d) return null;
    const s = this.parse(d.content).sections.find((x) => x.id === "charges") as
      TableSection | undefined;
    return (s?.rows ?? [])
      .filter((r) => !r.banner)
      .reduce((sum, r) => sum + (parseMoney(r.cells.amount ?? "") ?? 0), 0);
  }

  async qa(line: LineWithCase, content: DeliverableContent): Promise<QaCheck[]> {
    const lastReview = await this.prisma.review.findFirst({
      where: { orderLineId: line.id },
      orderBy: { createdAt: "desc" },
    });
    const c = line.case;
    return runQa(content, {
      patientName: c.patientName?.trim() || c.matterName,
      patientSex: c.patientSex,
      dateOfInjury: c.dateOfInjury ? c.dateOfInjury.toISOString() : null,
      mmrPageCount: c.mmrPageCount,
      reviewerPassed: lastReview?.decision === "PASS",
      billingTotalCents: line.service === "DL" ? await this.billingTotal(c.id) : null,
      requiresPdfRefs: line.service !== "MMR" && line.service !== "DS",
    });
  }

  // ---------------------------------------------------------------- exports

  private async clientMayDownload(line: LineWithCase) {
    const s = await this.settings.get();
    if (!s.lockDeliverablesUntilPaid) return true;
    const item = await this.prisma.invoiceLineItem.findUnique({
      where: { caseId: line.caseId },
      include: { invoice: { select: { status: true } } },
    });
    return item?.invoice.status === "PAID";
  }

  async export(user: AuthUser, lineId: string, format: ExportFormat, version?: number) {
    const line = await this.lineFor(user, lineId);
    if (user.role === Role.BILLING) throw new ForbiddenException();
    const allowed = SERVICE_FORMATS[line.service] ?? [];
    if (!allowed.includes(format))
      throw new BadRequestException(`${format} isn't available for this service.`);

    const isClient = user.role === Role.CLIENT;
    if (isClient && !(await this.clientMayDownload(line))) {
      throw new ForbiddenException("Final deliverables unlock once the case's invoice is paid.");
    }

    if (line.service === "MMR") {
      if (!line.case.mmrStorageKey)
        throw new BadRequestException("The merged records haven't been generated yet.");
      if (isClient && (line.status !== "RELEASED" || !line.case.sentToClientAt))
        throw new NotFoundException("Not released yet.");
      const bytes = await this.storage.download(line.case.mmrStorageKey);
      void this.audit.log(user, {
        action: "deliverable.download",
        caseId: line.caseId,
        target: "MMR PDF",
      });
      return {
        bytes,
        fileName: `${fileBaseName(line.case.caseNumber, "Merged Medical Records")}.pdf`,
        mime: MIME.PDF,
      };
    }

    const deliverable = await this.prisma.deliverable.findFirst({
      where: {
        orderLineId: line.id,
        ...(version ? { version } : {}),
        ...(isClient ? this.clientVisible(line.case) : {}),
      },
      orderBy: { version: "desc" },
    });
    if (!deliverable) throw new NotFoundException("There is no version to download yet.");
    const content = this.parse(deliverable.content);
    const draft = !deliverable.releasedAt;
    const base =
      fileBaseName(line.case.caseNumber, SERVICE_NAME[line.service]) +
      (draft ? ` (draft v${deliverable.version})` : "");

    let bytes: Buffer;
    if (line.service === "EXH") {
      bytes = await this.exhibitsPdf(line, content);
    } else if (format === "XLSX") {
      bytes = await renderXlsx(content, {
        estimate: line.service === "IDX" ? this.estimateFor(line.case) : null,
      });
    } else if (format === "DOCX") {
      bytes = await renderDocx(content, { header: this.caseHeader(line.case) });
    } else if (format === "PDF_LINKED") {
      if (!line.case.mmrStorageKey)
        throw new BadRequestException("Generate the merged records to create a linked PDF.");
      const mmr = await this.storage.download(line.case.mmrStorageKey);
      bytes = await linkedPdf(
        await this.deliverablePdf(content, line.case, line.case.mmrPageCount),
        mmr,
        line.case.mmrPageCount,
      );
    } else {
      bytes = await this.deliverablePdf(content, line.case);
    }
    void this.audit.log(user, {
      action: "deliverable.download",
      caseId: line.caseId,
      target: `${line.service} v${deliverable.version} ${format}`,
    });
    return {
      bytes,
      fileName: `${base}${format === "PDF_LINKED" ? " (hyperlinked)" : ""}.${EXT[format]}`,
      mime: MIME[format],
    };
  }

  private estimateFor(
    c: Case,
  ): { inputs: EstimateInputs; rates: EstimateRates; caseType: string } | null {
    const e = c.estimate as { inputs?: EstimateInputs; rates?: EstimateRates } | null;
    if (!e?.inputs || !e.rates) return null;
    return {
      inputs: e.inputs,
      rates: e.rates,
      caseType: CASE_TYPE_LABEL[c.caseType] ?? c.caseType,
    };
  }

  private async exhibitsPdf(line: LineWithCase, content: DeliverableContent) {
    if (!line.case.mmrStorageKey)
      throw new BadRequestException("Generate the merged records before building exhibits.");
    const table = content.sections.find((s) => s.id === "exhibits") as TableSection | undefined;
    const exhibits = (table?.rows ?? [])
      .filter((r) => !r.banner)
      .map((r) => ({ label: r.cells.label ?? "", pages: r.pageRefs }));
    if (exhibits.length === 0) throw new BadRequestException("Add at least one exhibit.");
    return buildExhibits(await this.storage.download(line.case.mmrStorageKey), exhibits);
  }

  // ------------------------------------------------------------------- MMR

  /** May this user see the case's merged records? (firm, assigned staff, admin) */
  private async caseForRecords(user: AuthUser, caseId: string) {
    const c = await this.prisma.case.findUnique({
      where: { id: caseId },
      include: { lines: true },
    });
    if (!c) throw new NotFoundException("Case not found.");
    const ok =
      user.role === Role.ADMIN ||
      (user.role === Role.CLIENT && c.organizationId === user.organizationId) ||
      (STAFF_ROLES.has(user.role) &&
        (c.assignedReviewerId === user.id ||
          c.lines.some((l) => [l.producerId, l.reviewerId, l.auditorId].includes(user.id))));
    if (!ok) throw new NotFoundException("Case not found.");
    // The merged records are a deliverable: the client sees them once sent.
    if (user.role === Role.CLIENT && !c.sentToClientAt)
      throw new NotFoundException("The merged records haven't been sent yet.");
    return c;
  }

  async generateMmr(user: AuthUser, caseId: string) {
    const c = await this.caseForRecords(user, caseId);
    if (user.role === Role.CLIENT) throw new ForbiddenException();
    const docs = await this.prisma.document.findMany({
      where: { caseId, kind: "CLIENT_UPLOAD" },
      orderBy: { createdAt: "asc" },
    });
    if (docs.length === 0) throw new BadRequestException("This case has no uploaded records.");
    const sources = [];
    for (const d of docs) {
      sources.push({
        fileName: d.fileName,
        mimeType: d.mimeType,
        bytes: await this.storage.download(d.storageKey),
      });
    }
    const mmr = await buildMmr(sources);
    if (mmr.pageCount === 0)
      throw new BadRequestException(
        "None of the uploaded files could be merged (PDF, PNG or JPG only).",
      );
    const key = `${caseId}/mmr-${randomUUID()}.pdf`;
    const generatedAt = new Date();
    await this.storage.upload(key, mmr.bytes, "application/pdf");
    // Contents beside the PDF (which document is on which pages), so the
    // case page can list them without re-reading every upload.
    const contents: MmrContents = {
      generatedAt: generatedAt.toISOString(),
      pageCount: mmr.pageCount,
      documents: mmr.bookmarks,
      skipped: mmr.skipped,
    };
    await this.storage.upload(
      `${key}.contents.json`,
      Buffer.from(JSON.stringify(contents)),
      "application/json",
    );
    await this.prisma.$transaction([
      this.prisma.case.update({
        where: { id: c.id },
        data: { mmrStorageKey: key, mmrPageCount: mmr.pageCount, mmrGeneratedAt: generatedAt },
      }),
      this.prisma.caseEvent.create({
        data: {
          caseId: c.id,
          authorId: user.id,
          type: "NOTE",
          body: `Merged Medical Records generated: ${mmr.pageCount} pages${mmr.skipped.length ? `; ${mmr.skipped.length} file(s) could not be merged` : ""}.`,
        },
      }),
    ]);
    void this.audit.log(user, {
      action: "mmr.generate",
      caseId: c.id,
      target: `${mmr.pageCount} pages`,
    });
    return { pageCount: mmr.pageCount, skipped: mmr.skipped, bookmarks: mmr.bookmarks };
  }

  /** Which uploaded document sits on which MMR pages (empty for MMRs built before contents were kept). */
  async mmrContents(user: AuthUser, caseId: string): Promise<MmrContents> {
    const c = await this.caseForRecords(user, caseId);
    if (!c.mmrStorageKey)
      throw new NotFoundException("The merged records haven't been generated yet.");
    const fallback: MmrContents = {
      generatedAt: c.mmrGeneratedAt?.toISOString() ?? null,
      pageCount: c.mmrPageCount,
      documents: [],
      skipped: [],
    };
    try {
      const raw = await this.storage.download(`${c.mmrStorageKey}.contents.json`);
      return { ...fallback, ...(JSON.parse(raw.toString("utf8")) as Partial<MmrContents>) };
    } catch {
      return fallback;
    }
  }

  async mmrFile(user: AuthUser, caseId: string) {
    const c = await this.caseForRecords(user, caseId);
    if (!c.mmrStorageKey)
      throw new NotFoundException("The merged records haven't been generated yet.");
    void this.audit.log(user, { action: "mmr.view", caseId: c.id });
    return {
      bytes: await this.storage.download(c.mmrStorageKey),
      fileName: `${fileBaseName(c.caseNumber, "Merged Medical Records")}.pdf`,
    };
  }
}
