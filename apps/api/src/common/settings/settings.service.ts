import { Global, Injectable, Module } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { DEFAULT_RATES, type EstimateRates } from "../../modules/workflow/estimate";

// Admin-editable business settings (Build Spec §7.8 "Rates & SLA"), stored
// as one JSON document so new keys can be added without a migration.
export interface PortalSettings {
  rates: EstimateRates;
  hourlyRateCents: number;
  rushPct: number;
  /** Business days from approval to EDD. */
  slaBusinessDays: number;
  rushSlaBusinessDays: number;
  /** Days after delivery before the follow-up email (E). */
  followUpDays: number;
  /** Days after an invoice is due before reminders, case → payment pending. */
  paymentReminderDays: number[];
  /** Days without a visit that counts as a treatment gap (red flags). */
  gapThresholdDays: number;
  /** Clients download final deliverables only once the case invoice is paid. */
  lockDeliverablesUntilPaid: boolean;
}

export const DEFAULT_SETTINGS: PortalSettings = {
  rates: DEFAULT_RATES,
  hourlyRateCents: 7500,
  rushPct: 50,
  slaBusinessDays: 5,
  rushSlaBusinessDays: 2,
  followUpDays: 7,
  paymentReminderDays: [7, 14, 30],
  gapThresholdDays: 30,
  lockDeliverablesUntilPaid: true,
};

const KEY = "portal";

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get(): Promise<PortalSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: KEY } });
    const stored = (row?.value ?? {}) as Partial<PortalSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      rates: { ...DEFAULT_SETTINGS.rates, ...(stored.rates ?? {}) },
    };
  }

  async update(patch: Partial<PortalSettings>): Promise<PortalSettings> {
    const current = await this.get();
    const next: PortalSettings = {
      ...current,
      ...patch,
      rates: { ...current.rates, ...(patch.rates ?? {}) },
    };
    const value = next as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({
      where: { key: KEY },
      create: { key: KEY, value },
      update: { value },
    });
    return next;
  }
}

@Global()
@Module({ providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
