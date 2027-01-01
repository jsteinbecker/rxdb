-- DropForeignKey
ALTER TABLE "formula_slot" DROP CONSTRAINT "formula_slot_dosable_component_id_fkey";

-- DropForeignKey
ALTER TABLE "formula_slot" DROP CONSTRAINT "formula_slot_dosable_component_item_fkey";

-- DropForeignKey
ALTER TABLE "formula_slot" DROP CONSTRAINT "formula_slot_formulary_item_id_fkey";

-- DropIndex
DROP INDEX "source_record_payload_ref_idx";

-- AddForeignKey
ALTER TABLE "formula_slot" ADD CONSTRAINT "formula_slot_dosable_component_id_fkey" FOREIGN KEY ("dosable_component_id") REFERENCES "dosable_component"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_slot" ADD CONSTRAINT "formula_slot_formulary_item_id_fkey" FOREIGN KEY ("formulary_item_id") REFERENCES "formulary_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_slot" ADD CONSTRAINT "formula_slot_dosable_component_item_fkey" FOREIGN KEY ("dosable_component_id", "formulary_item_id") REFERENCES "dosable_component_item"("dosable_component_id", "formulary_item_id") ON DELETE SET NULL ON UPDATE CASCADE;
