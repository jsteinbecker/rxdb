import { fail } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { clearFormulary, defaultScope, loadedItems } from '#lib/server/formulary/membership.ts';
import { parseSettings, type FormularySettings } from '#lib/formulary/settings.ts';
import { formularyRows } from '#lib/server/formulary/read.ts';
import { DIMENSIONS, dimensionValues } from '#lib/formulary/hierarchy.ts';
import { parseEquivalenceGroups } from '#lib/formulary/equivalence.ts';
import { formContext, parseStrengthStyleRule, ruleKey } from '#lib/medication/strength-style.ts';
import { DEFAULT_NAMING, parseNaming } from '#lib/compounds/compound-naming.ts';
import { refreshDraftNames } from '#lib/server/compounds/naming.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const scope = await defaultScope(prisma);
	// Building every formulary row takes seconds; only two sections need it, so
	// they stream in and the rest of the page renders at once.
	const facets = formularyRows(prisma, scope.id).then((rows) => ({
		/** Each dimension's current values, for building equivalence groups. */
		dimensionValues: Object.fromEntries(
			DIMENSIONS.map((dimension) => [dimension.key, dimensionValues(rows, dimension.key)])
		),
		/** Each distinct product's stored strengths, so a strength rule previews what it changes. */
		strengthSamples: strengthSamples(rows)
	}));
	return {
		scope: { id: scope.id, name: scope.name },
		settings: parseSettings(scope.settings),
		itemCount: (await loadedItems(prisma, scope.id)).length,
		facets
	};
};

function strengthSamples(rows: Awaited<ReturnType<typeof formularyRows>>) {
	const byKey = new Map<string, { ingredients: { name: string; strength: string | null }[]; form: string }>();
	for (const row of rows) {
		const ingredients = row.ingredients.filter((item) => item.strength);
		if (!ingredients.length) continue;
		const sample = {
			ingredients: ingredients.map(({ name, strength }) => ({ name, strength })),
			form: formContext(row.displayTitle, row.doseForm, row.routes)
		};
		byKey.set(JSON.stringify(sample), sample);
	}
	return [...byKey.values()];
};

export const actions: Actions = {
	save: async ({ request }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		if (!name) return fail(400, { section: 'save', message: 'The formulary needs a name.' });
		if (name.length > 120)
			return fail(400, { section: 'save', message: 'Keep the name under 120 characters.' });
		const scope = await defaultScope(prisma);
		const current = parseSettings(scope.settings);
		const settings = parseSettings({
			// Edited elsewhere (the formulary page, the views section); carry them over.
			comboDoseDisplay: current.comboDoseDisplay,
			equivalenceGroups: current.equivalenceGroups,
			strengthStyles: current.strengthStyles,
			compoundNaming: current.compoundNaming,
			views: current.views,
			defaultView: current.defaultView,
			defaultLevels: current.defaultLevels,
			expandDepth: form.get('expandDepth'),
			singleExpand: form.get('singleExpand') === 'on',
			confirmRemove: form.get('confirmRemove') === 'on',
			uniformImprintSize: form.get('uniformImprintSize') === 'on'
		});
		await prisma.scope.update({ where: { id: scope.id }, data: { name, settings } });
		return { section: 'save', saved: true };
	},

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
	},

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

	clear: async ({ request }) => {
		const scope = await defaultScope(prisma);
		const typed = String((await request.formData()).get('confirmName') ?? '').trim();
		if (typed !== scope.name)
			return fail(400, {
				section: 'clear',
				message: `Type the formulary name exactly ("${scope.name}") to confirm.`
			});
		return { section: 'clear', cleared: await clearFormulary(prisma, scope.id) };
	}
};

async function updateSettings<T>(
	change: (settings: FormularySettings) => FormularySettings,
	result: T
) {
	const scope = await defaultScope(prisma);
	const settings = parseSettings(change(parseSettings(scope.settings)));
	await prisma.scope.update({ where: { id: scope.id }, data: { settings } });
	return result;
}

const updateViews = (
	change: (settings: FormularySettings) => FormularySettings,
	savedView?: string
) => updateSettings(change, { section: 'views' as const, savedView });
