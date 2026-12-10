import { breadcrumb } from '#lib/breadcrumb.ts';
import { error } from '@sveltejs/kit';
import { findDefaultScope } from '#lib/server/formulary/membership.ts';
import { formularyRows } from '#lib/server/formulary/read.ts';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { normalizeUnii, uniiUsage } from '#lib/server/catalog/unii-usage.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const unii = normalizeUnii(params.unii);
	if (!unii) error(400, 'A UNII is 10 letters or digits.');
	const [usages, scope] = await Promise.all([uniiUsage(prisma, unii), findDefaultScope(prisma)]);
	const onFormulary = new Set(
		scope ? (await formularyRows(prisma, scope.id)).map((row) => row.ndc) : []
	);
	const onFormularyUsages = usages.filter((usage) => onFormulary.has(usage.ndc));
	const names = new Map<string, number>();
	for (const usage of onFormularyUsages)
		for (const role of usage.roles)
			if ('name' in role) names.set(role.name, (names.get(role.name) ?? 0) + 1);
	const ranked = [...names].sort((a, b) => b[1] - a[1]).map(([name]) => name);
	return {
		breadcrumb: breadcrumb(ranked[0]),
		unii,
		names: ranked,
		usages: onFormularyUsages
	};
};
