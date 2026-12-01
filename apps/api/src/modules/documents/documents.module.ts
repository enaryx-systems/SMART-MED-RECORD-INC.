import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module";
import { DocumentsController } from "./documents.controller";
import { DocumentsService } from "./documents.service";
import { WorkflowModule } from "../workflow/workflow.module";

@Module({
  imports: [CasesModule, WorkflowModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
