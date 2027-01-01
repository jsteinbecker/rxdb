import { breadcrumb } from '#lib/breadcrumb.ts';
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
import { loadPackageSnapshots } from '#lib/server/catalog/snapshot-store.ts';
import {
	clearDosingMeasure,
	saveDosingMeasure
} from '#lib/server/curation/dosing-measure-store.ts';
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
	return {
		scope: { id: scope.id, name: scope.name },
		dosable,
		breadcrumb: breadcrumb(dosable.label)
	};
};

/**
 * The package a dosing-measure form names, only when it is one of this
 * combination's concepts; its snapshot is what the measure is checked against.
 */
async function dosingPackage(key: string, form: FormData) {
	const { scope, id } = await dosableId(key);
	const ndc = String(form.get('ndc') ?? '');
	const dosable = await loadDosable(prisma, scope.id, id);
	if (!dosable) error(404, MISSING);
	if (!dosable.dosing.some((concept) => concept.ndc === ndc)) return { ndc, item: null };
	const item = (await loadPackageSnapshots(prisma, [ndc])).get(ndc)?.item ?? null;
	return { ndc, item };
}

export const actions: Actions = {
	/** Dose a combination's SCD concept by the sum of its ingredients or by one of them. */
	setDosingMeasure: async ({ params, request }) => {
		const form = await request.formData();
		const { ndc, item } = await dosingPackage(params.id, form);
		if (!item)
			return fail(404, {
				dosingNdc: ndc,
				dosingError: 'That product is not under this drug and route.'
			});
		try {
			await saveDosingMeasure(
				item,
				String(form.get('mode') ?? ''),
				String(form.get('ingredient') ?? '') || null,
				form.getAll('ingredients').map(String)
			);
		} catch (cause) {
			return fail(400, { dosingNdc: ndc, dosingError: (cause as Error).message });
		}
		return { dosingSaved: true };
	},
	/** Forget a concept's dosing measure; the builder then can't dose it from the label. */
	clearDosingMeasure: async ({ params, request }) => {
		const form = await request.formData();
		const { ndc, item } = await dosingPackage(params.id, form);
		if (!item)
			return fail(404, {
				dosingNdc: ndc,
				dosingError: 'That product is not under this drug and route.'
			});
		await clearDosingMeasure(item);
		return { dosingSaved: true };
	},
	/** Assign the standard vial concentration for this drug and route. */
	setStandard: async ({ params, request }) => {
		const { scope, id } = await dosableId(params.id);
		const form = await request.formData();
		const raw = String(form.get('mgPerMl') ?? '').trim();
		const mgPerMl = Number(raw);
		if (!raw || !Number.isFinite(mgPerMl) || mgPerMl <= 0)
			return fail(400, { standardError: 'Enter a concentration above 0 mg/mL.', mgPerMl: raw });
		const note = String(form.get('note') ?? '').slice(0, 500);
		if (!(await setStandardConcentration(prisma, scope.id, id, mgPerMl, note))) error(404, MISSING);
		return { standardSaved: true };
	},
	/** Go back to the concentration voted from labels. */
	clearStandard: async ({ params }) => {
		const { scope, id } = await dosableId(params.id);
		if (!(await setStandardConcentration(prisma, scope.id, id, null, null))) error(404, MISSING);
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
		if (!(await setAlternativeConcentration(prisma, scope.id, id, null, null))) error(404, MISSING);
		return { alternativeSaved: true };
	}
};
