import { IsBoolean, IsNumber, IsOptional, Max, Min, ValidateIf } from "class-validator";

// Internal case-tracker fields (Deliverable Catalog "From the case tracker"):
// hour ranges stored as numbers, and duplicate kept as a flag rather than a
// status. Admin-only. Send null to clear an hours value.
export class UpdateCaseTrackerDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  estHoursLow?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  estHoursHigh?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  prodHours?: number | null;

  @IsOptional()
  @IsBoolean()
  isDuplicate?: boolean;
}
