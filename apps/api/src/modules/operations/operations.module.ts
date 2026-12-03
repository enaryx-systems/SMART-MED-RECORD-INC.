import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module";
import { UsersModule } from "../users/users.module";
import { OperationsService } from "./operations.service";
import { OperationsController } from "./operations.controller";

@Module({
  imports: [CasesModule, UsersModule],
  controllers: [OperationsController],
  providers: [OperationsService],
})
export class OperationsModule {}
