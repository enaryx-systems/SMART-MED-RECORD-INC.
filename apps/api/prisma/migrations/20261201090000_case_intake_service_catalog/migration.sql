-- CreateEnum
CREATE TYPE "ServiceCode" AS ENUM ('MMR', 'IDX', 'EXH', 'MC', 'MC_CS', 'NS', 'AT', 'LOI', 'TC', 'PRE', 'PAIN', 'RAD', 'PL', 'BS', 'DL', 'IME', 'MO', 'DS');

-- CreateEnum
CREATE TYPE "PatientSex" AS ENUM ('M', 'F', 'X');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CaseType" ADD VALUE 'MOTOR_VEHICLE_ACCIDENT';
ALTER TYPE "CaseType" ADD VALUE 'WORK_INJURY';
ALTER TYPE "CaseType" ADD VALUE 'PREMISES_LIABILITY';
ALTER TYPE "CaseType" ADD VALUE 'PRODUCT_LIABILITY';

-- AlterTable
ALTER TABLE "Case" ADD COLUMN     "claimNumber" TEXT,
ADD COLUMN     "dateOfInjury" DATE,
ADD COLUMN     "dateOfInjuryUnknown" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "estHoursHigh" DECIMAL(6,2),
ADD COLUMN     "estHoursLow" DECIMAL(6,2),
ADD COLUMN     "incidentDescription" TEXT,
ADD COLUMN     "insuredName" TEXT,
ADD COLUMN     "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "patientDob" DATE,
ADD COLUMN     "patientName" TEXT,
ADD COLUMN     "patientSex" "PatientSex",
ADD COLUMN     "prodHours" DECIMAL(6,2),
ADD COLUMN     "serviceOptions" JSONB,
ADD COLUMN     "services" "ServiceCode"[] DEFAULT ARRAY[]::"ServiceCode"[];


-- Backfill: map the legacy free-text service names onto catalog codes so
-- existing cases show up under the new services list. Names with no catalog
-- equivalent (e.g. "Life Care Plan", "Med-A-Word") stay in the legacy arrays,
-- which are left untouched so nothing is lost.
UPDATE "Case" c
SET "services" = mapped.codes
FROM (
  SELECT
    id,
    ARRAY(
      SELECT DISTINCT m.code::"ServiceCode"
      FROM unnest(c2."servicesDesired" || c2."additionalServices") AS legacy(name)
      JOIN (VALUES
        ('Medical Chronology', 'MC'),
        ('Narrative Summary', 'NS'),
        ('Demand Letter', 'DL'),
        ('Deposition Summary', 'DS'),
        ('Medical Opinion', 'MO'),
        ('IME Report', 'IME'),
        ('Billing Summary', 'BS'),
        ('Accident Timeline', 'AT'),
        ('List of Injuries', 'LOI'),
        ('Pre-Existing Injuries', 'PRE'),
        ('Pain & Suffering Chart', 'PAIN'),
        ('Provider List', 'PL'),
        ('Medical Record Sorting', 'IDX')
      ) AS m(name, code) ON m.name = legacy.name
    ) AS codes
  FROM "Case" c2
) AS mapped
WHERE c.id = mapped.id AND cardinality(mapped.codes) > 0;
