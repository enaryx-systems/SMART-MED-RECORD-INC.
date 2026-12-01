import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { EmailService } from "./email.service";
import { renderTemplate, TEMPLATE_BY_KEY, type MergeValues } from "./email-templates";

export const portalUrl = (path = "/portal") =>
  `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}${path}`;

// Sends a templated email and logs it on the case. Admin overrides in the
// EmailTemplate table win over the defaults in email-templates.ts.
@Injectable()
export class MailerService {
  constructor(
    private prisma: PrismaService,
    private email: EmailService,
  ) {}

  async resolve(key: string) {
    const fallback = TEMPLATE_BY_KEY[key];
    if (!fallback) throw new Error(`Unknown email template ${key}`);
    const override = await this.prisma.emailTemplate.findUnique({ where: { key } });
    return {
      subject: override?.subject ?? fallback.subject,
      body: override?.body ?? fallback.body,
    };
  }

  async sendTemplate(opts: {
    key: string;
    to: string | null | undefined;
    caseId?: string | null;
    values: MergeValues;
  }): Promise<void> {
    if (!opts.to) return;
    const template = await this.resolve(opts.key);
    const subject = renderTemplate(template.subject, opts.values);
    const text = renderTemplate(template.body, opts.values);
    await this.email.send({ to: opts.to, subject, text });
    await this.prisma.emailLog.create({
      data: {
        caseId: opts.caseId ?? null,
        templateKey: opts.key,
        to: opts.to,
        subject,
        status: this.email.isConfigured() ? "SENT" : "LOGGED",
      },
    });
  }
}
