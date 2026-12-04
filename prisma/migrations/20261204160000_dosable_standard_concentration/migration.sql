-- The standard vial concentration assigned by hand for a drug and route: what every vial of
-- it is made up to before it is drawn into a compound. Null: fall back to the label vote.
ALTER TABLE "dosable_component" ADD COLUMN "standard_mg_per_ml" DECIMAL;
ALTER TABLE "dosable_component" ADD COLUMN "standard_note" TEXT;
ALTER TABLE "dosable_component" ADD COLUMN "standard_set_at" TIMESTAMPTZ(6);
ALTER TABLE "dosable_component" ADD CONSTRAINT "dosable_component_standard_positive" CHECK ("standard_mg_per_ml" IS NULL OR "standard_mg_per_ml" > 0);
