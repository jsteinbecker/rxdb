-- The fact-assertion / resolution / derivation layer from the initial schema was
-- never written or read by the app; package state lives in package_curation and
-- catalog snapshots. Drops it with the unused projection and group-index caches.

-- DropForeignKey
ALTER TABLE "property_definition" DROP CONSTRAINT "property_definition_replaced_by_fkey";

-- DropForeignKey
ALTER TABLE "fact_assertion" DROP CONSTRAINT "fact_assertion_source_record_id_fkey";

-- DropForeignKey
ALTER TABLE "fact_assertion" DROP CONSTRAINT "fact_assertion_source_fkey";

-- DropForeignKey
ALTER TABLE "fact_assertion" DROP CONSTRAINT "fact_assertion_scope_id_fkey";

-- DropForeignKey
ALTER TABLE "fact_assertion" DROP CONSTRAINT "fact_assertion_entity_id_fkey";

-- DropForeignKey
ALTER TABLE "fact_assertion" DROP CONSTRAINT "fact_assertion_property_id_fkey";

-- DropForeignKey
ALTER TABLE "fact_assertion" DROP CONSTRAINT "fact_assertion_ref_entity_id_fkey";

-- DropForeignKey
ALTER TABLE "resolution_policy" DROP CONSTRAINT "resolution_policy_property_id_fkey";

-- DropForeignKey
ALTER TABLE "resolution_policy" DROP CONSTRAINT "resolution_policy_scope_id_fkey";

-- DropForeignKey
ALTER TABLE "resolution_run" DROP CONSTRAINT "resolution_run_triggered_by_fkey";

-- DropForeignKey
ALTER TABLE "property_value" DROP CONSTRAINT "property_value_scope_id_fkey";

-- DropForeignKey
ALTER TABLE "property_value" DROP CONSTRAINT "property_value_entity_id_fkey";

-- DropForeignKey
ALTER TABLE "property_value" DROP CONSTRAINT "property_value_property_id_fkey";

-- DropForeignKey
ALTER TABLE "property_value" DROP CONSTRAINT "property_value_ref_entity_id_fkey";

-- DropForeignKey
ALTER TABLE "property_value" DROP CONSTRAINT "property_value_winning_assertion_id_fkey";

-- DropForeignKey
ALTER TABLE "property_value" DROP CONSTRAINT "property_value_policy_id_fkey";

-- DropForeignKey
ALTER TABLE "property_value" DROP CONSTRAINT "property_value_resolution_run_id_fkey";

-- DropForeignKey
ALTER TABLE "review_item" DROP CONSTRAINT "review_item_property_id_fkey";

-- DropForeignKey
ALTER TABLE "review_item" DROP CONSTRAINT "review_item_old_value_id_fkey";

-- DropForeignKey
ALTER TABLE "review_item" DROP CONSTRAINT "review_item_new_value_id_fkey";

-- DropForeignKey
ALTER TABLE "review_item" DROP CONSTRAINT "review_item_resolution_run_id_fkey";

-- DropForeignKey
ALTER TABLE "derivation" DROP CONSTRAINT "derivation_output_property_id_fkey";

-- DropForeignKey
ALTER TABLE "derivation_input" DROP CONSTRAINT "derivation_input_derivation_id_fkey";

-- DropForeignKey
ALTER TABLE "derivation_input" DROP CONSTRAINT "derivation_input_input_property_id_fkey";

-- DropForeignKey
ALTER TABLE "derivation_dirty" DROP CONSTRAINT "derivation_dirty_entity_id_fkey";

-- DropForeignKey
ALTER TABLE "derivation_dirty" DROP CONSTRAINT "derivation_dirty_property_id_fkey";

-- DropForeignKey
ALTER TABLE "derivation_dirty" DROP CONSTRAINT "derivation_dirty_scope_id_fkey";

-- DropForeignKey
ALTER TABLE "property_group_index" DROP CONSTRAINT "property_group_index_scope_id_fkey";

-- DropForeignKey
ALTER TABLE "property_group_index" DROP CONSTRAINT "property_group_index_entity_id_fkey";

-- DropForeignKey
ALTER TABLE "property_group_index" DROP CONSTRAINT "property_group_index_property_id_fkey";

-- DropForeignKey
ALTER TABLE "property_group_index" DROP CONSTRAINT "property_group_index_resolution_run_id_fkey";

-- DropForeignKey
ALTER TABLE "package_catalog_projection" DROP CONSTRAINT "package_catalog_projection_scope_id_fkey";

-- DropForeignKey
ALTER TABLE "package_catalog_projection" DROP CONSTRAINT "package_catalog_projection_package_id_fkey";

-- DropForeignKey
ALTER TABLE "package_catalog_projection" DROP CONSTRAINT "package_catalog_projection_labeler_id_fkey";

-- DropForeignKey
ALTER TABLE "package_catalog_projection" DROP CONSTRAINT "package_catalog_projection_resolution_run_id_fkey";

-- DropForeignKey
ALTER TABLE "catalog_view_level" DROP CONSTRAINT "catalog_view_level_property_id_fkey";

-- AlterTable
ALTER TABLE "review_item" DROP COLUMN "new_value_id",
DROP COLUMN "old_value_id",
DROP COLUMN "property_id",
DROP COLUMN "resolution_run_id";

-- DropTable
DROP TABLE "property_definition";

-- DropTable
DROP TABLE "fact_assertion";

-- DropTable
DROP TABLE "resolution_policy";

-- DropTable
DROP TABLE "resolution_run";

-- DropTable
DROP TABLE "property_value";

-- DropTable
DROP TABLE "derivation";

-- DropTable
DROP TABLE "derivation_input";

-- DropTable
DROP TABLE "derivation_dirty";

-- DropTable
DROP TABLE "property_group_index";

-- DropTable
DROP TABLE "package_catalog_projection";

