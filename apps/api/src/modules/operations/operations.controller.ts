import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { Certainty, LeadStatus, Role } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { CurrentUser } from "../../common/auth/current-user.decorator";
import { Roles } from "../../common/auth/roles.decorator";
import { Public } from "../../common/auth/public.decorator";
import type { AuthUser } from "../../common/auth/auth-user";
import type { PageQuery } from "../../common/pagination/pagination";
import { OperationsService, PORTAL_REGISTRATION } from "./operations.service";
import { REPORT_RANGES, type ReportRange } from "./reports";

class ReportsQuery {
  @IsOptional() @IsIn(REPORT_RANGES) range?: ReportRange;
}

class MissingRecordDto {
  @IsString() @MinLength(1) @MaxLength(100) period!: string;
  @IsOptional() @IsString() @MaxLength(300) provider?: string;
  @IsString() @MinLength(2) @MaxLength(2000) needed!: string;
  @IsEnum(Certainty) certainty!: Certainty;
  @IsOptional() @IsString() @MaxLength(2000) statement?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  @IsPositive({ each: true })
  pageRefs?: number[];
}

class MissingRecordPatchDto {
  @IsOptional() @IsString() @MaxLength(100) period?: string;
  @IsOptional() @IsString() @MaxLength(300) provider?: string;
  @IsOptional() @IsString() @MaxLength(2000) needed?: string;
  @IsOptional() @IsEnum(Certainty) certainty?: Certainty;
  @IsOptional() @IsString() @MaxLength(2000) statement?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  @IsPositive({ each: true })
  pageRefs?: number[];
  @IsOptional() @IsIn(["OPEN", "REQUESTED", "RECEIVED", "DISMISSED"]) status?: string;
}

const LEAD_SOURCES = ["Website", "Mail campaign", "Phone", "Referral", PORTAL_REGISTRATION];

class LeadDto {
  @IsString() @MinLength(2) @MaxLength(200) name!: string;
  @IsString() @MinLength(2) @MaxLength(200) firm!: string;
  @IsEmail() email!: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(80) practiceArea?: string;
  @IsOptional() @IsString() @MaxLength(40) caseVolume?: string;
  @IsOptional() @IsString() @MaxLength(4000) message?: string;
  /** Honeypot: real visitors leave it empty. */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsIn(LEAD_SOURCES) source?: string;
  /** Public form only: true when sent from the portal's "Request access" form. */
  @IsOptional() @IsBoolean() registration?: boolean;
}

class ApproveLeadDto {
  @IsString() @MinLength(2) @MaxLength(200) name!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(8) @MaxLength(100) password!: string;
  /** An existing client firm; omitted → a new firm named after the lead's. */
  @IsOptional() @IsString() organizationId?: string;
}

class LeadPatchDto {
  @IsOptional() @IsEnum(LeadStatus) status?: LeadStatus;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string;
  @IsOptional() @IsIn(LEAD_SOURCES) source?: string;
}

class RatesDto {
  @IsOptional() @IsNumber() @Min(1) @Max(500) focusPagesPerHour?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(500) nonFocusPagesPerHour?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(500) handwrittenUpliftPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(500) poorQualityUpliftPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) bandPct?: number;
}

class SettingsDto {
  @IsOptional() @ValidateNested() @Type(() => RatesDto) rates?: RatesDto;
  @IsOptional() @IsInt() @Min(0) hourlyRateCents?: number;
  @IsOptional() @IsInt() @Min(0) @Max(500) rushPct?: number;
  @IsOptional() @IsInt() @Min(1) @Max(90) slaBusinessDays?: number;
  @IsOptional() @IsInt() @Min(1) @Max(90) rushSlaBusinessDays?: number;
  @IsOptional() @IsInt() @Min(1) @Max(90) followUpDays?: number;
  @IsOptional() @IsInt() @Min(1) @Max(365) gapThresholdDays?: number;
  @IsOptional() @IsBoolean() lockDeliverablesUntilPaid?: boolean;
}

class TemplateDto {
  @IsString() @MinLength(3) @MaxLength(300) subject!: string;
  @IsString() @MinLength(3) @MaxLength(20000) body!: string;
}

const CASE_TEAM = [Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR];

