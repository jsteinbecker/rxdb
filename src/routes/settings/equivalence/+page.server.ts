import { fail } from '@sveltejs/kit';
import { updateSettings } from '#lib/server/settings/store.ts';
import { parseEquivalenceGroups, validTemplate } from '#lib/formulary/equivalence.ts';
import { loadFacets } from '../facets.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { scope } = await parent();
	return { facets: loadFacets(scope.id) };
};

export const actions: Actions = {
	/** Add or replace an equivalence group; `index` names the one replaced. */
	saveGroup: async ({ request }) => {
		const form = await request.formData();
		let parsed: unknown;
		try {
			parsed = JSON.parse(String(form.get('group') ?? ''));
		} catch {
			return fail(400, { section: 'groups', message: 'The group could not be read.' });
		}
		const [group] = parseEquivalenceGroups([parsed]);
		if (!group) return fail(400, { section: 'groups', message: 'A group needs a display name.' });
		if (!group.members.length)
			return fail(400, { section: 'groups', message: 'Add at least one value to merge.' });
		const rawIndex = form.get('index');
		if (!validTemplate(group.display, group.members))
			return fail(400, {
				section: 'groups',
				message: 'Match the wildcard count in every pattern and the output.'
			});
		// A new group sends no index; Number(null) would be 0 and overwrite the first group.
		const index = rawIndex === null || rawIndex === '' ? NaN : Number(rawIndex);
		return updateSettings(
			(settings) => {
				const groups = [...settings.equivalenceGroups];
				if (Number.isInteger(index) && index >= 0 && index < groups.length) groups[index] = group;
				else groups.push(group);
				return { ...settings, equivalenceGroups: groups };
			},
			{ section: 'groups', savedGroup: group.display }
		);
	},

	/** Add several new groups at once, e.g. every suggestion accepted in one go. */
	saveGroups: async ({ request }) => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(String((await request.formData()).get('groups') ?? ''));
		} catch {
			return fail(400, { section: 'groups', message: 'The groups could not be read.' });
		}
		const added = parseEquivalenceGroups(parsed).filter((group) => group.members.length);
		if (!added.length) return fail(400, { section: 'groups', message: 'No groups to add.' });
		return updateSettings(
			(settings) => ({ ...settings, equivalenceGroups: [...settings.equivalenceGroups, ...added] }),
			{ section: 'groups', savedGroup: `${added.length} groups` }
		);
	},

	deleteGroup: async ({ request }) => {
		const index = Number((await request.formData()).get('index'));
		return updateSettings(
			(settings) => ({
				...settings,
				equivalenceGroups: settings.equivalenceGroups.filter((_, at) => at !== index)
			}),
			{ section: 'groups' }
		);
	}
};
