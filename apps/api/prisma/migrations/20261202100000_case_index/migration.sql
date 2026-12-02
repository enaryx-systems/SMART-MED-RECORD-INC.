-- CreateTable
CREATE TABLE "IndexEntry" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "date" DATE,
    "dateUnknown" BOOLEAN NOT NULL DEFAULT false,
    "provider" TEXT NOT NULL,
    "occurrence" TEXT NOT NULL,
    "occurrenceDetail" TEXT,
    "pageRefs" INTEGER[],
    "pageCount" INTEGER NOT NULL,
    "focus" BOOLEAN NOT NULL DEFAULT true,
    "handwritten" TEXT,
    "duplicateOf" TEXT,
    "generalComment" TEXT,
    "codedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IndexEntry_caseId_idx" ON "IndexEntry"("caseId");

-- AddForeignKey
ALTER TABLE "IndexEntry" ADD CONSTRAINT "IndexEntry_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

