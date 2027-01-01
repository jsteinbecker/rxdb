/**
 * Cross-checks the reconstitution steps of a dosable component's items to see
 * whether they point at one underlying vial concentration.
 *
 * The standard-concentration vote (`standard-concentration.ts`) compares the
 * concentrations each label gives or implies. When most labels state no
 * concentration, those values are computed from diluent volume alone, which
 * ignores powder displacement, so a vote between them can neither confirm nor
 * reject a shared concentration. This check looks at the instructions instead:
 *
 * - **Diluent per gram.** For powder of one drug, the volume the powder adds
 *   scales with its mass (d mL per g). A step adding r mL of diluent per gram
 *   therefore yields 1000 / (r + d) mg/mL. Two vial sizes with the same r give
 *   the same concentration whatever d is; two different r values cannot.
 * - **Displacement.** A step that also gives a concentration or final volume
 *   lets d be measured: d = final/g − r. Measurements that agree let the check
 *   predict the concentration of steps that state none.
 * - **Rounding.** Labels print diluent volumes to 0.1 mL, so one underlying
 *   ratio can print as 3.4 mL for 1 g and 6.6 mL for 2 g (3.4 vs 3.3 mL/g).
 *   Ratios are reconciled into one, shown with an extra figure (3.35 mL/g),
 *   when the printed volumes could round from a shared ratio, or when the
 *   steps state the same final volume per gram and agreeing displacements
 *   (the label aims both vials at one concentration). Genuinely different
 *   instructions satisfy neither test and stay apart.
 *
 * Verdicts:
 * - `consistent`: one diluent-per-gram ratio across items and a known
 *   concentration (stated, or predicted from an agreed displacement).
 * - `proportional`: one ratio across items, so every vial size ends at the same
 *   concentration, but no label pins its value; diluent-only gives an upper bound.
 * - `size-dependent`: items use different ratios, so their concentrations
 *   genuinely differ. No single vial concentration may be extrapolated.
 * - `conflict`: labels for the same item disagree, or displacement estimates
 *   disagree, so the data contradicts itself.
 * - `insufficient`: too few usable steps to compare.
 *
 * It never picks a value when sources disagree. Pure and offline.
 *
 * @module
 */
import type { ProseReconstitution } from '../labels/dry-fill-volume';
import type { ItemInput } from './standard-concentration';

export type CrossCheckVerdict =
	'consistent' | 'proportional' | 'size-dependent' | 'conflict' | 'insufficient';

export interface RatioGroup {
	/** mL of diluent per gram of powder (reconciled, so it may carry an extra figure). */
	mlPerG: number;
	/** Distinct per-gram ratios the labels print, when rounding was reconciled into `mlPerG`. */
	statedMlPerG: number[];
	/** Distinct vial contents (mg) using it. */
	vialMassesMg: number[];
	ndcs: string[];
}

export interface ItemCrossCheck {
	itemId: string;
	/** Diluent-per-gram ratios this item's labels use, most NDCs first. */
	ratios: RatioGroup[];
	/** Displacement estimates (mL/g) from steps that give a concentration or final volume. */
	displacements: number[];
	/** Concentration this item's main ratio yields, when it can be worked out. */
	predictedMgPerMl: number | null;
	/** Upper bound from diluent alone (no displacement). */
	upperBoundMgPerMl: number | null;
	/** The item's labels use more than one ratio. */
	internalConflict: boolean;
}

export interface DilutionCrossCheck {
	verdict: CrossCheckVerdict;
	/** The shared concentration; only set for `consistent`. */
	mgPerMl: number | null;
	/** Agreed displacement in mL/g, when measured. */
	displacementMlPerG: number | null;
	items: ItemCrossCheck[];
	/** Plain-language reasons, for the page. */
	notes: string[];
}

/** Ratios within 2% are one ratio (labels round volumes to 0.1 mL). */
const RATIO_TOLERANCE = 0.02;
/** Displacement estimates within 0.1 mL/g, or 15%, agree. */
const DISPLACEMENT_TOLERANCE = 0.1;
const sameRatio = (a: number, b: number) => Math.abs(a - b) <= RATIO_TOLERANCE * Math.max(a, b);
const sameDisplacement = (a: number, b: number) =>
	Math.abs(a - b) <= Math.max(DISPLACEMENT_TOLERANCE, 0.15 * Math.max(Math.abs(a), Math.abs(b)));
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

