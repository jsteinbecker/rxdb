-- Outside lookups are now cached in memory (GSRS substances, the CMS crosswalk,
-- pill photos and their measured imprint layouts), reinterpret previews live in
-- the browser's sessionStorage as sealed tokens, and the UCUM tables were unused.
DROP TABLE IF EXISTS "ucum_unit_alias";
DROP TABLE IF EXISTS "ucum_unit";
DROP TABLE IF EXISTS "pill_image_layout";
DROP TABLE IF EXISTS "pill_photo";
DROP TABLE IF EXISTS "unii_substance";
DROP TABLE IF EXISTS "cms_crosswalk_row";
DROP TABLE IF EXISTS "package_review_preview";
