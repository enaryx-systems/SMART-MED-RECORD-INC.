-- AI record extraction, case summaries and semantic search were removed.
-- DropForeignKey
ALTER TABLE "CaseSummary" DROP CONSTRAINT "CaseSummary_caseId_fkey";

-- DropForeignKey
ALTER TABLE "DocumentChunk" DROP CONSTRAINT "DocumentChunk_documentId_fkey";

-- DropForeignKey
ALTER TABLE "DocumentExtraction" DROP CONSTRAINT "DocumentExtraction_documentId_fkey";

-- DropTable
DROP TABLE "CaseSummary";

-- DropTable
DROP TABLE "DocumentChunk";

-- DropTable
DROP TABLE "DocumentExtraction";

-- DropEnum
DROP TYPE "ExtractionStatus";

