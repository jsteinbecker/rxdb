import { fail } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope } from '#lib/server/formulary/membership.ts';
import { updateSettings } from '#lib/server/settings/store.ts';
import { parseSettings, type FormularySettings } from '#lib/formulary/settings.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	/** Save the builder's hierarchy as a named view, replacing one with the same name. */
	saveView: async ({ request }) => {
		const form = await request.formData();
		const name = String(form.get('viewName') ?? '').trim();
		if (!name) return fail(400, { section: 'views', message: 'Give the view a name.' });
		if (name.length > 80)
			return fail(400, { section: 'views', message: 'Keep the view name under 80 characters.' });
		const levels = String(form.get('levels') ?? '')
			.split(',')
			.filter(Boolean);
		// The view being edited, if any; saving under a new name renames it.
		const original = String(form.get('originalName') ?? '');
		const { views: existing } = parseSettings((await defaultScope(prisma)).settings);
		if (name !== original && existing.some((view) => view.name === name))
			return fail(400, {
				section: 'views',
				message: `A view named “${name}” already exists — pick another name.`
			});
		return updateViews(
			(settings) => {
				const index = settings.views.findIndex((view) => view.name === original);
				const views = [...settings.views];
				if (index === -1) views.push({ name, levels });
				else views[index] = { name, levels };
				const defaultView =
					settings.defaultView === original && index !== -1
						? name
						: (settings.defaultView ?? name);
				return { ...settings, views, defaultView };
			},
			name
		);
	},

	deleteView: async ({ request }) => {
		const form = await request.formData();
		const name = String(form.get('originalName') || form.get('viewName') || '');
		return updateViews((settings) => {
			const views = settings.views.filter((view) => view.name !== name);
			const defaultView =
				settings.defaultView === name ? (views[0]?.name ?? null) : settings.defaultView;
			return { ...settings, views, defaultView };
		});
	},

	defaultView: async ({ request }) => {
		const form = await request.formData();
		const name = String(form.get('originalName') || form.get('viewName') || '');
		return updateViews((settings) => ({ ...settings, defaultView: name }));
	},

};

const updateViews = (
	change: (settings: FormularySettings) => FormularySettings,
	savedView?: string
) => updateSettings(change, { section: 'views' as const, savedView });
