// Removes stored packages that are neither on a formulary (by product: same
// labeler and product code) nor curated (no overrides, no review decisions):
// their package_curation row and catalog snapshots. Package, product and
// identifier entities are left in place. Dry run unless --apply is passed.
//
//   node --env-file=.env --import tsx scripts/prune-unretained-packages.ts [--apply]

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/client.ts';
import { formularyProductCodes } from '../src/lib/server/catalog/retention.ts';
import { CACHE_SOURCE } from '../src/lib/server/catalog/cache.ts';

const apply = process.argv.includes('--apply');
const db = new PrismaClient({
	adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
});

try {
	const codes = [...(await formularyProductCodes(db))];
	const doomed = await db.$queryRaw<{ ndc: string }[]>`
    SELECT ndc FROM package_curation
    WHERE NOT (left(ndc, 9) = ANY(${codes}::text[]))
      AND overrides = '{}'::jsonb AND review = '{}'::jsonb`;
	const ndcs = doomed.map((row) => row.ndc);
	const [{ count }] = await db.$queryRaw<{ count: number }[]>`
    SELECT count(*)::int AS count FROM package_curation`;
	console.log(
		`${count} stored packages; ${codes.length} formulary products; ${ndcs.length} to remove`
	);
	if (apply && ndcs.length) {
		await db.$transaction(
			async (tx) => {
				const records = await tx.$executeRaw`
          DELETE FROM source_record r USING ingestion_run run
          WHERE run.id = r.ingestion_run_id AND run.source = ${CACHE_SOURCE}
            AND r.source_native_id = ANY(${ndcs}::text[])
            AND NOT EXISTS (SELECT 1 FROM external_identifier x WHERE x.source_record_id = r.id)
            AND NOT EXISTS (SELECT 1 FROM entity_relationship x WHERE x.source_record_id = r.id)
            AND NOT EXISTS (SELECT 1 FROM entity_mapping x WHERE x.source_record_id = r.id)`;
				const states = await tx.$executeRaw`
          DELETE FROM package_curation WHERE ndc = ANY(${ndcs}::text[])`;
				console.log(`removed ${states} packages and ${records} snapshots`);
			},
			{ timeout: 600_000 }
		);
		await db.$executeRawUnsafe('VACUUM (ANALYZE) source_record');
		await db.$executeRawUnsafe('VACUUM (ANALYZE) package_curation');
	} else if (!apply) console.log('dry run: pass --apply to remove them');
} finally {
	await db.$disconnect();
}
