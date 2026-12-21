-- Label text is fetched from openFDA and DailyMed when a page needs it and
-- cached in memory (label-store.ts). Stored labels keep their set ids; rows
-- that still carry a sectionsHash are fetched by set id the same way.
DROP TABLE IF EXISTS "spl_label_section";
DROP TABLE IF EXISTS "spl_label";
