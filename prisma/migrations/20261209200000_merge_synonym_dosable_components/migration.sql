-- Merge dosable components that split on ingredient synonyms.
--
-- A label that codes clavulanate's moiety keys the drug as CLAVULANIC ACID; one that
-- codes none keys it as CLAVULANATE POTASSIUM. Product forms now fold both onto one
-- base ingredient (product-forms.ts), but the components already built under each
-- spelling stay apart, and compound lines point at either one.
--
-- substance_name(): an ingredient name as one substance, whatever its water or
-- acid/anion spelling ("clavulanic acid" -> "clavulanate"), the same rule as
-- sameSubstance() in spl-strength-checks.ts. An ingredient's canonical substance is the
-- shortest substance name among the components' ingredients that it equals or extends
-- by one counterion word ("clavulanate potassium" -> "clavulanate"), the same rule as
-- foldSalts() in product-forms.ts. No synonym list.
--
-- merge_synonym_dosable_components(): within a scope and route, components whose
-- canonical ingredient sets are equal become one. The survivor is the live one (else
-- the oldest); it takes the others' formulary item links, any hand-set name or vial
-- concentrations it lacks, and every formula_slot pointing at them, and the others are
-- deleted. Called from refresh_dosable_components() so a later rebuild cannot split
-- them again, and once here for the components already in the database.

