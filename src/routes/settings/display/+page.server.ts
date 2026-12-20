import { updateSettings } from '#lib/server/settings/store.ts';
import { parseSettings } from '#lib/formulary/settings.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	/** How the formulary tree opens and expands. */
	save: async ({ request }) => {
		const form = await request.formData();
		return updateSettings(
			(settings) =>
				parseSettings({
					...settings,
					expandDepth: form.get('expandDepth'),
					singleExpand: form.get('singleExpand') === 'on'
				}),
			{ saved: true }
		);
	}
};
