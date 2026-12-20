import { fail } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope } from '#lib/server/formulary/membership.ts';
import { updateSettings } from '#lib/server/settings/store.ts';
import { DEFAULT_NAMING, parseNaming } from '#lib/compounds/compound-naming.ts';
import { refreshDraftNames } from '#lib/server/compounds/naming.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	/** Replace the compound naming rules and rename every draft compound to match. */
	saveNaming: async ({ request }) => {
		const form = await request.formData();
		const naming = parseNaming(
			form.get('reset') === 'true'
				? DEFAULT_NAMING
				: Object.fromEntries(
						['template', 'active', 'diluent', 'joiner', 'letterCase', 'untitled'].map((key) => [
							key,
							form.get(key)
						])
					)
		);
		if (!naming.template.includes('{actives}') && !naming.template.includes('{diluents}'))
			return fail(400, {
				section: 'naming',
				message: 'The name template needs {actives} or {diluents}.'
			});
		const scope = await defaultScope(prisma);
		await updateSettings((settings) => ({ ...settings, compoundNaming: naming }), null);
		await refreshDraftNames(prisma, scope.id, naming);
		return { section: 'naming', saved: true };
	},

};
