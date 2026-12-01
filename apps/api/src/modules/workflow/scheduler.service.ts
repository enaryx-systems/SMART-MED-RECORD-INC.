import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { WorkflowService } from "./workflow.service";

// Daily SOP jobs (Build Spec §13): follow-up emails 7 days after delivery and
// moving overdue invoices to payment pending. Runs hourly; every transition
// is status-guarded, so overlapping runs on several instances are harmless.
// Set DISABLE_SCHEDULER=true to turn it off (tests, one-off scripts).
@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private timer?: NodeJS.Timeout;

  constructor(private workflow: WorkflowService) {}

  onModuleInit() {
    if (process.env.DISABLE_SCHEDULER === "true") return;
    this.timer = setInterval(() => void this.tick(), 60 * 60 * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    try {
      const r = await this.workflow.sweep();
      if (r.followUps || r.overdue)
        this.logger.log(`sweep: ${r.followUps} follow-up(s), ${r.overdue} overdue`);
    } catch (err) {
      this.logger.warn(`sweep failed: ${(err as Error).message}`);
    }
  }
}
