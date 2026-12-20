-- Raw provider responses are no longer kept: a record holds its source URL and
-- payload hash, and a re-parse fetches the source again. Catalog snapshots
-- (catalog-enrichment) and user records keep their inline payloads.
ALTER TABLE "source_record" DROP CONSTRAINT IF EXISTS "source_record_payload_one_of";
ALTER TABLE "source_record" DROP CONSTRAINT IF EXISTS "source_record_payload_ref_fkey";
DROP INDEX IF EXISTS "source_record_payload_ref_idx";
ALTER TABLE "source_record" DROP COLUMN IF EXISTS "payload_ref";
DROP TABLE IF EXISTS "source_payload";

UPDATE "source_record" r
SET "payload" = NULL
FROM "ingestion_run" run
WHERE run."id" = r."ingestion_run_id"
  AND run."source" <> 'catalog-enrichment'
  AND run."source" NOT LIKE 'user-%'
  AND r."payload" IS NOT NULL;
