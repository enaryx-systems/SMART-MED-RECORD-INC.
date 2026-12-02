import { Body, Controller, Delete, Get, Param, Patch, Post, Res } from "@nestjs/common";
import { Role } from "@prisma/client";
import type { Response } from "express";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { CurrentUser } from "../../common/auth/current-user.decorator";
import { Roles } from "../../common/auth/roles.decorator";
import type { AuthUser } from "../../common/auth/auth-user";
import { IndexingService } from "./indexing.service";

class IndexEntryDto {
  @IsOptional() @IsDateString({ strict: true }) date?: string | null;
  @IsOptional() @IsBoolean() dateUnknown?: boolean;
  @IsString() @MinLength(1) @MaxLength(300) provider!: string;
  @IsString() @MaxLength(200) occurrence!: string;
  @IsOptional() @IsString() @MaxLength(200) occurrenceDetail?: string | null;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  @IsInt({ each: true })
  @IsPositive({ each: true })
  pageRefs!: number[];
  @IsBoolean() focus!: boolean;
  @IsOptional() @IsString() @MaxLength(40) handwritten?: string | null;
  @IsOptional() @IsString() @MaxLength(100) duplicateOf?: string | null;
  @IsOptional() @IsString() @MaxLength(4000) generalComment?: string | null;
  @IsOptional() @IsString() @MaxLength(64) codedById?: string | null;
}

const STAFF = [Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR];

@Controller()
export class IndexingController {
  constructor(private indexing: IndexingService) {}

  @Roles(Role.CLIENT, ...STAFF)
  @Get("cases/:id/index")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.indexing.get(user, id);
  }

  @Roles(...STAFF)
  @Post("cases/:id/index")
  create(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: IndexEntryDto) {
    return this.indexing.create(user, id, dto);
  }

  @Roles(...STAFF)
  @Patch("index-entries/:id")
  update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: IndexEntryDto) {
    return this.indexing.update(user, id, dto);
  }

  @Roles(...STAFF)
  @Delete("index-entries/:id")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.indexing.remove(user, id);
  }

  @Roles(Role.CLIENT, ...STAFF)
  @Get("cases/:id/index/export")
  async export(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res() res: Response) {
    const file = await this.indexing.exportXlsx(user, id);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    );
    res.setHeader("Cache-Control", "no-store");
    res.end(file.bytes);
  }
}
