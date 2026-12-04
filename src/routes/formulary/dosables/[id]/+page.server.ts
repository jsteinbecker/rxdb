import { error, fail } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope } from '#lib/server/formulary/membership.ts';
import {
	loadDosable,
	setAlternativeConcentration,
	setStandardConcentration
} from '#lib/server/formulary/dosable-components.ts';
import type { Actions, PageServerLoad } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const load: PageServerLoad = async ({ params }) => {
	const scope = await defaultScope(prisma);
	const dosable = UUID.test(params.id) ? await loadDosable(prisma, scope.id, params.id) : null;
	if (!dosable) error(404, 'That drug and route is not on this formulary.');
	return { scope: { id: scope.id, name: scope.name }, dosable };
};

export const actions: Actions = {
	/** Assign the standard vial concentration for this drug and route. */
	setStandard: async ({ params, request }) => {
		if (!UUID.test(params.id)) error(404, 'That drug and route is not on this formulary.');
		const form = await request.formData();
		const raw = String(form.get('mgPerMl') ?? '').trim();
		const mgPerMl = Number(raw);
		if (!raw || !Number.isFinite(mgPerMl) || mgPerMl <= 0)
			return fail(400, { standardError: 'Enter a concentration above 0 mg/mL.', mgPerMl: raw });
		const note = String(form.get('note') ?? '').slice(0, 500);
		const scope = await defaultScope(prisma);
		if (!(await setStandardConcentration(prisma, scope.id, params.id, mgPerMl, note)))
			error(404, 'That drug and route is not on this formulary.');
		return { standardSaved: true };
	},
	/** Go back to the concentration voted from labels. */
	clearStandard: async ({ params }) => {
		if (!UUID.test(params.id)) error(404, 'That drug and route is not on this formulary.');
		const scope = await defaultScope(prisma);
		if (!(await setStandardConcentration(prisma, scope.id, params.id, null, null)))
			error(404, 'That drug and route is not on this formulary.');
		return { standardSaved: true };
	},
	/** Allow a second vial concentration beside the standard. */
	setAlternative: async ({ params, request }) => {
		if (!UUID.test(params.id)) error(404, 'That drug and route is not on this formulary.');
		const form = await request.formData();
		const raw = String(form.get('mgPerMl') ?? '').trim();
		const mgPerMl = Number(raw);
		if (!raw || !Number.isFinite(mgPerMl) || mgPerMl <= 0)
			return fail(400, { alternativeError: 'Enter a concentration above 0 mg/mL.', mgPerMl: raw });
		const note = String(form.get('note') ?? '').slice(0, 500);
		const scope = await defaultScope(prisma);
		if (!(await setAlternativeConcentration(prisma, scope.id, params.id, mgPerMl, note)))
			error(404, 'That drug and route is not on this formulary.');
		return { alternativeSaved: true };
	},
	/** Remove the alternative concentration. */
	clearAlternative: async ({ params }) => {
		if (!UUID.test(params.id)) error(404, 'That drug and route is not on this formulary.');
		const scope = await defaultScope(prisma);
		if (!(await setAlternativeConcentration(prisma, scope.id, params.id, null, null)))
			error(404, 'That drug and route is not on this formulary.');
		return { alternativeSaved: true };
	}
};
