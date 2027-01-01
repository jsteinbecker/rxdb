import { breadcrumb } from '#lib/breadcrumb.ts';
import { error, fail, redirect } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope, loadedItems, localNamesOf } from '#lib/server/formulary/membership.ts';
import { formularyRows } from '#lib/server/formulary/read.ts';
import { packageTitle } from '#lib/catalog/package-title.ts';
import { applyStrengthStyles } from '#lib/medication/strength-style.ts';
import { parseSettings } from '#lib/formulary/settings.ts';
import {
	addComponent,
	CompoundError,
	deleteCompound,
	loadCompound,
	removeComponent,
	saveLines,
	setConstraint,
	setRoute,
	setSaved,
	setVialCounts,
	setVialPrep
} from '#lib/server/compounds/store.ts';
import { refreshCompoundName } from '#lib/server/compounds/naming.ts';
import {
	concentrationStandards,
	containerVolume,
	diluentStandards,
	packageConcentration,
	parseLinesPayload,
	type Role
} from '#lib/compounds/compound-builder.ts';
import { parseRational, serializeRational } from '#lib/medication/rational.ts';
import { vialContent } from '#lib/compounds/generic-components.ts';
import { componentsByItem, componentStandards } from '#lib/server/compounds/constituents.ts';
import { loadPackageSnapshots } from '#lib/server/catalog/snapshot-store.ts';
import { sameConsensusStep, vialPrepConsensus } from '#lib/compounds/vial-prep-consensus.ts';
import { resolveCompound } from '#lib/server/readable-keys.ts';
import { dosingConceptKey, isCombo, measuredIngredient } from '#lib/medication/dosing-measure.ts';
import { loadDosingMeasures } from '#lib/server/curation/dosing-measure-store.ts';
import type { AllowedItem } from '#lib/compounds/allowed.ts';
import type { Actions, PageServerLoad } from './$types';

const strings = (value: unknown) =>
	Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

/** Run a store call; a CompoundError becomes a notice, anything else is a real failure. */
async function run(work: () => Promise<unknown>, id?: string, key?: string) {
	try {
		await work();
		// Components changed: the name follows them.
		if (id) await refreshCompoundName(prisma, id);
	} catch (cause) {
		if (cause instanceof CompoundError) return fail(cause.status, { message: cause.message });
		throw cause;
	}
	// A rename moves the readable URL with it; send the page there.
	if (id && key) {
		const renamed = await prisma.compoundFormula.findUnique({
			where: { id },
			select: { slug: true }
		});
		if (renamed && renamed.slug !== key)
			redirect(303, `/compounds/${encodeURIComponent(renamed.slug)}`);
	}
}

/** The compound, its formulary rows, and the vial preparation consensus for each active item. */
async function analyze(scopeId: string, id: string, settings: unknown) {
	let compound;
	try {
		compound = await loadCompound(prisma, scopeId, id);
	} catch (cause) {
		if (cause instanceof CompoundError) error(cause.status, cause.message);
		throw cause;
	}
	const rows = await formularyRows(
		prisma,
		scopeId,
		localNamesOf(await loadedItems(prisma, scopeId))
	);
	const byPackage = new Map(rows.map((row) => [row.packageId, row]));
	const styles = parseSettings(settings).strengthStyles;
	const shownTitle = (row: (typeof rows)[number]) => applyStrengthStyles(packageTitle(row), styles);
	// Every package the formulary item admits may be pulled to make this
	// compound, so preparation is analyzed across all of them, not just the one picked.
	const activeItems = [
		...new Set(
			compound.lines.flatMap((line) =>
				line.role === 'active'
					? line.packageIds.flatMap((packageId) => {
							const item = byPackage.get(packageId)?.formularyItemId;
							return item ? [item] : [];
						})
					: []
			)
		)
	];
	const allowed = rows.filter((row) => activeItems.includes(row.formularyItemId));
	const snapshots = await loadPackageSnapshots(
		prisma,
		allowed.map((row) => row.ndc),
		{ withoutLabel: true }
	);
	const vialPrep = activeItems.map((itemId) => {
		const members = allowed.filter((row) => row.formularyItemId === itemId);
		const lines = compound.lines.filter((line) =>
			line.packageIds.some((packageId) => byPackage.get(packageId)?.formularyItemId === itemId)
		);
		const consensus = vialPrepConsensus(
			members.map((row) => {
				const item = snapshots.get(row.ndc)?.item;
				return {
					packageId: row.packageId,
					ndc: row.ndc,
					title: shownTitle(row),
					isDryFill: item ? item.isDryFill : null,
					reconstitution: item?.reconstitution ?? []
				};
			}),
			// The route picks between label steps that differ by route.
			compound.route
		);
		const adopted = lines.find((line) => line.vialPrep)?.vialPrep ?? null;
		const steps = consensus.status === 'not-needed' ? [] : consensus.steps;
		return {
			itemId,
			item: members[0].formularyItem,
			slotIds: lines.map((line) => line.slotId),
			consensus,
			adopted,
			// Labels re-read since adoption may no longer agree on the stored step.
			adoptedCurrent: adopted ? steps.some((step) => sameConsensusStep(step, adopted.step)) : null
		};
	});
	const components = await componentsByItem(prisma, scopeId, compound.route);
	// Only packages the builder can show: on a line, or a candidate of this route.
	const onLines = new Set(compound.lines.flatMap((line) => line.packageIds));
	const doseIngredients = await comboDosing(
		rows.filter((row) => onLines.has(row.packageId) || components.has(row.formularyItemId))
	);
	return { compound, rows, byPackage, shownTitle, vialPrep, components, doseIngredients };
}

