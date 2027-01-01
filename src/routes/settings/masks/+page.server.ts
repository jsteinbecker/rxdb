import { fail } from '@sveltejs/kit';
import { updateSettings } from '#lib/server/settings/store.ts';
import { parseImportMask } from '#lib/formulary/import-masks.ts';
import { loadFacets } from '../facets.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { scope } = await parent();
	return { facets: loadFacets(scope.id) };
};

export const actions: Actions = {
	/** Add an import mask, or save an edited one in place (matched by id). Posted as JSON in `mask`. */
	saveMask: async ({ request }) => {
		let raw: unknown;
		try {
			raw = JSON.parse(String((await request.formData()).get('mask') ?? ''));
		} catch {
			raw = null;
		}
		const mask = parseImportMask(raw);
		if (!mask)
			return fail(400, {
				section: 'importMasks',
				message: 'Name the mask and give it at least one complete condition.'
			});
		return updateSettings(
			(settings) => ({
				...settings,
				importMasks: settings.importMasks.some((other) => other.id === mask.id)
					? settings.importMasks.map((other) => (other.id === mask.id ? mask : other))
					: [...settings.importMasks, mask]
			}),
			{ section: 'importMasks' }
		);
	},

	/** Turn one mask on or off without deleting it. */
	toggleMask: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const enabled = form.get('enabled') === 'true';
		return updateSettings(
			(settings) => ({
				...settings,
				importMasks: settings.importMasks.map((mask) =>
					mask.id === id ? { ...mask, enabled } : mask
				)
			}),
			{ section: 'importMasks' }
		);
	},

	deleteMask: async ({ request }) => {
		const id = String((await request.formData()).get('id') ?? '');
		return updateSettings(
			(settings) => ({
				...settings,
				importMasks: settings.importMasks.filter((mask) => mask.id !== id)
			}),
			{ section: 'importMasks' }
		);
	}
};
