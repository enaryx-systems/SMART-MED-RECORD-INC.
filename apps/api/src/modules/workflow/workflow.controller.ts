import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req } from "@nestjs/common";
import { Role } from "@prisma/client";
import type { Request } from "express";
import { CurrentUser } from "../../common/auth/current-user.decorator";
import { Roles } from "../../common/auth/roles.decorator";
import type { AuthUser } from "../../common/auth/auth-user";
import { WorkflowService } from "./workflow.service";
import {
  AddServiceDto,
  AssignLineDto,
  AuditDecisionDto,
  EstimateDto,
  ReasonDto,
  ReviewDecisionDto,
  RevisionDto,
} from "./dto/workflow.dto";

const STAFF = [Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR];

@Controller()
export class WorkflowController {
  constructor(private workflow: WorkflowService) {}

  // --- client intake & approval (SOP 4–6)

  @Roles(Role.CLIENT)
  @Post("cases/:id/submit")
  submit(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.workflow.submit(user, id);
  }

  @Roles(Role.ADMIN)
  @Put("cases/:id/estimate")
  saveEstimate(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: EstimateDto) {
    return this.workflow.saveEstimate(user, id, dto);
  }

  @Roles(Role.ADMIN)
  @Post("cases/:id/estimate/send")
  sendEstimate(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.workflow.sendEstimate(user, id);
  }

  @Roles(Role.CLIENT, Role.ADMIN)
  @Post("cases/:id/approve")
  approve(@CurrentUser() user: AuthUser, @Param("id") id: string, @Req() req: Request) {
    return this.workflow.approve(user, id, req.ip);
  }

  @Roles(Role.CLIENT)
  @Post("cases/:id/decline")
  decline(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: ReasonDto) {
    return this.workflow.decline(user, id, dto.reason);
  }

  // --- operations

  @Roles(Role.ADMIN)
  @Post("cases/:id/hold")
  hold(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: ReasonDto) {
    return this.workflow.hold(user, id, dto.reason);
  }

  @Roles(Role.ADMIN)
  @Post("cases/:id/resume")
  resume(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.workflow.resume(user, id);
  }

  @Roles(Role.ADMIN)
  @Post("cases/:id/cancel")
  cancel(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: ReasonDto) {
    return this.workflow.cancel(user, id, dto.reason);
  }

  @Roles(Role.ADMIN)
  @Post("cases/:id/services")
  addService(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: AddServiceDto) {
    return this.workflow.addService(user, id, dto.service);
  }

  @Roles(Role.ADMIN)
  @Post("cases/:id/start")
  start(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.workflow.startProcessing(user, id);
  }

  @Roles(Role.ADMIN)
  @Get("staff/options")
  staffOptions() {
    return this.workflow.staffOptions();
  }

  @Roles(Role.ADMIN)
  @Post("admin/sweep")
  sweep() {
    return this.workflow.sweep();
  }

  // --- order lines (SOP 7–11)

  @Roles(Role.ADMIN)
  @Patch("lines/:id/assign")
  assign(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: AssignLineDto) {
    return this.workflow.assignLine(user, id, dto);
  }

  @Roles(Role.PRODUCER, Role.ADMIN)
  @Post("lines/:id/ack")
  ack(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.workflow.acknowledge(user, id);
  }

  @Roles(Role.PRODUCER, Role.ADMIN)
  @Post("lines/:id/submit")
  submitLine(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.workflow.submitLine(user, id);
  }

  @Roles(Role.REVIEWER, Role.ADMIN)
  @Post("lines/:id/review")
  review(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: ReviewDecisionDto) {
    return this.workflow.review(user, id, dto);
  }

  @Roles(Role.AUDITOR, Role.ADMIN)
  @Post("lines/:id/audit")
  audit(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: AuditDecisionDto) {
    return this.workflow.audit_(user, id, dto);
  }

  @Roles(Role.CLIENT, Role.ADMIN)
  @Post("lines/:id/revision")
  revision(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: RevisionDto) {
    return this.workflow.requestRevision(user, id, dto.text);
  }

  @Roles(...STAFF)
  @Get("work/queue")
  queue(@CurrentUser() user: AuthUser, @Query("as") as?: string) {
    const role =
      as === "reviewer" || as === "auditor" || as === "producer"
        ? as
        : user.role === Role.REVIEWER
          ? "reviewer"
          : user.role === Role.AUDITOR
            ? "auditor"
            : "producer";
    return this.workflow.myQueue(user, role);
  }
}
