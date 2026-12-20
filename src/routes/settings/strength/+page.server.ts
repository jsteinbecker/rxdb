import { fail } from '@sveltejs/kit';
import { updateSettings } from '#lib/server/settings/store.ts';
import { parseStrengthStyleRule, ruleKey } from '#lib/medication/strength-style.ts';
import { loadFacets } from '../facets.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { scope } = await parent();
	return { facets: loadFacets(scope.id) };
};

export const actions: Actions = {
	/**
	 * Add a strength display rule, or save an edited one in its place. A rule with
	 * the same ingredient, companions and dose form is replaced.
	 */
	saveStrengthStyle: async ({ request }) => {
		const form = await request.formData();
		const rule = parseStrengthStyleRule({
			ingredient: form.get('ingredient'),
			withIngredients: form.getAll('withIngredients'),
			doseForm: form.get('doseForm'),
			style: form.get('style')
		});
		if (!rule)
			return fail(400, { section: 'strengthStyles', message: 'Name an ingredient and a style.' });
		const original = String(form.get('originalKey') ?? '');
		return updateSettings(
			(settings) => {
				const kept = settings.strengthStyles.filter((other) => ruleKey(other) !== ruleKey(rule));
				const at = kept.findIndex((other) => ruleKey(other) === original);
				return {
					...settings,
					strengthStyles:
						at >= 0 ? kept.map((other, index) => (index === at ? rule : other)) : [...kept, rule]
				};
			},
			{ section: 'strengthStyles' }
		);
	},

	deleteStrengthStyle: async ({ request }) => {
		const key = String((await request.formData()).get('key') ?? '');
		return updateSettings(
			(settings) => ({
				...settings,
				strengthStyles: settings.strengthStyles.filter((rule) => ruleKey(rule) !== key)
			}),
			{ section: 'strengthStyles' }
		);
	},

};
