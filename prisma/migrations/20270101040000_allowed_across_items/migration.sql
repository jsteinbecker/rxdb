-- An NDC subset may now span several items of a slot's dosable component (the
-- "allowed" picker: "the 1 g and 2 g vials, not the bulk"). With a required item,
-- each package must still be one of that item's packages; without one, it must be
-- a package of one of the component's items.
CREATE OR REPLACE FUNCTION "formula_slot_package_check"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item UUID;
DECLARE component UUID;
BEGIN
    SELECT "formulary_item_id", "dosable_component_id" INTO item, component
      FROM "formula_slot" WHERE "id" = NEW."slot_id";
    IF item IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM "formulary_item_package"
                       WHERE "formulary_item_id" = item AND "package_id" = NEW."package_id") THEN
            RAISE EXCEPTION 'package % is not a package of formulary item %', NEW."package_id", item;
        END IF;
    ELSIF component IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM "formulary_item_package" fip
                       JOIN "dosable_component_item" dci ON dci."formulary_item_id" = fip."formulary_item_id"
                       WHERE dci."dosable_component_id" = component AND fip."package_id" = NEW."package_id") THEN
            RAISE EXCEPTION 'package % is not a package of dosable component %', NEW."package_id", component;
        END IF;
    ELSE
        RAISE EXCEPTION 'formula slot % has no item or component to narrow', NEW."slot_id";
    END IF;
    RETURN NEW;
END $$;
