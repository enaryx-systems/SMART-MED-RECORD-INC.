import { Global, Injectable, Logger, Module } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth-user";
import { requestContext } from "./request-context";

export interface AuditEntry {
  action: string;
  caseId?: string | null;
  target?: string | null;
  ip?: string | null;
}

// Security-relevant actions (Build Spec §14): who did what to which case.
// Never pass payloads — targets are ids or short labels, not record content.
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private prisma: PrismaService) {}

  async log(actor: AuthUser | null, entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: actor?.id ?? null,
          organizationId: actor?.organizationId ?? null,
          caseId: entry.caseId ?? null,
          action: entry.action,
          target: entry.target ?? null,
          ip: entry.ip ?? requestContext.getStore()?.ip ?? null,
        },
      });
    } catch (err) {
      // Auditing must never break the action it records.
      this.logger.warn(`audit write failed for ${entry.action}: ${(err as Error).message}`);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
