-- A second vial concentration a person allows for a drug and route, beside the standard: a
-- preparation the label also gives (ampicillin IV is made up to 250 mg/mL as standard, or to
-- about 125 mg/mL for direct IV push). Null: none.
ALTER TABLE "dosable_component" ADD COLUMN "alternative_mg_per_ml" DECIMAL;
ALTER TABLE "dosable_component" ADD COLUMN "alternative_note" TEXT;
ALTER TABLE "dosable_component" ADD COLUMN "alternative_set_at" TIMESTAMPTZ(6);
ALTER TABLE "dosable_component" ADD CONSTRAINT "dosable_component_alternative_positive" CHECK ("alternative_mg_per_ml" IS NULL OR "alternative_mg_per_ml" > 0);