type Row = Awaited<ReturnType<typeof formularyRows>>[number];

/**
 * The ingredient lines each package is dosed by. A combination product with a
 * dosing measure (set on its drug + route page) is dosed by that one measured
 * line, so its vial content and labeled concentration count; any other
 * package keeps its own ingredients.
 */
async function comboDosing(rows: Row[]) {
	const combos = rows.filter((row) => isCombo(row));
	const snapshots = await loadPackageSnapshots(
		prisma,
		combos.map((row) => row.ndc),
		{ withoutLabel: true }
	);
	const sources = new Map(
		combos.map((row) => [
			row.packageId,
			{ ...snapshots.get(row.ndc)?.item, ingredients: row.ingredients }
		])
	);
	const measures = await loadDosingMeasures(
		[...sources.values()].flatMap((source) => dosingConceptKey(source) ?? [])
	);
	return (row: Row) => {
		const source = sources.get(row.packageId);
		if (!source) return row.ingredients;
		const key = dosingConceptKey(source);
		const measured = key ? measuredIngredient(source, measures.get(key) ?? null) : null;
		return measured ? [measured] : row.ingredients;
	};
}

/** The compound's id for a URL key: its slug ("amp-1-g-50-ml") or a legacy UUID. */
async function compoundKey(key: string) {
	const scope = await defaultScope(prisma);
	const resolved = await resolveCompound(prisma, scope.id, key);
	if (!resolved) error(404, 'That compound does not exist.');
	return { scope, ...resolved };
}

