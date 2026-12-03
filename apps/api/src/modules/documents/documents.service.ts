import * as path from "path";
import { randomUUID } from "crypto";
import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Response } from "express";
import { DocumentKind, Role } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { StorageService } from "../../common/storage/storage.service";
import type { AuthUser } from "../../common/auth/auth-user";
import { CasesService } from "../cases/cases.service";
import { WorkflowService } from "../workflow/workflow.service";

// Records can still be added after delivery (additional records / revisions).
const TERMINAL_STATUSES = new Set(["CLOSED", "CANCELED"]);

@Injectable()
export class DocumentsService {
  constructor(
    private prisma: PrismaService,
    private casesService: CasesService,
    private storage: StorageService,
    private workflow: WorkflowService,
  ) {}

  // A case unlocks its deliverable once its invoice (if any) is paid — no
  // invoice yet counts as unpaid, so a deliverable is never freely
  // downloadable by a client ahead of billing.
  private async isCasePaid(caseId: string) {
    const lineItem = await this.prisma.invoiceLineItem.findUnique({
      where: { caseId },
      include: { invoice: { select: { status: true } } },
    });
    return lineItem?.invoice.status === "PAID";
  }

  /** Staff-uploaded deliverable files reach the client only via "Send to client". */
  private sentToClient(doc: { kind: DocumentKind; createdAt: Date }, sentAt: Date | null) {
    return doc.kind !== DocumentKind.DELIVERABLE || (!!sentAt && doc.createdAt <= sentAt);
  }

  async list(user: AuthUser, caseId: string) {
    const found = await this.casesService.findOne(user, caseId);
    const docs = await this.prisma.document.findMany({
      where: { caseId },
      orderBy: { createdAt: "desc" },
    });

    if (user.role !== Role.CLIENT) {
      return docs.map((d) => ({ ...d, locked: false }));
    }

    const paid = await this.isCasePaid(caseId);
    return docs
      .filter((d) => this.sentToClient(d, found.sentToClientAt))
      .map((d) => ({ ...d, locked: d.kind === DocumentKind.DELIVERABLE && !paid }));
  }

  async create(user: AuthUser, caseId: string, file: Express.Multer.File) {
    const found = await this.casesService.findOne(user, caseId);
    if (TERMINAL_STATUSES.has(found.status)) {
      throw new ForbiddenException("This case is closed and no longer accepts uploads.");
    }

    const kind: DocumentKind =
      user.role === Role.CLIENT ? DocumentKind.CLIENT_UPLOAD : DocumentKind.DELIVERABLE;

    const storageKey = `${caseId}/${randomUUID()}${path.extname(file.originalname)}`;
    await this.storage.upload(storageKey, file.buffer, file.mimetype);

    const [doc] = await this.prisma.$transaction([
      this.prisma.document.create({
        data: {
          caseId,
          fileName: file.originalname,
          storageKey,
          mimeType: file.mimetype,
          size: file.size,
          uploadedById: user.id,
          kind,
        },
      }),
      this.prisma.caseEvent.create({
        data: {
          caseId,
          authorId: user.id,
          type: "DOCUMENT_UPLOADED",
          body:
            kind === DocumentKind.DELIVERABLE
              ? `Deliverable uploaded: ${file.originalname}`
              : `Document uploaded: ${file.originalname}`,
        },
      }),
    ]);

    if (kind === DocumentKind.CLIENT_UPLOAD) await this.workflow.recordsUploaded(user, caseId);

    return doc;
  }

  async getForDownload(user: AuthUser, caseId: string, documentId: string) {
    const found = await this.casesService.findOne(user, caseId);
    const doc = await this.prisma.document.findFirst({ where: { id: documentId, caseId } });
    if (!doc || (user.role === Role.CLIENT && !this.sentToClient(doc, found.sentToClientAt)))
      throw new NotFoundException("Document not found.");

    if (user.role === Role.CLIENT && doc.kind === DocumentKind.DELIVERABLE) {
      const paid = await this.isCasePaid(caseId);
      if (!paid) {
        throw new ForbiddenException("This deliverable unlocks once the case's invoice is paid.");
      }
    }

    return doc;
  }

  sendFile(res: Response, doc: { storageKey: string; fileName: string }) {
    return this.storage.sendFile(res, doc.storageKey, doc.fileName);
  }
}
