import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module";
import { IndexingService } from "./indexing.service";
import { IndexingController } from "./indexing.controller";

@Module({
  imports: [CasesModule],
  controllers: [IndexingController],
  providers: [IndexingService],
})
export class IndexingModule {}