/** Half the last printed unit of a volume, at most 0.05 mL (labels print to 0.1 mL). */
function halfUnit(ml: number): number {
	const decimals = (String(ml).split('.')[1] ?? '').length;
	return Math.min(0.05, 0.5 * 10 ** -decimals);
}

interface Step {
	/** Printed diluent per gram. */
	mlPerG: number;
	/** Per-gram ratios that round to the printed volume. */
	low: number;
	high: number;
	/** Final volume per gram the step states, if any. */
	finalPerG: number | null;
}

/** Two steps describe one ratio that only rounding separates. */
function reconcilable(a: Step, b: Step): boolean {
	if (sameRatio(a.mlPerG, b.mlPerG)) return true;
	if (a.low <= b.high && b.low <= a.high) return true;
	return (
		a.finalPerG !== null &&
		b.finalPerG !== null &&
		Math.abs(a.finalPerG - b.finalPerG) <= 0.01 * Math.max(a.finalPerG, b.finalPerG) &&
		sameDisplacement(a.finalPerG - a.mlPerG, b.finalPerG - b.mlPerG) &&
		Math.abs(a.mlPerG - b.mlPerG) <= 0.05 * Math.max(a.mlPerG, b.mlPerG) // never more than 5% apart
	);
}

/**
 * Maps each printed ratio to its reconciled ratio. Steps join a cluster when
 * reconcilable with every member; a cluster's value is the mean of its distinct
 * printed ratios, to 2 decimals.
 */
function reconcileRatios(steps: Step[]): Map<number, { value: number; stated: number[] }> {
	const clusters: Step[][] = [];
	for (const step of steps) {
		// Join only a cluster every member of which reconciles with the step, so a
		// chain of pairwise matches can't pull far-apart ratios together.
		const home = clusters.find((c) => c.every((m) => reconcilable(m, step)));
		if (home) home.push(step);
		else clusters.push([step]);
	}
	const out = new Map<number, { value: number; stated: number[] }>();
	for (const cluster of clusters) {
		const stated: number[] = [];
		for (const s of cluster) {
			const r = round(s.mlPerG, 2);
			if (!stated.some((x) => sameRatio(x, r))) stated.push(r);
		}
		const value = round(stated.reduce((a, b) => a + b, 0) / stated.length, 2);
		for (const s of cluster)
			out.set(s.mlPerG, { value, stated: stated.length > 1 ? stated.sort((a, b) => b - a) : [] });
	}
	return out;
}

function stepsFor(rows: readonly ProseReconstitution[], route: string) {
	const usable = rows.filter((row) => (route === 'PO' ? true : !row.bottle));
	const routed = usable.filter((row) => row.routes?.includes(route as never));
	return routed.length ? routed : usable.filter((row) => !row.routes?.length);
}

/** Final volume per gram a step states, directly or through its concentration. */
function finalPerGram(row: ProseReconstitution, combination: boolean): number | null {
	const grams = row.vialMassMg! / 1000;
	const stated = combination
		? row.concentrations.find((c) => c.name)
		: row.concentrations.length === 1
			? row.concentrations[0]
			: null;
	if (stated) return 1000 / stated.mgPerMl;
	if (row.finalVolumeMl && !row.withdrawn) return row.finalVolumeMl / grams;
	return null;
}

/** Usable steps of an item, with the NDC and vial content each came from. */
function itemSteps(input: ItemInput, route: string, combination: boolean) {
	const steps: (Step & { ndc: string; vialMassMg: number })[] = [];
	for (const pkg of input.packages) {
		if (pkg.isDryFill === false) continue;
		for (const row of stepsFor(pkg.reconstitution, route)) {
			if (!row.vialMassMg || !row.diluentMl) continue;
			const grams = row.vialMassMg / 1000;
			const h = halfUnit(row.diluentMl);
			steps.push({
				ndc: pkg.ndc,
				vialMassMg: row.vialMassMg,
				mlPerG: row.diluentMl / grams,
				low: (row.diluentMl - h) / grams,
				high: (row.diluentMl + h) / grams,
				finalPerG: finalPerGram(row, combination)
			});
		}
	}
	return steps;
}

function checkItem(
	steps: ReturnType<typeof itemSteps>,
	reconciled: Map<number, { value: number; stated: number[] }>
) {
	const ratios: RatioGroup[] = [];
	const displacements: number[] = [];
	for (const step of steps) {
		const { value, stated } = reconciled.get(step.mlPerG)!;
		let group = ratios.find((g) => g.mlPerG === value);
		if (!group)
			ratios.push((group = { mlPerG: value, statedMlPerG: stated, vialMassesMg: [], ndcs: [] }));
		if (!group.vialMassesMg.includes(step.vialMassMg)) group.vialMassesMg.push(step.vialMassMg);
		if (!group.ndcs.includes(step.ndc)) group.ndcs.push(step.ndc);
		if (step.finalPerG !== null) displacements.push(step.finalPerG - value);
	}
	ratios.sort((a, b) => b.ndcs.length - a.ndcs.length);
	return { ratios, displacements };
}

