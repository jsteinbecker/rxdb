import { error, fail, redirect } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope } from '#lib/server/formulary/membership.ts';
import {
	loadDosable,
	setAlternativeConcentration,
	setDosableStrengthStyle,
	setStandardConcentration
} from '#lib/server/formulary/dosable-components.ts';
import { parseItemStrengthStyle } from '#lib/medication/strength-style.ts';
import { resolveDosable } from '#lib/server/readable-keys.ts';
import type { Actions, PageServerLoad } from './$types';

const MISSING = 'That drug and route is not on this formulary.';

/** The dosable's id for a URL key: its slug ("Ampicillin-IV") or a legacy UUID. */
async function dosableId(key: string) {
	const scope = await defaultScope(prisma);
	const resolved = await resolveDosable(prisma, scope.id, key);
	if (!resolved) error(404, MISSING);
	return { scope, ...resolved };
}

export const load: PageServerLoad = async ({ params }) => {
	const { scope, id, slug } = await dosableId(params.id);
	// Old UUID links, and other casings, land on the readable URL.
	if (params.id !== slug) redirect(308, `/formulary/dosables/${encodeURIComponent(slug)}`);
	const dosable = await loadDosable(prisma, scope.id, id);
	if (!dosable) error(404, MISSING);
	return { scope: { id: scope.id, name: scope.name }, dosable };
};

export const actions: Actions = {
	/** Assign the standard vial concentration for this drug and route. */
	setStandard: async ({ params, request }) => {
		const { scope, id } = await dosableId(params.id);
		const form = await request.formData();
		const raw = String(form.get('mgPerMl') ?? '').trim();
		const mgPerMl = Number(raw);
		if (!raw || !Number.isFinite(mgPerMl) || mgPerMl <= 0)
			return fail(400, { standardError: 'Enter a concentration above 0 mg/mL.', mgPerMl: raw });
		const note = String(form.get('note') ?? '').slice(0, 500);
		if (!(await setStandardConcentration(prisma, scope.id, id, mgPerMl, note)))
			error(404, MISSING);
		return { standardSaved: true };
	},
	/** Go back to the concentration voted from labels. */
	clearStandard: async ({ params }) => {
		const { scope, id } = await dosableId(params.id);
		if (!(await setStandardConcentration(prisma, scope.id, id, null, null)))
			error(404, MISSING);
		return { standardSaved: true };
	},
	/** Allow a second vial concentration beside the standard. */
	setAlternative: async ({ params, request }) => {
		const { scope, id } = await dosableId(params.id);
		const form = await request.formData();
		const raw = String(form.get('mgPerMl') ?? '').trim();
		const mgPerMl = Number(raw);
		if (!raw || !Number.isFinite(mgPerMl) || mgPerMl <= 0)
			return fail(400, { alternativeError: 'Enter a concentration above 0 mg/mL.', mgPerMl: raw });
		const note = String(form.get('note') ?? '').slice(0, 500);
		if (!(await setAlternativeConcentration(prisma, scope.id, id, mgPerMl, note)))
			error(404, MISSING);
		return { alternativeSaved: true };
	},
	/** Set how strengths show in every item's name under this drug and route. */
	setStrengthStyle: async ({ params, request }) => {
		const { scope, id } = await dosableId(params.id);
		const form = await request.formData();
		const style = parseItemStrengthStyle(form.get('strengthStyle'));
		if (!(await setDosableStrengthStyle(prisma, scope.id, id, style))) error(404, MISSING);
		return { strengthStyleSaved: true };
	},
	/** Remove the alternative concentration. */
	clearAlternative: async ({ params }) => {
		const { scope, id } = await dosableId(params.id);
		if (!(await setAlternativeConcentration(prisma, scope.id, id, null, null)))
			error(404, MISSING);
		return { alternativeSaved: true };
	}
};