export const load: PageServerLoad = async ({ params }) => {
	const { scope, id, slug } = await compoundKey(params.id);
	// Old UUID links land on the readable URL.
	if (params.id !== slug) redirect(308, `/compounds/${encodeURIComponent(slug)}`);
	const { compound, rows, byPackage, shownTitle, vialPrep, components, doseIngredients } =
		await analyze(scope.id, id, scope.settings);
	const title = (packageId: string) => {
		const row = byPackage.get(packageId);
		return row ? shownTitle(row) : 'Package no longer on the formulary';
	};
	const itemName = (itemId: string | null) =>
		rows.find((row) => row.formularyItemId === itemId)?.formularyItem ?? null;
	/** A line is named for its drug and route ("Ampicillin IV"), with its pinned item when it has one. */
	const lineLabel = (line: (typeof compound.lines)[number]) => {
		if (!line.component) return title(line.packageIds[0] ?? '');
		const item = itemName(line.formularyItemId);
		return item ? `${line.component.label} · ${item}` : line.component.label;
	};
	/** The formulary items of a line's component, each with its live packages, to pin the line to. */
	const pinOptions = (componentId: string | undefined) => {
		if (!componentId) return [];
		const items = new Map<string, AllowedItem>();
		for (const row of rows) {
			if (components.get(row.formularyItemId)?.id !== componentId) continue;
			const item = items.get(row.formularyItemId) ?? {
				id: row.formularyItemId,
				name: row.formularyItem,
				packages: []
			};
			item.packages.push({
				id: row.packageId,
				ndc: row.ndc,
				title: shownTitle(row),
				labeler: row.labeler ?? null
			});
			items.set(row.formularyItemId, item);
		}
		return [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
	};
	const vialsOf = (packageIds: string[]) =>
		packageIds.flatMap((packageId) => {
			const row = byPackage.get(packageId);
			const content = row ? vialContent(doseIngredients(row)) : null;
			return row && content
				? [
						{
							packageId,
							ndc: row.ndc,
							title: shownTitle(row),
							amount: serializeRational(content.amount),
							unit: content.unit
						}
					]
				: [];
		});
	const standardsById = await componentStandards(prisma, scope.id, [
		...new Set(compound.lines.flatMap((line) => (line.component ? [line.component.id] : [])))
	]);
	/**
	 * Values the formulary already holds for a line: an active line's standard,
	 * alternative and labeled concentrations; a diluent's bag volume (its
	 * preferred package's).
	 */
	const standardsOf = (line: (typeof compound.lines)[number]) => {
		const row = byPackage.get(line.packageIds[0] ?? '');
		if (line.role === 'diluent') return diluentStandards(containerVolume(row?.description));
		const set = line.component ? standardsById.get(line.component.id) : undefined;
		const label = row ? packageConcentration(doseIngredients(row)) : null;
		return concentrationStandards({
			doseUnit: line.doseUnit,
			standardMgPerMl: set?.standardMgPerMl ?? null,
			standardNote: set?.standardNote ?? null,
			alternativeMgPerMl: set?.alternativeMgPerMl ?? null,
			alternativeNote: set?.alternativeNote ?? null,
			labelConc: label && label.doseUnit === line.doseUnit ? label.conc : null
		});
	};
	return {
		breadcrumb: breadcrumb(compound.name),
		vialPrep,
		scope: { id: scope.id, name: scope.name },
		compound: {
			...compound,
			lines: compound.lines.map((line) => ({
				...line,
				label: lineLabel(line),
				vials: vialsOf(line.packageIds),
				standards: standardsOf(line).map((entry) => ({
					...entry,
					value: serializeRational(entry.value)
				})),
				pinOptions: pinOptions(line.component?.id)
			}))
		},
		// Only packages under a drug + route of the compound's route can be added.
		candidates: rows.flatMap((row) => {
			const component = components.get(row.formularyItemId);
			if (!component) return [];
			const label = packageConcentration(doseIngredients(row));
			// A new line starts at the drug + route's standard concentration when one is set.
			const standard =
				(label?.doseUnit ?? 'mg') === 'mg'
					? concentrationStandards({
							doseUnit: 'mg',
							standardMgPerMl: component.standardMgPerMl,
							alternativeMgPerMl: null,
							labelConc: null
						})[0]
					: undefined;
			const found = standard ? { conc: standard.value, doseUnit: 'mg' } : label;
			const content = vialContent(doseIngredients(row));
			return {
				componentId: component.id,
				component: component.name,
				vial: content ? serializeRational(content.amount) : null,
				vialUnit: content?.unit ?? null,
				packageId: row.packageId,
				itemId: row.formularyItemId,
				item: row.formularyItem,
				rank: row.preferenceRank,
				ndc: row.ndc,
				title: shownTitle(row),
				conc: found ? serializeRational(found.conc) : null,
				doseUnit: found?.doseUnit ?? null
			};
		}),
		/** Formulary packages with no drug + route for the compound's route; they cannot be added. */
		unplaced: compound.route ? rows.filter((row) => !components.has(row.formularyItemId)).length : 0
	};
};

export const actions: Actions = {
	add: async ({ params, request }) => {
		const data = await request.formData();
		let picked: {
			dosableComponentId?: unknown;
			formularyItemId?: unknown;
			packageIds?: unknown;
			conc?: unknown;
			doseUnit?: unknown;
		} = {};
		try {
			picked = JSON.parse(String(data.get('candidate')));
		} catch {
			return fail(400, { message: 'Choose a drug to add.' });
		}
		const role: Role = data.get('role') === 'diluent' ? 'diluent' : 'active';
		const conc = parseRational(picked.conc);
		const { scope, id } = await compoundKey(params.id);
		return run(
			() =>
				addComponent(prisma, scope.id, id, {
					dosableComponentId:
						typeof picked.dosableComponentId === 'string' ? picked.dosableComponentId : '',
					formularyItemId:
						typeof picked.formularyItemId === 'string' && picked.formularyItemId
							? picked.formularyItemId
							: null,
					packageIds: strings(picked.packageIds),
					role,
					conc: conc && conc.n > 0 ? conc : null,
					doseUnit: typeof picked.doseUnit === 'string' && picked.doseUnit ? picked.doseUnit : 'mg'
				}),
			id,
			params.id
		);
	},
	pin: async ({ params, request }) => {
		const data = await request.formData();
		const itemId = String(data.get('formularyItemId') ?? '');
		const reason = String(data.get('reason') ?? '');
		const { scope, id } = await compoundKey(params.id);
		return run(
			() =>
				setConstraint(prisma, scope.id, id, String(data.get('slotId') ?? ''), {
					formularyItemId: itemId || null,
					packageIds: data.getAll('packageId').map(String),
					reason: reason || null
				}),
			id,
			params.id
		);
	},
	saveLines: async ({ params, request }) => {
		const payload = parseLinesPayload((await request.formData()).get('payload'));
		if ('error' in payload) return fail(400, { message: payload.error });
		const { scope, id } = await compoundKey(params.id);
		return run(() => saveLines(prisma, scope.id, id, payload), id, params.id);
	},
	remove: async ({ params, request }) => {
		const slotId = (await request.formData()).get('slotId');
		const { scope, id } = await compoundKey(params.id);
		return run(
			() => removeComponent(prisma, scope.id, id, typeof slotId === 'string' ? slotId : ''),
			id,
			params.id
		);
	},
	setSaved: async ({ params, request }) => {
		const saved = (await request.formData()).get('saved') === 'true';
		const { scope, id } = await compoundKey(params.id);
		return run(() => setSaved(prisma, scope.id, id, saved));
	},
	setRoute: async ({ params, request }) => {
		const route = (await request.formData()).get('route');
		const { scope, id } = await compoundKey(params.id);
		return run(() => setRoute(prisma, scope.id, id, route));
	},
	adoptVialPrep: async ({ params, request }) => {
		const data = await request.formData();
		const itemId = String(data.get('itemId') ?? '');
		const index = Number(data.get('step'));
		const { scope, id } = await compoundKey(params.id);
		const { compound, vialPrep } = await analyze(scope.id, id, scope.settings);
		if (!compound.route)
			return fail(409, { message: 'Choose a route before adopting a vial preparation step.' });
		const entry = vialPrep.find((candidate) => candidate.itemId === itemId);
		if (!entry) return fail(404, { message: 'That component no longer exists.' });
		const result = entry.consensus;
		// Recomputed here: only a step the labels agree on now can be adopted.
		const step = result.status === 'not-needed' ? undefined : result.steps[index];
		if (!step || result.status === 'not-needed')
			return fail(409, {
				message: 'The labels no longer agree on that step. Reload and try again.'
			});
		return run(() =>
			setVialPrep(prisma, scope.id, id, entry.slotIds, {
				step,
				ndcs: result.voters.map((pkg) => pkg.ndc),
				adoptedAt: new Date().toISOString()
			})
		);
	},
	setVials: async ({ params, request }) => {
		const data = await request.formData();
		let picks: unknown = [];
		try {
			picks = JSON.parse(String(data.get('picks') ?? '[]'));
		} catch {
			return fail(400, { message: 'Could not read the vial combination.' });
		}
		if (!Array.isArray(picks))
			return fail(400, { message: 'Could not read the vial combination.' });
		const { scope, id } = await compoundKey(params.id);
		return run(() =>
			setVialCounts(
				prisma,
				scope.id,
				id,
				String(data.get('slotId') ?? ''),
				picks.map((pick) => ({
					packageId: String(pick?.packageId ?? ''),
					count: Number(pick?.count)
				}))
			)
		);
	},
	clearVialPrep: async ({ params, request }) => {
		const slotIds = (await request.formData()).getAll('slotId').map(String);
		const { scope, id } = await compoundKey(params.id);
		return run(() => setVialPrep(prisma, scope.id, id, slotIds, null));
	},
	delete: async ({ params }) => {
		const { scope, id } = await compoundKey(params.id);
		const failed = await run(() => deleteCompound(prisma, scope.id, id));
		if (failed) return failed;
		redirect(303, '/compounds');
	}
};
