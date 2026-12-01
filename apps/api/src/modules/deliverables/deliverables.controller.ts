import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  BadRequestException,
} from "@nestjs/common";
import { CommentType, Role } from "@prisma/client";
import type { Response } from "express";
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { CurrentUser } from "../../common/auth/current-user.decorator";
import { Roles } from "../../common/auth/roles.decorator";
import type { AuthUser } from "../../common/auth/auth-user";
import { DeliverablesService, type ExportFormat } from "./deliverables.service";

class SaveContentDto {
  @IsObject()
  content!: Record<string, unknown>;

  @IsDateString()
  baseUpdatedAt!: string;
}

class CommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  anchor?: string;

  @IsOptional()
  @IsEnum(CommentType)
  type?: CommentType;

  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}

const VIEWERS = [Role.CLIENT, Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR];
const FORMATS = new Set(["XLSX", "DOCX", "PDF", "PDF_LINKED"]);

function send(
  res: Response,
  file: { bytes: Buffer; fileName: string; mime: string },
  inline = false,
) {
  res.setHeader("Content-Type", file.mime);
  res.setHeader(
    "Content-Disposition",
    `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
  );
  res.setHeader("Cache-Control", "no-store");
  res.end(file.bytes);
}

@Controller()
export class DeliverablesController {
  constructor(private deliverables: DeliverablesService) {}

  @Roles(...VIEWERS)
  @Get("lines/:id/workspace")
  workspace(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.deliverables.workspace(user, id);
  }

  @Roles(Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR)
  @Put("lines/:id/content")
  save(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: SaveContentDto) {
    return this.deliverables.save(user, id, dto);
  }

  @Roles(...VIEWERS)
  @Post("lines/:id/comments")
  comment(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() dto: CommentDto) {
    return this.deliverables.addComment(user, id, dto);
  }

  @Roles(Role.ADMIN, Role.PRODUCER, Role.REVIEWER, Role.AUDITOR)
  @Patch("lines/:id/comments/:commentId/resolve")
  resolve(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
  ) {
    return this.deliverables.resolveComment(user, id, commentId);
  }

  @Roles(...VIEWERS)
  @Get("lines/:id/export")
  async export(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Query("format") format: string,
    @Res() res: Response,
    @Query("version", new ParseIntPipe({ optional: true })) version?: number,
  ) {
    if (!FORMATS.has(format)) throw new BadRequestException("Unknown format.");
    send(res, await this.deliverables.export(user, id, format as ExportFormat, version));
  }

  @Roles(Role.ADMIN, Role.PRODUCER)
  @Post("cases/:id/mmr/generate")
  generateMmr(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.deliverables.generateMmr(user, id);
  }

  @Roles(...VIEWERS)
  @Get("cases/:id/mmr")
  async mmr(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res() res: Response) {
    const file = await this.deliverables.mmrFile(user, id);
    send(res, { ...file, mime: "application/pdf" }, true);
  }
}
