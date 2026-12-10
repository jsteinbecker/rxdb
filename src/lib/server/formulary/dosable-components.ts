/**
 * Reads for the dosable components pages: every drug + route of a formulary
 * ("Ampicillin IV"), and one with its formulary items, their NDC packages, and
 * the compounds whose lines draw from it.
 *
 * @module
 */
import { type ItemStrengthStyle, parseItemStrengthStyle } from '../../medication/strength-style';
import type { PrismaClient } from '../../../generated/client';
import { componentLabel } from '../compounds/constituents';
import { formularyRows } from './read';
import { localNamesOf, loadedItems } from './membership';
import { packageTitle } from '../../catalog/package-title';
import { ingredientLabel } from '../../formulary/hierarchy';
import { loadPackageSnapshots } from '../catalog/snapshot-store';
import { loadDosingMeasures } from '../curation/dosing-measure-store';
import {
	dosingConceptKey,
	isCombo,
	type DosingMeasureSource
} from '../../medication/dosing-measure';
import { standardConcentration, FLAG_TEXT } from '../../compounds/standard-concentration';
import { dilutionCrossCheck } from '../../compounds/dilution-crosscheck';
import type { ProseReconstitution } from '../../labels/dry-fill-volume';

export interface DosableSummary {
	id: string;
	/** Readable URL key ("Ampicillin-IV"); link to `/formulary/dosables/{slug}`. */
	slug: string;
	label: string;
	route: string;
	/** Ingredient names in the component's order. */
	ingredients: string[];
	items: number;
	compounds: number;
	source: string;
	retired: boolean;
}

/** Every dosable component of a scope, live ones first, then by name and route. */
export async function listDosables(db: PrismaClient, scopeId: string): Promise<DosableSummary[]> {
	const rows = await db.dosableComponent.findMany({
		where: { scopeId },
		select: {
			id: true,
			slug: true,
			displayName: true,
			nameOverride: true,
			route: true,
			source: true,
			retiredAt: true,
			ingredients: {
				orderBy: { ordinal: 'asc' },
				select: { ingredient: { select: { name: true } } }
			},
			_count: { select: { items: { where: { retiredAt: null } } } },
			formulaSlots: { select: { formulaId: true } }
		}
	});
	return rows
		.map((row) => ({
			id: row.id,
			slug: row.slug,
			label: componentLabel(row),
			route: row.route,
			ingredients: row.ingredients.map((entry) => ingredientLabel(entry.ingredient.name)),
			items: row._count.items,
			compounds: new Set(row.formulaSlots.map((slot) => slot.formulaId)).size,
			source: row.source,
			retired: row.retiredAt !== null
		}))
		.sort((a, b) => Number(a.retired) - Number(b.retired) || a.label.localeCompare(b.label));
}

type CompoundUse = {
	id: string;
	slug: string;
	name: string;
	status: string;
	/** Each line of the compound that draws from the component, with how far it is pinned. */
	lines: {
		role: string;
		pinnedItem: string | null;
		ndcSubset: number | null;
		reason: string | null;
	}[];
};