@Controller()
export class OperationsController {
  constructor(private ops: OperationsService) {}

  // --- missing records

  @Roles(Role.CLIENT, ...CASE_TEAM)
  @Get("cases/:id/missing-records")
  listMissing(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.ops.listMissing(user, id);
  }

  @Roles(...CASE_TEAM)
  @Post("cases/:id/missing-records")
  addMissing(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: MissingRecordDto,
  ) {
    return this.ops.addMissing(user, id, dto);
  }

  @Roles(Role.CLIENT, ...CASE_TEAM)
  @Patch("missing-records/:id")
  updateMissing(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: MissingRecordPatchDto,
  ) {
    return this.ops.updateMissing(user, id, dto);
  }

  @Roles(...CASE_TEAM)
  @Delete("missing-records/:id")
  deleteMissing(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.ops.deleteMissing(user, id);
  }

  @Roles(Role.ADMIN)
  @Post("cases/:id/missing-records/request")
  requestMissing(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.ops.requestMissing(user, id);
  }

  @Roles(Role.CLIENT, Role.ADMIN)
  @Get("cases/:id/emails")
  caseEmails(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.ops.caseEmails(user, id);
  }

  // --- leads (SOP 1)

  @Public()
  @Post("leads")
  async createLead(@Body() dto: LeadDto) {
    // Bots fill every field; pretend success so they learn nothing.
    if (dto.website) return { ok: true };
    const { website: _honeypot, source: _source, registration, ...lead } = dto;
    void _honeypot;
    void _source;
    return this.ops.createLead(lead, registration ? PORTAL_REGISTRATION : "Website");
  }

  @Roles(Role.ADMIN)
  @Get("admin/leads")
  listLeads(@Query() query: PageQuery & { status?: string; search?: string }) {
    return this.ops.listLeads(query);
  }

  @Roles(Role.ADMIN)
  @Post("admin/leads")
  addLead(@CurrentUser() user: AuthUser, @Body() dto: LeadDto) {
    const { website: _honeypot, registration: _registration, ...lead } = dto;
    void _honeypot;
    void _registration;
    return this.ops.addLead(user, lead);
  }

  @Roles(Role.ADMIN)
  @Patch("admin/leads/:id")
  updateLead(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: LeadPatchDto) {
    return this.ops.updateLead(user, id, dto);
  }

  @Roles(Role.ADMIN)
  @Post("admin/leads/:id/approve")
  approveLead(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: ApproveLeadDto) {
    return this.ops.approveLead(user, id, dto);
  }

  @Roles(Role.ADMIN)
  @Post("admin/leads/:id/convert")
  convertLead(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.ops.convertLead(user, id);
  }

  // --- admin

  @Roles(Role.ADMIN)
  @Get("admin/settings")
  settings() {
    return this.ops.getSettings();
  }

  @Roles(Role.ADMIN)
  @Put("admin/settings")
  updateSettings(@CurrentUser() user: AuthUser, @Body() dto: SettingsDto) {
    return this.ops.updateSettings(user, dto as never);
  }

  @Roles(Role.ADMIN)
  @Get("admin/email-templates")
  templates() {
    return this.ops.listTemplates();
  }

  @Roles(Role.ADMIN)
  @Put("admin/email-templates/:key")
  updateTemplate(
    @CurrentUser() user: AuthUser,
    @Param("key") key: string,
    @Body() dto: TemplateDto,
  ) {
    return this.ops.updateTemplate(user, key, dto);
  }

  @Roles(Role.ADMIN)
  @Delete("admin/email-templates/:key")
  resetTemplate(@CurrentUser() user: AuthUser, @Param("key") key: string) {
    return this.ops.updateTemplate(user, key, null);
  }

  @Roles(Role.ADMIN)
  @Get("admin/audit-log")
  auditLog(@Query() query: PageQuery & { caseId?: string; action?: string }) {
    return this.ops.auditLog(query);
  }

  @Roles(Role.ADMIN)
  @Get("admin/email-log")
  emailLog(@Query() query: PageQuery & { caseId?: string }) {
    return this.ops.emailLog(query);
  }

  @Roles(Role.ADMIN)
  @Get("admin/reports")
  reports(@Query() query: ReportsQuery) {
    return this.ops.reports(query.range);
  }
}
