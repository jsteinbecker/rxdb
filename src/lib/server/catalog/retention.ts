/**
 * Which packages are worth storing: those on the formulary, their product
 * siblings (same labeler and product code), and any package the user has
 * already curated. Everything else a search or page view fetches is kept in
 * memory only (sync.ts) and fetched again once it goes stale.
 *
 * @module
 */
import type { PrismaClient } from '../../../generated/client';

type Db = Pick<PrismaClient, '$queryRaw'>;

/** The product codes (first 9 NDC digits) of every package on a formulary. */
export async function formularyProductCodes(db: Db): Promise<Set<string>> {
	const rows = await db.$queryRaw<{ code: string }[]>`
    SELECT DISTINCT left(ei.normalized_value, 9) AS code
    FROM formulary_item_package fip
    JOIN formulary_item fi ON fi.id = fip.formulary_item_id
    JOIN entity e ON e.id = fi.id AND e.retired_at IS NULL
    JOIN external_identifier ei
      ON ei.entity_id = fip.package_id AND ei.namespace = 'ndc11' AND ei.valid_to IS NULL
    WHERE fip.valid_to IS NULL`;
	return new Set(rows.map((row) => row.code));
}

/** The subset of `ndcs` already stored. */
export async function storedNdcs(db: Db, ndcs: string[]): Promise<Set<string>> {
	if (!ndcs.length) return new Set();
	const rows = await db.$queryRaw<{ ndc: string }[]>`
    SELECT ndc FROM package_curation WHERE ndc = ANY(${ndcs}::text[])`;
	return new Set(rows.map((row) => row.ndc));
}

/** The subset of `ndcs` to store: formulary products' packages and curated ones. */
export async function retainedNdcs(db: Db, ndcs: string[]): Promise<Set<string>> {
	if (!ndcs.length) return new Set();
	const [codes, kept] = await Promise.all([formularyProductCodes(db), storedNdcs(db, ndcs)]);
	for (const ndc of ndcs) if (codes.has(ndc.slice(0, 9))) kept.add(ndc);
	return kept;
}
