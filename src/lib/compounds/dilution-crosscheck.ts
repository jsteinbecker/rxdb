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
	| 'consistent'
	| 'proportional'
	| 'size-dependent'
	| 'conflict'
	| 'insufficient';

export interface RatioGroup {
	/** mL of diluent per gram of powder. */
	mlPerG: number;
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

function checkItem(input: ItemInput, route: string, combination: boolean) {
	const ratios: RatioGroup[] = [];
	const displacements: number[] = [];
	for (const pkg of input.packages) {
		if (pkg.isDryFill === false) continue;
		for (const row of stepsFor(pkg.reconstitution, route)) {
			if (!row.vialMassMg || !row.diluentMl) continue;
			const mlPerG = row.diluentMl / (row.vialMassMg / 1000);
			let group = ratios.find((g) => sameRatio(g.mlPerG, mlPerG));
			if (!group) ratios.push((group = { mlPerG, vialMassesMg: [], ndcs: [] }));
			if (!group.vialMassesMg.includes(row.vialMassMg)) group.vialMassesMg.push(row.vialMassMg);
			if (!group.ndcs.includes(pkg.ndc)) group.ndcs.push(pkg.ndc);
			const perG = finalPerGram(row, combination);
			if (perG !== null) displacements.push(perG - mlPerG);
		}
	}
	ratios.sort((a, b) => b.ndcs.length - a.ndcs.length);
	for (const g of ratios) g.mlPerG = round(g.mlPerG, 2);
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
	const raw = items
		.map((input) => ({ input, ...checkItem(input, route, combination) }))
		.filter((entry) => entry.ratios.length);
	const notes: string[] = [];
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

	const base = { items: out, displacementMlPerG: displacement === null ? null : round(displacement, 2) };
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
		if (!distinct.some((r) => sameRatio(r, item.ratios[0].mlPerG))) distinct.push(item.ratios[0].mlPerG);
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
