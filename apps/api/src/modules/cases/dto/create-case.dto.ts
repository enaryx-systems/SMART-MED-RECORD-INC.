import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { CaseType, DeliverySpeed, PatientSex, ServiceCode } from "@prisma/client";

// Per-service order options (Build Spec §7.3.3 step 2). Only options for
// services the case actually orders are meaningful; the rest are ignored.
export class ServiceOptionsDto {
  @IsOptional()
  @IsIn(["PHASED", "GRAPHIC"])
  accidentTimelineLayout?: "PHASED" | "GRAPHIC";

  @IsOptional()
  @IsIn(["POST_INJURY", "PRIOR_AND_POST"])
  chronologyFocus?: "POST_INJURY" | "PRIOR_AND_POST";
}

export class CreateCaseDto {
  @IsString()
  @MinLength(2)
  matterName!: string;

  @IsEnum(CaseType)
  caseType!: CaseType;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  patientName?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  patientDob?: string;

  @IsOptional()
  @IsEnum(PatientSex)
  patientSex?: PatientSex;

  @IsOptional()
  @IsDateString({ strict: true })
  dateOfInjury?: string;

  @IsOptional()
  @IsBoolean()
  dateOfInjuryUnknown?: boolean;

  @IsOptional()
  @IsString()
  incidentDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  insuredName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  claimNumber?: string;

  @IsOptional()
  @IsString()
  attorneyName?: string;

  @IsOptional()
  @IsString()
  contactName?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  caseOverview?: string;

  @IsOptional()
  @IsString()
  caseIssues?: string;

  @IsOptional()
  @IsString()
  specificInstructions?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(ServiceCode, { each: true })
  services?: ServiceCode[];

  @IsOptional()
  @ValidateNested()
  @Type(() => ServiceOptionsDto)
  serviceOptions?: ServiceOptionsDto;

  @IsOptional()
  @IsString()
  otherServicesNote?: string;

  @IsOptional()
  @IsEnum(DeliverySpeed)
  deliverySpeed?: DeliverySpeed;

  @IsOptional()
  @IsBoolean()
  pdfReference?: boolean;

  @IsOptional()
  @IsBoolean()
  batesReference?: boolean;
}
