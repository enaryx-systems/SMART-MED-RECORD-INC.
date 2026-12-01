import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module";
import { OperationsService } from "./operations.service";
import { OperationsController } from "./operations.controller";

@Module({
  imports: [CasesModule],
  controllers: [OperationsController],
  providers: [OperationsService],
})
export class OperationsModule {}