/** One dosable component in a scope, or null when there is none with that id. */
export async function loadDosable(db: PrismaClient, scopeId: string, id: string) {
	const row = await db.dosableComponent.findFirst({
		where: { id, scopeId },
		select: {
			id: true,
			slug: true,
			displayName: true,
			nameOverride: true,
			route: true,
			source: true,
			retiredAt: true,
			standardMgPerMl: true,
			standardNote: true,
			standardSetAt: true,
			alternativeMgPerMl: true,
			alternativeNote: true,
			alternativeSetAt: true,
			strengthStyle: true,
			ingredients: {
				orderBy: { ordinal: 'asc' },
				select: { ingredient: { select: { name: true } } }
			},
			items: {
				select: {
					formularyItemId: true,
					source: true,
					retiredAt: true,
					formularyItem: { select: { displayName: true, slug: true, strengthStyle: true } }
				}
			},
			formulaSlots: {
				orderBy: { ordinal: 'asc' },
				select: {
					role: true,
					formularyItem: { select: { displayName: true } },
					packageRestriction: { select: { reason: true, _count: { select: { packages: true } } } },
					formula: { select: { id: true, slug: true, name: true, status: true } }
				}
			}
		}
	});
	if (!row) return null;

	// The formulary's own rows give each package its NDC and shown title.
	const rows = await formularyRows(db, scopeId, localNamesOf(await loadedItems(db, scopeId)));
	const itemIds = new Set(row.items.map((item) => item.formularyItemId));
	const packagesOf = new Map<
		string,
		{ packageId: string; ndc: string; title: string; labeler: string | null }[]
	>();
	for (const entry of rows) {
		if (!itemIds.has(entry.formularyItemId)) continue;
		const list = packagesOf.get(entry.formularyItemId) ?? [];
		list.push({
			packageId: entry.packageId,
			ndc: entry.ndc,
			title: packageTitle(entry),
			labeler: entry.labeler ?? null
		});
		packagesOf.set(entry.formularyItemId, list);
	}
	const shownName = new Map(rows.map((entry) => [entry.formularyItemId, entry.formularyItem]));

	const compounds = new Map<string, CompoundUse>();
	for (const slot of row.formulaSlots) {
		const compound: CompoundUse = compounds.get(slot.formula.id) ?? { ...slot.formula, lines: [] };
		compound.lines.push({
			role: slot.role,
			pinnedItem: slot.formularyItem?.displayName ?? null,
			ndcSubset: slot.packageRestriction?._count.packages ?? null,
			reason: slot.packageRestriction?.reason ?? null
		});
		compounds.set(slot.formula.id, compound);
	}

	// The standard reconstituted concentration, from every linked item's labels.
	const live = row.items.filter((item) => item.retiredAt === null);
	const snapshots = await loadPackageSnapshots(
		db,
		live.flatMap((item) => (packagesOf.get(item.formularyItemId) ?? []).map((pkg) => pkg.ndc))
	);
	const concentrationInputs = live.map((item) => ({
		itemId: item.formularyItemId,
		packages: (packagesOf.get(item.formularyItemId) ?? []).map((pkg) => {
			const snapshot = snapshots.get(pkg.ndc)?.item;
			return {
				packageId: pkg.packageId,
				ndc: pkg.ndc,
				title: pkg.title,
				isDryFill: snapshot ? snapshot.isDryFill : null,
				reconstitution: snapshot?.reconstitution ?? []
			};
		})
	}));
	const combination = row.ingredients.length > 1;
	const dosing = combination ? await comboDosingConcepts(db, concentrationInputs, snapshots) : [];
	const concentration = standardConcentration(row.route, concentrationInputs, combination);
	// Do the vial sizes' diluent volumes point at one concentration at all?
	const crossCheck = dilutionCrossCheck(row.route, concentrationInputs, combination);
	const concentrationOf = new Map(concentration.items.map((item) => [item.itemId, item]));

	return {
		id: row.id,
		slug: row.slug,
		label: componentLabel(row),
		concentration: { status: concentration.status, mgPerMl: concentration.mgPerMl },
		crossCheck,
		/** How strengths show in every item's name here; null follows the formulary's rules. */
		strengthStyle: parseItemStrengthStyle(row.strengthStyle),
		/** Live items that override that style with their own. */
		strengthOverrides: row.items
			.filter((link) => !link.retiredAt)
			.flatMap((link) => {
				const own = parseItemStrengthStyle(link.formularyItem.strengthStyle);
				return own && own !== parseItemStrengthStyle(row.strengthStyle)
					? [{ name: link.formularyItem.displayName, slug: link.formularyItem.slug, style: own }]
					: [];
			}),
		/** The concentration a person assigned; wins over the label vote when set. */
		assigned:
			row.standardMgPerMl === null
				? null
				: {
						mgPerMl: Number(row.standardMgPerMl),
						note: row.standardNote,
						setAt: row.standardSetAt?.toISOString() ?? null
					},
		/** A second concentration a person allows beside the standard, or null. */
		alternative:
			row.alternativeMgPerMl === null
				? null
				: {
						mgPerMl: Number(row.alternativeMgPerMl),
						note: row.alternativeNote,
						setAt: row.alternativeSetAt?.toISOString() ?? null
					},
		/** Values worth offering as the standard: the vote, the cross-check, and each label value. */
		suggestions: suggestedConcentrations(
			concentration,
			crossCheck,
			otherRouteConcentrations(row.route, concentrationInputs)
		),
		route: row.route,
		ingredients: row.ingredients.map((entry) => ingredientLabel(entry.ingredient.name)),
		source: row.source,
		retired: row.retiredAt !== null,
		formularyItems: row.items
			.map((item) => ({
				id: item.formularyItemId,
				slug: item.formularyItem.slug,
				name: shownName.get(item.formularyItemId) ?? item.formularyItem.displayName,
				source: item.source,
				retired: item.retiredAt !== null,
				concentration: concentrationOf.has(item.formularyItemId)
					? {
							...concentrationOf.get(item.formularyItemId)!,
							notes: concentrationOf.get(item.formularyItemId)!.flags.map((flag) => FLAG_TEXT[flag])
						}
					: null,
				packages: packagesOf.get(item.formularyItemId) ?? []
			}))
			.sort((a, b) => Number(a.retired) - Number(b.retired) || a.name.localeCompare(b.name)),
		compoundList: [...compounds.values()].sort((a, b) => a.name.localeCompare(b.name)),
		/** For a combination: each SCD concept under it and how it is dosed. */
		dosing
	};
}

