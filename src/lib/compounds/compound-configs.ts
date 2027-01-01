/**
 * Vial configurations for a compound line: for every way its dose can be
 * pulled from stock (see `vialCombinations`), how those vials are prepared —
 * the reconstitution step that fits each vial size, the concentration it
 * gives, and how much is drawn from each — so the builder can show every
 * configuration's preparation side by side instead of only the one in use.
 *
 * Also the builder's "fill what can be filled" rule: a line given a dose or a
 * volume but no concentration takes the formulary's standard concentration.
 *
 * @module
 */
import { type Rational, toNumber } from '../medication/rational';
import { applyEdit, type Line, type Standard } from './compound-builder';
import type { Combination } from './generic-components';
import type { ConsensusStep } from './vial-prep-consensus';

const MG_PER: Record<string, number> = { mg: 1, g: 1000, mcg: 0.001 };

/** An amount in `unit` as mg, or null when the unit is not a mass. */
export function toMg(amount: Rational, unit: string): number | null {
	const factor = MG_PER[unit];
	return factor === undefined ? null : toNumber(amount) * factor;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.01 * Math.max(a, b);

/**
 * The reconstitution step for a vial holding `vialMg`: the step naming that
 * vial mass, else the only step when it names none. Null when no step fits.
 */
export function stepForVial(
	vialMg: number | null,
	steps: readonly ConsensusStep[]
): ConsensusStep | null {
	if (vialMg !== null) {
		const exact = steps.find((step) => step.vialMassMg !== null && near(step.vialMassMg, vialMg));
		if (exact) return exact;
	}
	const unsized = steps.filter((step) => step.vialMassMg === null);
	return unsized.length === 1 && steps.length === 1 ? unsized[0] : null;
}

export interface PickPrep {
	packageId: string;
	count: number;
	/** Per-vial content, in the line's dose unit. */
	amount: Rational;
	/** The step that reconstitutes this vial; null for a ready-to-use or unread vial. */
	step: ConsensusStep | null;
	/** mg/mL after reconstitution: the label's, else vial mass ÷ diluent (approximate). */
	mgPerMl: number | null;
	/** Whether `mgPerMl` was estimated from mass ÷ diluent, ignoring powder volume. */
	approximate: boolean;
	/** Dose drawn from these vials, in mg. */
	drawnMg: number | null;
	/** mL drawn from these vials. */
	drawnMl: number | null;
}

export interface ConfigPrep {
	picks: PickPrep[];
	/** mL drawn in all; null when any pick's concentration is unknown. */
	drawnMl: number | null;
	/** Vials the configuration pulls. */
	vials: number;
	/** Whether any vial lacks a reconstitution step. */
	missingStep: boolean;
}

/**
 * How one configuration is prepared. The dose is drawn from the largest vials
 * first, each used up before the next, so only the last pick is partly drawn.
 */
export function configPrep(
	combination: Combination,
	dose: Rational,
	doseUnit: string,
	steps: readonly ConsensusStep[]
): ConfigPrep {
	let left = toMg(dose, doseUnit);
	const ordered = [...combination.picks].sort((a, b) => toNumber(b.amount) - toNumber(a.amount));
	const picks = ordered.map((pick): PickPrep => {
		const vialMg = toMg(pick.amount, doseUnit);
		const step = stepForVial(vialMg, steps);
		const stated = step?.concentrationMgPerMl ?? null;
		const estimated =
			stated === null && step && vialMg !== null && step.diluentMl > 0
				? vialMg / step.diluentMl
				: null;
		const mgPerMl = stated ?? estimated;
		let drawnMg: number | null = null;
		if (left !== null && vialMg !== null) {
			drawnMg = Math.min(left, vialMg * pick.count);
			left -= drawnMg;
		}
		return {
			packageId: pick.packageId,
			count: pick.count,
			amount: pick.amount,
			step,
			mgPerMl,
			approximate: stated === null && estimated !== null,
			drawnMg,
			drawnMl: drawnMg !== null && mgPerMl ? drawnMg / mgPerMl : null
		};
	});
	const volumes = picks.map((pick) => pick.drawnMl);
	return {
		picks,
		drawnMl: volumes.every((value) => value !== null)
			? volumes.reduce<number>((sum, value) => sum + (value ?? 0), 0)
			: null,
		vials: combination.vials,
		missingStep: picks.some((pick) => !pick.step)
	};
}

/**
 * The line with its concentration filled from the first concentration
 * standard, when it has a dose or a volume but no concentration yet; null when
 * there is nothing to fill (diluent, concentration already set, no standard)
 * or the fill cannot be held exactly.
 */
export function fillFromStandards(line: Line, standards: readonly Standard[]): Line | null {
	if (line.role !== 'active' || line.conc || (!line.dose && !line.volume)) return null;
	const standard = standards.find((entry) => entry.field === 'conc');
	return standard ? applyEdit(line, 'conc', standard.value) : null;
}

// Display-only preparation inputs. Adding these to the formula's volume
// would count the same fluid again when the prepared dose is withdrawn.
export function reconLines(
	result: import('./vial-prep-consensus').VialPrepConsensus,
	adopted?: ConsensusStep | null
) {
	if (result.status === 'not-needed') return [];
	if (result.status !== 'consensus') {
		return result.voters.length || result.missing.some((pkg) => pkg.isDryFill)
			? ['Check package instructions · no complete label consensus']
			: [];
	}
	const options = adopted ? [adopted] : result.steps;
	return [
		...new Set(
			options.map((step) =>
				[
					step.routes.join('/'),
					step.vialMassMg == null ? '' : step.vialMassMg + ' mg',
					step.diluents.join(' or ') || 'Fluid unspecified',
					step.diluentMl + ' mL per ' + (step.bottleMl ? step.bottleMl + ' mL bottle' : 'vial'),
					step.concentrationMgPerMl == null ? '' : step.concentrationMgPerMl + ' mg/mL'
				]
					.filter(Boolean)
					.join(' · ')
			)
		)
	];
}
