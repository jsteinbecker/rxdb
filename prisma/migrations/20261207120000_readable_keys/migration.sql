-- Readable keys: a unique, human-recognisable slug beside the UUID primary key on the
-- three tables people navigate to by URL. UUIDs stay the primary and foreign keys (the
-- entity supertype graph shares one id across tables, so swapping them would churn every
-- FK); the slug is what routes, links and lookups use. Triggers fill it on insert, so the
-- SQL rebuild function and every Prisma create get one without code changes.

-- Shared: lower-case kebab of any text ("Amp 1 g/50 mL" -> "amp-1-g-50-ml").
CREATE FUNCTION "slug_text"(input TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
    SELECT trim(BOTH '-' FROM regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', '-', 'g'))
$$;

-- ---------------------------------------------------------------------------
-- formulary_item.slug: the item's load origin ("rxcui-308182", "ndc-00409-4888-01",
-- "set-<key>"). A retired item's slug gets "-retired-<id prefix>" so a reload of the same
-- concept can take the plain slug, and old links land on the live item.
-- ---------------------------------------------------------------------------
ALTER TABLE "formulary_item" ADD COLUMN "slug" TEXT;

CREATE FUNCTION "formulary_item_origin_slug"(scope UUID, origin TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT regexp_replace(substr(origin, length(scope::text) + 2), '^(rxcui|ndc|set):', '\1-')
$$;

UPDATE "formulary_item" fi SET "slug" = o.slug
FROM (
    SELECT DISTINCT ON (ei."entity_id") ei."entity_id",
           formulary_item_origin_slug(f."scope_id", ei."normalized_value") AS slug
    FROM "external_identifier" ei
    JOIN "formulary_item" f ON f."id" = ei."entity_id"
    WHERE ei."namespace" = 'formulary_origin'
    ORDER BY ei."entity_id", ei."valid_to" DESC NULLS FIRST, ei."valid_from" DESC
) o
WHERE o."entity_id" = fi."id";

-- Retired items, and any duplicate left by repeated loads, take the suffixed form.
UPDATE "formulary_item" fi SET "slug" = fi."slug" || '-retired-' || left(fi."id"::text, 8)
FROM "entity" e
WHERE e."id" = fi."id" AND fi."slug" IS NOT NULL
  AND (e."retired_at" IS NOT NULL OR EXISTS (
        SELECT 1 FROM "formulary_item" o JOIN "entity" oe ON oe."id" = o."id"
        WHERE o."scope_id" = fi."scope_id" AND o."slug" = fi."slug" AND o."id" < fi."id"
          AND oe."retired_at" IS NULL));
-- Items with no origin at all (should not exist) fall back to their name.
UPDATE "formulary_item" SET "slug" = slug_text("display_name") || '-' || left("id"::text, 8)
WHERE "slug" IS NULL;

CREATE UNIQUE INDEX "formulary_item_scope_id_slug_key" ON "formulary_item"("scope_id", "slug");

CREATE FUNCTION "formulary_item_slug_from_origin"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    scope UUID; wanted TEXT;
BEGIN
    IF NEW."namespace" <> 'formulary_origin' OR NEW."valid_to" IS NOT NULL THEN RETURN NEW; END IF;
    SELECT "scope_id" INTO scope FROM "formulary_item" WHERE "id" = NEW."entity_id";
    IF scope IS NULL THEN RETURN NEW; END IF;
    wanted := formulary_item_origin_slug(scope, NEW."normalized_value");
    IF EXISTS (SELECT 1 FROM "formulary_item" WHERE "scope_id" = scope AND "slug" = wanted
               AND "id" <> NEW."entity_id") THEN
        wanted := wanted || '-' || left(NEW."entity_id"::text, 8);
    END IF;
    UPDATE "formulary_item" SET "slug" = wanted
    WHERE "id" = NEW."entity_id" AND "slug" IS DISTINCT FROM wanted;
    RETURN NEW;
END $$;
CREATE TRIGGER "formulary_item_slug_from_origin" AFTER INSERT ON "external_identifier"
    FOR EACH ROW EXECUTE FUNCTION "formulary_item_slug_from_origin"();

-- Until its origin is written (same transaction), an item carries a provisional slug.
CREATE FUNCTION "formulary_item_provisional_slug"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."slug" IS NULL THEN
        NEW."slug" := 'item-' || NEW."id"::text;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER "formulary_item_provisional_slug" BEFORE INSERT ON "formulary_item"
    FOR EACH ROW EXECUTE FUNCTION "formulary_item_provisional_slug"();

CREATE FUNCTION "formulary_item_retire_slug"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."retired_at" IS NOT NULL AND OLD."retired_at" IS NULL THEN
        UPDATE "formulary_item" SET "slug" = "slug" || '-retired-' || left("id"::text, 8)
        WHERE "id" = NEW."id" AND "slug" NOT LIKE '%-retired-%';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER "formulary_item_retire_slug" AFTER UPDATE OF "retired_at" ON "entity"
    FOR EACH ROW EXECUTE FUNCTION "formulary_item_retire_slug"();

ALTER TABLE "formulary_item" ALTER COLUMN "slug" SET NOT NULL;

-- ---------------------------------------------------------------------------
-- dosable_component.slug: "Ampicillin-IV", "Ampicillin-Sulbactam-IV". Set once from the
-- name at creation and kept (renames don't break links); a clash adds "-2", "-3"...
-- ---------------------------------------------------------------------------
ALTER TABLE "dosable_component" ADD COLUMN "slug" TEXT;

CREATE FUNCTION "dosable_component_base_slug"(name TEXT, route TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT coalesce(nullif(trim(BOTH '-' FROM regexp_replace(initcap(coalesce(name, '')),
                    '[^A-Za-z0-9]+', '-', 'g')), ''), 'Drug') || '-' || upper(route)
$$;

CREATE FUNCTION "unique_dosable_slug"(scope UUID, base TEXT, self UUID) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
    candidate TEXT := base; n INT := 1;
BEGIN
    WHILE EXISTS (SELECT 1 FROM "dosable_component" WHERE "scope_id" = scope
                  AND lower("slug") = lower(candidate) AND "id" <> self) LOOP
        n := n + 1;
        candidate := base || '-' || n;
    END LOOP;
    RETURN candidate;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT "id", "scope_id", coalesce("name_override", "display_name") AS name, "route"
             FROM "dosable_component" ORDER BY "retired_at" NULLS FIRST, "created_at", "id" LOOP
        UPDATE "dosable_component"
        SET "slug" = unique_dosable_slug(r."scope_id", dosable_component_base_slug(r.name, r."route"), r."id")
        WHERE "id" = r."id";
    END LOOP;
END $$;

CREATE FUNCTION "dosable_component_slug"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."slug" IS NULL THEN
        NEW."slug" := unique_dosable_slug(NEW."scope_id",
            dosable_component_base_slug(coalesce(NEW."name_override", NEW."display_name"), NEW."route"),
            NEW."id");
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER "dosable_component_slug" BEFORE INSERT ON "dosable_component"
    FOR EACH ROW EXECUTE FUNCTION "dosable_component_slug"();

ALTER TABLE "dosable_component" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "dosable_component_scope_id_slug_key" ON "dosable_component"("scope_id", "slug");

-- ---------------------------------------------------------------------------
-- compound_formula.slug: kebab of the name, "-v2" from the second version on; a clash
-- adds "-2", "-3"... It follows renames, because a new compound starts as "Untitled
-- compound" and takes its real name from its components.
-- ---------------------------------------------------------------------------
ALTER TABLE "compound_formula" ADD COLUMN "slug" TEXT;

CREATE FUNCTION "unique_compound_slug"(scope UUID, base TEXT, self UUID) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
    candidate TEXT := base; n INT := 1;
BEGIN
    WHILE EXISTS (SELECT 1 FROM "compound_formula" WHERE "scope_id" = scope
                  AND "slug" = candidate AND "id" <> self) LOOP
        n := n + 1;
        candidate := base || '-' || n;
    END LOOP;
    RETURN candidate;
END $$;

CREATE FUNCTION "compound_formula_base_slug"(name TEXT, version INT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT coalesce(nullif(slug_text(name), ''), 'compound')
           || CASE WHEN version > 1 THEN '-v' || version ELSE '' END
$$;

DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT "id", "scope_id", "name", "version" FROM "compound_formula"
             ORDER BY "version", "id" LOOP
        UPDATE "compound_formula"
        SET "slug" = unique_compound_slug(r."scope_id", compound_formula_base_slug(r."name", r."version"), r."id")
        WHERE "id" = r."id";
    END LOOP;
END $$;

CREATE FUNCTION "compound_formula_slug"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."slug" IS NULL OR (TG_OP = 'UPDATE'
        AND (NEW."name" IS DISTINCT FROM OLD."name" OR NEW."version" IS DISTINCT FROM OLD."version")) THEN
        NEW."slug" := unique_compound_slug(NEW."scope_id",
            compound_formula_base_slug(NEW."name", NEW."version"), NEW."id");
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER "compound_formula_slug" BEFORE INSERT OR UPDATE OF "name", "version" ON "compound_formula"
    FOR EACH ROW EXECUTE FUNCTION "compound_formula_slug"();

ALTER TABLE "compound_formula" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "compound_formula_scope_id_slug_key" ON "compound_formula"("scope_id", "slug");