/**
 * The SCD concepts a combination drug + route's packages fall under, each with
 * its dosing measure: the sum of its ingredients, or one ingredient (pip/tazo
 * by piperacillin). `ndc` is one package of the concept, for the save action.
 */
async function comboDosingConcepts(
	db: PrismaClient,
	inputs: { packages: { ndc: string; title: string }[] }[],
	snapshots: Awaited<ReturnType<typeof loadPackageSnapshots>>
) {
	const concepts = new Map<
		string,
		{ key: string; ndc: string; name: string; packages: number; source: DosingMeasureSource }
	>();
	for (const pkg of inputs.flatMap((input) => input.packages)) {
		const item = snapshots.get(pkg.ndc)?.item;
		if (!item || !isCombo(item)) continue;
		const key = dosingConceptKey(item);
		if (!key) continue;
		const known = concepts.get(key);
		if (known) {
			known.packages++;
			continue;
		}
		concepts.set(key, {
			key,
			ndc: pkg.ndc,
			name: item.details?.rxnav?.conceptName ?? pkg.title,
			packages: 1,
			// Only what the dosing form reads, not the whole label.
			source: {
				ingredients: item.ingredients,
				details: {
					rxnav: item.details?.rxnav
						? { rxcui: item.details.rxnav.rxcui, conceptName: item.details.rxnav.conceptName }
						: null,
					spl: item.details?.spl ? { ingredients: item.details.spl.ingredients } : null
				}
			}
		});
	}
	const measures = await loadDosingMeasures([...concepts.keys()], db);
	return [...concepts.values()]
		.map((concept) => ({ ...concept, measure: measures.get(concept.key) ?? null }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

interface Suggestion {
	mgPerMl: number;
	/** Why it is offered: "Label vote", "Cross-check", or how many NDCs state it. */
	source: string;
}

/** Candidate standards for the picker, one per value (within 1%), best evidence first. */
/**
 * Concentrations labels state for this drug's other routes, most NDCs first.
 * A standard is often shared across routes: ampicillin's labels state 250
 * mg/mL only for IM, and pharmacies make IV vials up to the same strength.
 */
function otherRouteConcentrations(
	route: string,
	inputs: readonly {
		packages: readonly { ndc: string; reconstitution: readonly ProseReconstitution[] }[];
	}[]
): { mgPerMl: number; route: string; ndcs: number }[] {
	const found = new Map<string, { mgPerMl: number; route: string; ndcs: Set<string> }>();
	for (const input of inputs)
		for (const pkg of input.packages)
			for (const row of pkg.reconstitution) {
				if (row.bottle) continue;
				for (const other of row.routes ?? []) {
					if (other === route) continue;
					for (const c of row.concentrations) {
						const key = `${other}|${c.mgPerMl}`;
						const entry = found.get(key) ?? { mgPerMl: c.mgPerMl, route: other, ndcs: new Set() };
						entry.ndcs.add(pkg.ndc);
						found.set(key, entry);
					}
				}
			}
	return [...found.values()]
		.map((entry) => ({ mgPerMl: entry.mgPerMl, route: entry.route, ndcs: entry.ndcs.size }))
		.sort((a, b) => b.ndcs - a.ndcs);
}

function suggestedConcentrations(
	vote: ReturnType<typeof standardConcentration>,
	crossCheck: ReturnType<typeof dilutionCrossCheck>,
	otherRoutes: ReturnType<typeof otherRouteConcentrations> = []
): Suggestion[] {
	const out: Suggestion[] = [];
	const add = (mgPerMl: number | null | undefined, source: string) => {
		if (mgPerMl == null || !(mgPerMl > 0)) return;
		if (out.some((entry) => Math.abs(entry.mgPerMl - mgPerMl) / entry.mgPerMl < 0.01)) return;
		out.push({ mgPerMl, source });
	};
	add(vote.mgPerMl, 'Most labels');
	add(crossCheck?.mgPerMl, 'Cross-check across vial sizes');
	const stated = new Map<number, Set<string>>();
	for (const item of vote.items)
		for (const option of item.options) {
			if (option.computed) continue;
			const ndcs = stated.get(option.mgPerMl) ?? new Set<string>();
			option.ndcs.forEach((ndc) => ndcs.add(ndc));
			stated.set(option.mgPerMl, ndcs);
		}
	[...stated.entries()]
		.sort((a, b) => b[1].size - a[1].size)
		.forEach(([mgPerMl, ndcs]) =>
			add(mgPerMl, `Stated on ${ndcs.size} NDC${ndcs.size === 1 ? '' : 's'}`)
		);
	for (const other of otherRoutes)
		add(
			other.mgPerMl,
			`Stated for ${other.route} on ${other.ndcs} NDC${other.ndcs === 1 ? '' : 's'}`
		);
	return out;
}

/**
 * Assign (or with null, clear) the standard vial concentration of a drug and route.
 * Returns false when the component is not in the scope.
 */
export async function setStandardConcentration(
	db: PrismaClient,
	scopeId: string,
	id: string,
	mgPerMl: number | null,
	note: string | null
): Promise<boolean> {
	if (mgPerMl !== null && !(Number.isFinite(mgPerMl) && mgPerMl > 0))
		throw new RangeError('The concentration must be a positive number of mg/mL.');
	const { count } = await db.dosableComponent.updateMany({
		where: { id, scopeId },
		data:
			mgPerMl === null
				? { standardMgPerMl: null, standardNote: null, standardSetAt: null }
				: {
						standardMgPerMl: mgPerMl,
						standardNote: note?.trim() || null,
						standardSetAt: new Date()
					}
	});
	return count > 0;
}

/**
 * Set (or with null, clear) how strengths show in the names of every item under a drug and
 * route. Items that carry their own style keep it. Returns false when the component is not
 * in the scope.
 */
export async function setDosableStrengthStyle(
	db: PrismaClient,
	scopeId: string,
	id: string,
	style: ItemStrengthStyle | null
): Promise<boolean> {
	const { count } = await db.dosableComponent.updateMany({
		where: { id, scopeId },
		data: { strengthStyle: style }
	});
	return count > 0;
}

/**
 * Assign (or with null, clear) the alternative vial concentration of a drug and route.
 * Returns false when the component is not in the scope.
 */
export async function setAlternativeConcentration(
	db: PrismaClient,
	scopeId: string,
	id: string,
	mgPerMl: number | null,
	note: string | null
): Promise<boolean> {
	if (mgPerMl !== null && !(Number.isFinite(mgPerMl) && mgPerMl > 0))
		throw new RangeError('The concentration must be a positive number of mg/mL.');
	const { count } = await db.dosableComponent.updateMany({
		where: { id, scopeId },
		data:
			mgPerMl === null
				? { alternativeMgPerMl: null, alternativeNote: null, alternativeSetAt: null }
				: {
						alternativeMgPerMl: mgPerMl,
						alternativeNote: note?.trim() || null,
						alternativeSetAt: new Date()
					}
	});
	return count > 0;
}
