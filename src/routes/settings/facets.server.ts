/**
 * The formulary's current values, streamed to the settings sections that need them
 * (equivalence groups, strength display). Building every row takes seconds.
 *
 * @module
 */
import { prisma } from '#lib/server/infrastructure/database.ts';
import { formularyRows } from '#lib/server/formulary/read.ts';
import { DIMENSIONS, dimensionValues } from '#lib/formulary/hierarchy.ts';
import { formContext } from '#lib/medication/strength-style.ts';

export function loadFacets(scopeId: string) {
	return formularyRows(prisma, scopeId).then((rows) => ({
		/** Each dimension's current values, for building equivalence groups. */
		dimensionValues: Object.fromEntries(
			DIMENSIONS.map((dimension) => [dimension.key, dimensionValues(rows, dimension.key)])
		),
		/** Each distinct product's stored strengths, so a strength rule previews what it changes. */
		strengthSamples: strengthSamples(rows)
	}));
}

function strengthSamples(rows: Awaited<ReturnType<typeof formularyRows>>) {
	const byKey = new Map<
		string,
		{ ingredients: { name: string; strength: string | null }[]; form: string }
	>();
	for (const row of rows) {
		const ingredients = row.ingredients.filter((item) => item.strength);
		if (!ingredients.length) continue;
		const sample = {
			ingredients: ingredients.map(({ name, strength }) => ({ name, strength })),
			form: formContext(row.displayTitle, row.doseForm, row.routes)
		};
		byKey.set(JSON.stringify(sample), sample);
	}
	return [...byKey.values()];
}
