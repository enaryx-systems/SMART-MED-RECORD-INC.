-- Cases submitted before order lines existed (20261201100000_sop_workflow)
-- have services but no OrderLine rows, so they can't be estimated, assigned
-- or produced. Create one line per ordered service, with a status matching
-- the case's stage. Idempotent: the (caseId, service) unique key skips lines
-- that already exist.
INSERT INTO "OrderLine" ("id", "caseId", "service", "status", "createdAt", "updatedAt")
SELECT
  'bf' || md5(c."id" || s.service::text),
  c."id",
  s.service,
  (CASE
    WHEN c."status" = 'IN_PROCESSING' THEN 'IN_PRODUCTION'
    WHEN c."status" = 'UNDER_REVIEW' THEN 'UNDER_REVIEW'
    WHEN c."status" = 'FINAL_AUDIT' THEN 'FINAL_AUDIT'
    WHEN c."status" IN ('DELIVERED', 'FOLLOW_UP', 'PAYMENT_PENDING', 'CLOSED') THEN 'RELEASED'
    ELSE 'NOT_STARTED'
  END)::"LineStatus",
  NOW(),
  NOW()
FROM "Case" c
CROSS JOIN LATERAL unnest(c."services") AS s(service)
WHERE c."status" <> 'DRAFT'
ON CONFLICT ("caseId", "service") DO NOTHING;