CREATE FUNCTION "substance_name"(name TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
    SELECT regexp_replace(
        trim(regexp_replace(
            regexp_replace(lower(name),
                '\m(anhydrous|(mono|di|tri|tetra|penta|hexa|hepta|hemi|sesqui)?hydrate)\M', ' ', 'g'),
            '\s+', ' ', 'g')),
        '\m(\w+)ic acid\M', '\1ate', 'g')
$$;

CREATE FUNCTION "merge_synonym_dosable_components"() RETURNS INT LANGUAGE plpgsql AS $$
DECLARE
    merged INT := 0;
    r RECORD;
BEGIN
    CREATE TEMP TABLE "_dc_substance" ON COMMIT DROP AS
    SELECT DISTINCT dci."ingredient_id", "substance_name"(i."name") AS substance
    FROM "dosable_component_ingredient" dci
    JOIN "ingredient" i ON i."id" = dci."ingredient_id";

    CREATE TEMP TABLE "_dc_key" ON COMMIT DROP AS
    SELECT dc."id", dc."scope_id", dc."route", dc."retired_at", dc."created_at",
           string_agg(DISTINCT canon.substance, '|' ORDER BY canon.substance) AS key
    FROM "dosable_component" dc
    JOIN "dosable_component_ingredient" dci ON dci."dosable_component_id" = dc."id"
    JOIN "_dc_substance" s ON s."ingredient_id" = dci."ingredient_id"
    CROSS JOIN LATERAL (
        SELECT coalesce((
            SELECT o.substance FROM "_dc_substance" o
            WHERE o.substance <> s.substance AND s.substance LIKE o.substance || ' %'
              AND position(' ' IN substr(s.substance, length(o.substance) + 2)) = 0
            ORDER BY length(o.substance) LIMIT 1), s.substance) AS substance
    ) canon
    GROUP BY dc."id";

    FOR r IN
        SELECT k."id" AS loser, w."id" AS winner
        FROM "_dc_key" k
        JOIN LATERAL (
            SELECT w."id" FROM "_dc_key" w
            WHERE w."scope_id" = k."scope_id" AND w."route" = k."route" AND w."key" = k."key"
            ORDER BY w."retired_at" NULLS FIRST, w."created_at", w."id" LIMIT 1
        ) w ON w."id" <> k."id"
    LOOP
        INSERT INTO "dosable_component_item" ("dosable_component_id", "formulary_item_id", "source", "retired_at")
        SELECT r.winner, "formulary_item_id", "source", "retired_at"
        FROM "dosable_component_item" WHERE "dosable_component_id" = r.loser
        ON CONFLICT ("dosable_component_id", "formulary_item_id") DO UPDATE
            SET "retired_at" = CASE WHEN EXCLUDED."retired_at" IS NULL THEN NULL
                                    ELSE "dosable_component_item"."retired_at" END;

        INSERT INTO "dosable_component_ingredient" ("dosable_component_id", "ingredient_id", "ordinal")
        SELECT r.winner, "ingredient_id", "ordinal"
        FROM "dosable_component_ingredient" WHERE "dosable_component_id" = r.loser
        ON CONFLICT DO NOTHING;

        UPDATE "dosable_component" w SET
            "name_override"        = coalesce(w."name_override", l."name_override"),
            "standard_mg_per_ml"   = coalesce(w."standard_mg_per_ml", l."standard_mg_per_ml"),
            "standard_note"        = CASE WHEN w."standard_mg_per_ml" IS NULL THEN l."standard_note" ELSE w."standard_note" END,
            "standard_set_at"      = CASE WHEN w."standard_mg_per_ml" IS NULL THEN l."standard_set_at" ELSE w."standard_set_at" END,
            "alternative_mg_per_ml" = coalesce(w."alternative_mg_per_ml", l."alternative_mg_per_ml"),
            "alternative_note"     = CASE WHEN w."alternative_mg_per_ml" IS NULL THEN l."alternative_note" ELSE w."alternative_note" END,
            "alternative_set_at"   = CASE WHEN w."alternative_mg_per_ml" IS NULL THEN l."alternative_set_at" ELSE w."alternative_set_at" END,
            "updated_at" = now()
        FROM "dosable_component" l
        WHERE w."id" = r.winner AND l."id" = r.loser;

        UPDATE "formula_slot" SET "dosable_component_id" = r.winner WHERE "dosable_component_id" = r.loser;
        DELETE FROM "dosable_component" WHERE "id" = r.loser;
        merged := merged + 1;
    END LOOP;

    DROP TABLE "_dc_key";
    DROP TABLE "_dc_substance";
    RETURN merged;
END $$;

-- refresh_dosable_components(): unchanged, but merges synonyms after each rebuild.
CREATE OR REPLACE FUNCTION "refresh_dosable_components"() RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
    created INT; retired INT; linked INT; unlinked INT; merged INT;
BEGIN
    CREATE TEMP TABLE "_dc_current" ON COMMIT DROP AS
    SELECT DISTINCT fi."scope_id", fi."id" AS formulary_item_id, pf."ingredient_key", pfr."route"
    FROM "formulary_item" fi
    JOIN "entity" e ON e."id" = fi."id" AND e."retired_at" IS NULL
    JOIN "formulary_item_package" fip ON fip."formulary_item_id" = fi."id" AND fip."valid_to" IS NULL
    JOIN "product_form_package" pfp ON pfp."package_id" = fip."package_id"
    JOIN "product_form" pf ON pf."id" = pfp."product_form_id"
    JOIN "product_form_route" pfr ON pfr."product_form_id" = pf."id"
         AND pfr."retired_at" IS NULL AND pfr."status" = 'active';

    WITH ins AS (
        INSERT INTO "dosable_component" ("scope_id", "ingredient_key", "route", "display_name")
        SELECT DISTINCT c."scope_id", c."ingredient_key", c."route",
               (SELECT string_agg(n, ' / ' ORDER BY n) FROM (
                    SELECT DISTINCT initcap(i."name") AS n
                    FROM "product_form" pf
                    JOIN "product_form_ingredient" pfi ON pfi."product_form_id" = pf."id"
                    JOIN "ingredient" i ON i."id" = pfi."ingredient_id"
                    WHERE pf."ingredient_key" = c."ingredient_key") names)
        FROM "_dc_current" c
        ON CONFLICT ("scope_id", "ingredient_key", "route") DO UPDATE
            SET "retired_at" = NULL, "updated_at" = now()
            WHERE "dosable_component"."source" = 'derived' AND "dosable_component"."retired_at" IS NOT NULL
        RETURNING 1
    ) SELECT count(*) INTO created FROM ins;

    UPDATE "dosable_component" dc SET "retired_at" = now(), "updated_at" = now()
    WHERE dc."source" = 'derived' AND dc."retired_at" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "_dc_current" c WHERE c."scope_id" = dc."scope_id"
                      AND c."ingredient_key" = dc."ingredient_key" AND c."route" = dc."route");
    GET DIAGNOSTICS retired = ROW_COUNT;

    INSERT INTO "dosable_component_ingredient" ("dosable_component_id", "ingredient_id", "ordinal")
    SELECT DISTINCT ON (dc."id", pfi."ingredient_id") dc."id", pfi."ingredient_id", pfi."ordinal"
    FROM "dosable_component" dc
    JOIN "product_form" pf ON pf."ingredient_key" = dc."ingredient_key"
    JOIN "product_form_ingredient" pfi ON pfi."product_form_id" = pf."id"
    ORDER BY dc."id", pfi."ingredient_id", pfi."ordinal"
    ON CONFLICT DO NOTHING;

    WITH ins AS (
        INSERT INTO "dosable_component_item" ("dosable_component_id", "formulary_item_id")
        SELECT DISTINCT dc."id", c."formulary_item_id"
        FROM "_dc_current" c
        JOIN "dosable_component" dc ON dc."scope_id" = c."scope_id"
             AND dc."ingredient_key" = c."ingredient_key" AND dc."route" = c."route"
        ON CONFLICT ("dosable_component_id", "formulary_item_id") DO UPDATE
            SET "retired_at" = NULL
            WHERE "dosable_component_item"."source" = 'derived' AND "dosable_component_item"."retired_at" IS NOT NULL
        RETURNING 1
    ) SELECT count(*) INTO linked FROM ins;

    UPDATE "dosable_component_item" dci SET "retired_at" = now()
    FROM "dosable_component" dc
    WHERE dc."id" = dci."dosable_component_id" AND dci."source" = 'derived' AND dci."retired_at" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "_dc_current" c WHERE c."formulary_item_id" = dci."formulary_item_id"
                      AND c."scope_id" = dc."scope_id" AND c."ingredient_key" = dc."ingredient_key"
                      AND c."route" = dc."route");
    GET DIAGNOSTICS unlinked = ROW_COUNT;

    DROP TABLE "_dc_current";
    merged := "merge_synonym_dosable_components"();
    RETURN jsonb_build_object('created', created, 'retired', retired, 'linked', linked, 'unlinked', unlinked,
                              'merged', merged);
END $$;


-- Merge the components already split.
SELECT "merge_synonym_dosable_components"();
