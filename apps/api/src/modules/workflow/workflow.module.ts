import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module";
import { DeliverablesModule } from "../deliverables/deliverables.module";
import { WorkflowService } from "./workflow.service";
import { WorkflowController } from "./workflow.controller";
import { SchedulerService } from "./scheduler.service";

@Module({
  imports: [CasesModule, DeliverablesModule],
  controllers: [WorkflowController],
  providers: [WorkflowService, SchedulerService],
  exports: [WorkflowService],
})
export class WorkflowModule {}
