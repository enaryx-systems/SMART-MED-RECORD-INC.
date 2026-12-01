-- CreateEnum
CREATE TYPE "LineStatus" AS ENUM ('NOT_STARTED', 'IN_PRODUCTION', 'UNDER_REVIEW', 'RETURNED', 'FINAL_AUDIT', 'RELEASED', 'REVISION_REQUESTED', 'NEEDS_UPDATE');

-- CreateEnum
CREATE TYPE "Certainty" AS ENUM ('CONFIRMATORY', 'PROBABLE');

-- CreateEnum
CREATE TYPE "CommentType" AS ENUM ('COMMENT', 'CONTRADICTION', 'DISCREPANCY', 'MISSING_RECORD', 'CLARIFICATION', 'ILLEGIBLE', 'REVISION_REQUEST');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'CONTACTED', 'CONVERTED', 'LOST');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'PRODUCER';
ALTER TYPE "Role" ADD VALUE 'AUDITOR';

-- AlterEnum: map the old statuses onto their SOP equivalents in place (no
-- data rewrite), then add the rest. NEW = records received and awaiting
-- intake; IN_PROGRESS = in processing; AWAITING_DELIVERY = final audit.
ALTER TYPE "CaseStatus" RENAME VALUE 'NEW' TO 'RECORDS_RECEIVED';
ALTER TYPE "CaseStatus" RENAME VALUE 'IN_PROGRESS' TO 'IN_PROCESSING';
ALTER TYPE "CaseStatus" RENAME VALUE 'AWAITING_DELIVERY' TO 'FINAL_AUDIT';
ALTER TYPE "CaseStatus" ADD VALUE 'RECORDS_REQUESTED' BEFORE 'RECORDS_RECEIVED';
ALTER TYPE "CaseStatus" ADD VALUE 'AWAITING_APPROVAL' AFTER 'RECORDS_RECEIVED';
ALTER TYPE "CaseStatus" ADD VALUE 'APPROVED_ASSIGNED' AFTER 'AWAITING_APPROVAL';
ALTER TYPE "CaseStatus" ADD VALUE 'UNDER_REVIEW' AFTER 'IN_PROCESSING';
ALTER TYPE "CaseStatus" ADD VALUE 'FOLLOW_UP' AFTER 'DELIVERED';
ALTER TYPE "CaseStatus" ADD VALUE 'PAYMENT_PENDING' AFTER 'FOLLOW_UP';
ALTER TYPE "CaseStatus" ADD VALUE 'CLOSED' AFTER 'PAYMENT_PENDING';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CaseEventType" ADD VALUE 'ESTIMATE_SENT';
ALTER TYPE "CaseEventType" ADD VALUE 'APPROVAL';
ALTER TYPE "CaseEventType" ADD VALUE 'LINE_STATUS';
ALTER TYPE "CaseEventType" ADD VALUE 'RELEASE';
ALTER TYPE "CaseEventType" ADD VALUE 'REVISION';
ALTER TYPE "CaseEventType" ADD VALUE 'EMAIL_SENT';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "specialty" TEXT;

-- AlterTable
ALTER TABLE "Case" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "approvedIp" TEXT,
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "declineReason" TEXT,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "estimate" JSONB,
ADD COLUMN     "estimatePriceCents" INTEGER,
ADD COLUMN     "estimateSentAt" TIMESTAMP(3),
ADD COLUMN     "estimatorId" TEXT,
ADD COLUMN     "mmrGeneratedAt" TIMESTAMP(3),
ADD COLUMN     "mmrPageCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "mmrStorageKey" TEXT,
ADD COLUMN     "onHoldReason" TEXT,
ADD COLUMN     "statusBeforeHold" "CaseStatus";

-- CreateTable
CREATE TABLE "OrderLine" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "service" "ServiceCode" NOT NULL,
    "status" "LineStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "producerId" TEXT,
    "reviewerId" TEXT,
    "auditorId" TEXT,
    "sodOverrideReason" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "estHoursLow" DECIMAL(6,2),
    "estHoursHigh" DECIMAL(6,2),
    "priceCents" INTEGER,
    "currentVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deliverable" (
    "id" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "releasedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Deliverable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliverableComment" (
    "id" TEXT NOT NULL,
    "deliverableId" TEXT NOT NULL,
    "anchor" TEXT,
    "type" "CommentType" NOT NULL DEFAULT 'COMMENT',
    "text" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "exportAsRedItalic" BOOLEAN NOT NULL DEFAULT false,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliverableComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QaChecklist" (
    "id" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "auditorId" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QaChecklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Revision" (
    "id" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdVersion" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissingRecord" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "provider" TEXT,
    "needed" TEXT NOT NULL,
    "certainty" "Certainty" NOT NULL DEFAULT 'PROBABLE',
    "statement" TEXT,
    "pageRefs" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MissingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailTemplate" (
    "key" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailTemplate_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "EmailLog" (
    "id" TEXT NOT NULL,
    "caseId" TEXT,
    "templateKey" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "firm" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "practiceArea" TEXT,
    "caseVolume" TEXT,
    "message" TEXT,
    "source" TEXT NOT NULL DEFAULT 'Website',
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "organizationId" TEXT,
    "caseId" TEXT,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "OrderLine_producerId_idx" ON "OrderLine"("producerId");

-- CreateIndex
CREATE INDEX "OrderLine_reviewerId_idx" ON "OrderLine"("reviewerId");

-- CreateIndex
CREATE INDEX "OrderLine_auditorId_idx" ON "OrderLine"("auditorId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderLine_caseId_service_key" ON "OrderLine"("caseId", "service");

-- CreateIndex
CREATE UNIQUE INDEX "Deliverable_orderLineId_version_key" ON "Deliverable"("orderLineId", "version");

-- CreateIndex
CREATE INDEX "AuditLog_caseId_idx" ON "AuditLog"("caseId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_auditorId_fkey" FOREIGN KEY ("auditorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliverableComment" ADD CONSTRAINT "DeliverableComment_deliverableId_fkey" FOREIGN KEY ("deliverableId") REFERENCES "Deliverable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QaChecklist" ADD CONSTRAINT "QaChecklist_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Revision" ADD CONSTRAINT "Revision_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissingRecord" ADD CONSTRAINT "MissingRecord_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

