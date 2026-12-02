import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { ServiceCode } from "@prisma/client";

/** Add a service to a case that's already been submitted (coordinator). */
export class AddServiceDto {
  @IsEnum(ServiceCode)
  service!: ServiceCode;
}

export class ReasonDto {
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason!: string;
}

export class LineEstimateDto {
  @IsString()
  lineId!: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  hoursLow?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  hoursHigh?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  priceCents?: number;
}

/** Estimate Calculator inputs (Build Spec §7.4.4). */
export class EstimateDto {
  @IsInt() @Min(0) focusPages!: number;
  @IsInt() @Min(0) nonFocusPages!: number;
  @IsInt() @Min(0) handwrittenPages!: number;
  @IsInt() @Min(0) poorQualityPages!: number;
  @IsInt() @Min(0) issuesToReview!: number;
  @IsInt() @Min(0) analysisMinutes!: number;

  @IsOptional() @IsInt() @Min(0) hourlyRateCents?: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  comments?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(18)
  @ValidateNested({ each: true })
  @Type(() => LineEstimateDto)
  lines?: LineEstimateDto[];
}

export class AssignLineDto {
  @IsOptional() @IsString() producerId?: string | null;
  @IsOptional() @IsString() reviewerId?: string | null;
  @IsOptional() @IsString() auditorId?: string | null;

  /** Required when the same person must hold two checkpoints (Admin only). */
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  separationOverrideReason?: string;
}

export class ReviewDecisionDto {
  @IsIn(["PASS", "RETURN"])
  decision!: "PASS" | "RETURN";

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class AuditDecisionDto {
  @IsIn(["RELEASE", "RETURN"])
  decision!: "RELEASE" | "RETURN";

  /** The auditor's own read-through (the one manual QA item). */
  @IsBoolean()
  readThrough!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class RevisionDto {
  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  text!: string;
}