/** Agreed value of a set of estimates, or null when they disagree or are absent. */
function agreed(values: number[]): number | null {
	if (!values.length) return null;
	const mean = values.reduce((a, b) => a + b, 0) / values.length;
	return values.every((v) => sameDisplacement(v, mean)) ? mean : null;
}

export function dilutionCrossCheck(
	route: string,
	items: readonly ItemInput[],
	combination = false
): DilutionCrossCheck {
	const perItem = items.map((input) => ({ input, steps: itemSteps(input, route, combination) }));
	const reconciled = reconcileRatios(perItem.flatMap((entry) => entry.steps));
	const raw = perItem
		.map(({ input, steps }) => ({ input, ...checkItem(steps, reconciled) }))
		.filter((entry) => entry.ratios.length);
	const notes: string[] = [];
	const roundingNotes = new Set<string>();
	for (const { value, stated } of reconciled.values())
		if (stated.length)
			roundingNotes.add(
				`Labels print ${stated.map((r) => `${r} mL/g`).join(' and ')}, which is one ${value} mL/g ratio rounded to 0.1 mL; treated as ${value} mL/g.`
			);
	notes.push(...roundingNotes);
	const allDisplacements = raw.flatMap((entry) => entry.displacements);
	const displacement = agreed(allDisplacements);
	const displacementConflict = allDisplacements.length > 0 && displacement === null;

	const out: ItemCrossCheck[] = raw.map(({ input, ratios, displacements }) => {
		const main = ratios[0].mlPerG;
		return {
			itemId: input.itemId,
			ratios,
			displacements: displacements.map((d) => round(d, 2)),
			predictedMgPerMl: displacement === null ? null : round(1000 / (main + displacement)),
			upperBoundMgPerMl: round(1000 / main),
			internalConflict: ratios.length > 1
		};
	});

	const base = {
		items: out,
		displacementMlPerG: displacement === null ? null : round(displacement, 2)
	};
	if (out.length < 1 || (out.length < 2 && !out[0].internalConflict && displacement === null)) {
		notes.push('Too few items give a diluent volume and vial content to compare.');
		return { verdict: 'insufficient', mgPerMl: null, notes, ...base };
	}

	const conflicted = out.filter((item) => item.internalConflict);
	for (const item of conflicted) {
		// Several items (e.g. vial sizes) can share the same label disagreement; say it once.
		const note = `Labels for one item give different diluent volumes per gram (${item.ratios.map((r) => `${r.mlPerG} mL/g`).join(', ')}).`;
		if (!notes.includes(note)) notes.push(note);
	}
	if (displacementConflict)
		notes.push(
			`Labels that state a final concentration imply different powder displacements (${[...new Set(allDisplacements.map((d) => round(d, 2)))].join(', ')} mL/g).`
		);
	if (conflicted.length || displacementConflict)
		return { verdict: 'conflict', mgPerMl: null, notes, ...base };

	const distinct: number[] = [];
	for (const item of out)
		if (!distinct.some((r) => sameRatio(r, item.ratios[0].mlPerG)))
			distinct.push(item.ratios[0].mlPerG);
	if (distinct.length > 1) {
		notes.push(
			`Vial sizes are made up with different diluent per gram (${distinct.map((r) => `${r} mL/g`).join(', ')}), so they end at different concentrations. No single vial concentration applies.`
		);
		return { verdict: 'size-dependent', mgPerMl: null, notes, ...base };
	}
	if (displacement !== null) {
		const value = round(1000 / (distinct[0] + displacement));
		notes.push(
			`Every vial size uses ${distinct[0]} mL of diluent per gram, and labels that state a result agree on ${round(displacement, 2)} mL/g displacement, giving ${value} mg/mL.`
		);
		return { verdict: 'consistent', mgPerMl: value, notes, ...base };
	}
	notes.push(
		`Every vial size uses ${distinct[0]} mL of diluent per gram, so all end at the same concentration, but no label states it. It is below ${round(1000 / distinct[0])} mg/mL by the powder's displacement.`
	);
	return { verdict: 'proportional', mgPerMl: null, notes, ...base };
}
