-- "Send to client": deliverables, uploaded files and the case invoice reach
-- the client portal only once the coordinator sends them.
ALTER TABLE "Case" ADD COLUMN "sentToClientAt" TIMESTAMP(3);

-- Cases delivered before this change were already visible: keep them so.
UPDATE "Case" SET "sentToClientAt" = COALESCE("deliveredAt", NOW())
WHERE "status" IN ('DELIVERED', 'FOLLOW_UP', 'PAYMENT_PENDING', 'CLOSED');
