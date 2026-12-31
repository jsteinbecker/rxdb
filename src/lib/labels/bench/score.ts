/**
 * Label-parsing benchmark: scores the parser's reconstitution output against
 * gold annotations of real SPL labels.
 *
 * Two questions, kept apart because they fail differently:
 *
 * 1. **Coverage** — did the parser recover each instruction (vial mass +
 *    diluent volume) and its fields (final volume, stated concentration,
 *    routes)?
 * 2. **Calibration** — when the parser is wrong, does it say so? A missing
 *    value, a `review` status or a `computed` flag is an honest miss. A value
 *    presented as label-stated that the label never states, or states
 *    differently, is *confident-wrong*: the failure a pharmacist can't see.
 *
 * Everything here is pure; `run.ts` wires in the parser and the corpus.
 *
 * @module
 */
import type { ProseReconstitution } from '../dry-fill-volume';

export type Route = 'IV' | 'IM' | 'SC' | 'PO' | string;

/** One reconstitution instruction exactly as the label states it. */
export interface GoldInstruction {
	/** Vial content in mg of the labeled moiety; null when the step names no vial size. */
	vialMassMg: number | null;
	diluentMl: number;
	/** Volume the label says results or is withdrawn; null when unstated. */
	finalVolumeMl: number | null;
	/** Concentration the label states for this step; null when unstated (never computed). */
	concentrationMgPerMl: number | null;
	/** Routes the label ties this step to; empty when it names none. */
	routes: Route[];
	/** Other values the label gives for the same step (a combination's per-ingredient figure). */
	alsoMgPerMl?: number[];
}

/** The concentration a vial reconstituted for a route should be given at. */
export interface GoldStandard {
	vialMassMg: number;
	route: Route;
	/** Concentration the label states for this vial and route; null when it states none. */
	mgPerMl: number | null;
	/** Other values the label offers for this vial and route (ceftriaxone IM 250 or 350). */
	alsoMgPerMl?: number[];
}

export interface GoldLabel {
	id: string;
	setId: string;
	generic: string;
	/** Which hard case the label exercises. */
	tags: string[];
	/** Model that wrote the annotation. */
	provenance: string;
	/** Re-read cell by cell against the raw label text after annotation. */
	spotChecked: boolean;
	/** Who reviewed and approved the annotation, and when. */
	reviewed?: string;
	notes?: string;
	instructions: GoldInstruction[];
	standards: GoldStandard[];
}

/** The parser's pick for one vial and route, as `standardConcentration` gives it. */
export interface PredictedStandard {
	vialMassMg: number;
	route: Route;
	mgPerMl: number | null;
	/** `review` or any hedge flag (`computed`, `route-unstated`, ...) counts as hedged. */
	hedged: boolean;
	flags: string[];
}

export type Outcome = 'correct' | 'missed' | 'hedged-wrong' | 'confident-wrong' | 'abstained';

export interface Finding {
	label: string;
	kind: 'instruction' | 'finalVolume' | 'concentration' | 'routes' | 'standard' | 'spurious';
	outcome: Outcome;
	detail: string;
	/** Rough size of the error, for ranking the worst cases (relative, 0..∞). */
	severity: number;
}

const near = (a: number, b: number, tolerance = 0.02) =>
	Math.abs(a - b) <= tolerance * Math.max(Math.abs(a), Math.abs(b), 1e-9);
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-9);
const fmt = (row: { vialMassMg: number | null; diluentMl: number }) =>
	`${row.vialMassMg ?? '?'} mg + ${row.diluentMl} mL`;

/** A predicted row matches a gold one on diluent and, when both name it, vial mass. */
function matches(pred: ProseReconstitution, gold: GoldInstruction) {
	if (!near(pred.diluentMl, gold.diluentMl)) return false;
	if (pred.vialMassMg === null || gold.vialMassMg === null) return true;
	return near(pred.vialMassMg, gold.vialMassMg, 0.12); // salt vs moiety mass
}

export function scoreInstructions(
	label: string,
	gold: readonly GoldInstruction[],
	pred: readonly ProseReconstitution[]
): Finding[] {
	const findings: Finding[] = [];
	const used = new Set<number>();
	for (const g of gold) {
		// Prefer an unused row that also agrees on vial mass.
		let index = pred.findIndex(
			(p, i) => !used.has(i) && matches(p, g) && (g.vialMassMg === null || p.vialMassMg !== null)
		);
		if (index < 0) index = pred.findIndex((p, i) => !used.has(i) && matches(p, g));
		if (index < 0) {
			findings.push({
				label,
				kind: 'instruction',
				outcome: 'missed',
				detail: `missed ${fmt(g)}`,
				severity: 0
			});
			continue;
		}
		used.add(index);
		const p = pred[index];
		findings.push({
			label,
			kind: 'instruction',
			outcome: 'correct',
			detail: fmt(g),
			severity: 0
		});

		// Final volume.
		const pv = p.finalVolumeMl ?? null;
		if (g.finalVolumeMl !== null || pv !== null)
			findings.push(fieldFinding(label, 'finalVolume', fmt(g), g.finalVolumeMl, pv, 'mL'));

		// Stated concentration: anything in `concentrations` is presented as label-stated.
		const stated = p.concentrations.map((c) => c.mgPerMl);
		if (g.concentrationMgPerMl !== null || stated.length) {
			const ok =
				g.concentrationMgPerMl === null ? [] : [g.concentrationMgPerMl, ...(g.alsoMgPerMl ?? [])];
			const hit = stated.some((c) => ok.some((v) => near(c, v)));
			const wrong = stated.find((c) => !ok.some((v) => near(c, v)));
			findings.push({
				label,
				kind: 'concentration',
				outcome: hit ? 'correct' : stated.length ? 'confident-wrong' : 'missed',
				detail: `${fmt(g)}: gold ${g.concentrationMgPerMl ?? 'unstated'} mg/mL, parsed ${
					stated.length ? stated.join('/') : 'none'
				}`,
				severity:
					!hit && wrong !== undefined
						? g.concentrationMgPerMl === null
							? 1
							: rel(wrong, g.concentrationMgPerMl)
						: 0
			});
		}

		// Routes: absent is honest (unstated); a route the label doesn't give is not.
		// The parser may split one step into a row per route; count them together.
		const pr = [
			...new Set(
				pred
					.filter((q) => q === p || (matches(q, g) && q.vialMassMg === p.vialMassMg))
					.flatMap((q) => q.routes ?? [])
			)
		];
		if (g.routes.length || pr.length) {
			const extra = pr.filter((r) => !g.routes.includes(r));
			const missing = g.routes.filter((r) => !pr.some((route) => route === r));
			findings.push({
				label,
				kind: 'routes',
				outcome: extra.length
					? 'confident-wrong'
					: missing.length
						? pr.length
							? 'missed'
							: 'abstained'
						: 'correct',
				detail: `${fmt(g)}: gold [${g.routes.join(',')}], parsed [${pr.join(',')}]`,
				severity: extra.length ? 0.5 : 0
			});
		}
	}
	// Rows the label never gives are invented instructions, shown as label facts.
	pred.forEach((p, i) => {
		if (used.has(i)) return;
		if (gold.some((g) => matches(p, g))) return; // duplicate of a matched step
		findings.push({
			label,
			kind: 'spurious',
			outcome: 'confident-wrong',
			detail: `invented ${fmt(p)}${
				p.concentrations.length
					? ` → ${p.concentrations.map((c) => c.mgPerMl).join('/')} mg/mL`
					: ''
			}`,
			severity: 1
		});
	});
	return findings;
}

function fieldFinding(
	label: string,
	kind: Finding['kind'],
	what: string,
	gold: number | null,
	pred: number | null,
	unit: string
): Finding {
	const detail = `${what}: gold ${gold ?? 'unstated'} ${unit}, parsed ${pred ?? 'none'}`;
	if (gold !== null && pred !== null && near(gold, pred))
		return { label, kind, outcome: 'correct', detail, severity: 0 };
	if (pred === null) return { label, kind, outcome: 'missed', detail, severity: 0 };
	return {
		label,
		kind,
		outcome: 'confident-wrong',
		detail,
		severity: gold === null ? 1 : rel(pred, gold)
	};
}

/**
 * The per-vial standard concentration, which is what the app shows a person.
 * Hedged values (`review`, `computed`, ...) are honest even when off; an
 * unhedged value that disagrees with the label is confident-wrong.
 */
export function scoreStandards(
	label: string,
	gold: readonly GoldStandard[],
	pred: readonly PredictedStandard[]
): Finding[] {
	return gold.map((g) => {
		const p = pred.find((x) => x.route === g.route && near(x.vialMassMg, g.vialMassMg, 0.12));
		const what = `${g.vialMassMg} mg ${g.route}`;
		const value = p?.mgPerMl ?? null;
		const detail = `${what}: gold ${g.mgPerMl ?? 'unstated'} mg/mL, parsed ${value ?? 'none'}${
			p?.flags.length ? ` [${p.flags.join(',')}]` : ''
		}`;
		const base = { label, kind: 'standard' as const, detail };
		if (value === null)
			return { ...base, outcome: g.mgPerMl === null ? 'correct' : 'abstained', severity: 0 };
		if (g.mgPerMl !== null && [g.mgPerMl, ...(g.alsoMgPerMl ?? [])].some((v) => near(value, v)))
			return { ...base, outcome: 'correct', severity: 0 };
		// Label states nothing: a hedged (computed) value is the right behaviour.
		if (g.mgPerMl === null)
			return p!.hedged
				? { ...base, outcome: 'correct', severity: 0 }
				: { ...base, outcome: 'confident-wrong', severity: 1 };
		return {
			...base,
			outcome: p!.hedged ? 'hedged-wrong' : 'confident-wrong',
			severity: rel(value, g.mgPerMl)
		};
	});
}

export interface Summary {
	labels: number;
	instructionRecall: number;
	instructionPrecision: number;
	fieldAccuracy: Record<'finalVolume' | 'concentration' | 'routes' | 'standard', number>;
	/** Share of all emitted values (rows + fields + standards) that are confident-wrong. */
	confidentWrongRate: number;
	confidentWrong: number;
	worst: Finding[];
}

export function summarize(findings: readonly Finding[], labels: number, worstN = 15): Summary {
	const of = (kind: Finding['kind']) => findings.filter((f) => f.kind === kind);
	const share = (list: Finding[], pred: (f: Finding) => boolean) =>
		list.length ? list.filter(pred).length / list.length : 1;
	const instructions = of('instruction');
	const spurious = of('spurious');
	const matched = instructions.filter((f) => f.outcome === 'correct').length;
	const emitted = findings.filter((f) => f.outcome !== 'missed' && f.outcome !== 'abstained');
	const confident = findings.filter((f) => f.outcome === 'confident-wrong');
	const acc = (kind: Finding['kind']) => share(of(kind), (f) => f.outcome === 'correct');
	return {
		labels,
		instructionRecall: share(instructions, (f) => f.outcome === 'correct'),
		instructionPrecision: matched + spurious.length ? matched / (matched + spurious.length) : 1,
		fieldAccuracy: {
			finalVolume: acc('finalVolume'),
			concentration: acc('concentration'),
			routes: acc('routes'),
			standard: acc('standard')
		},
		confidentWrongRate: emitted.length ? confident.length / emitted.length : 0,
		confidentWrong: confident.length,
		worst: [...confident].sort((a, b) => b.severity - a.severity).slice(0, worstN)
	};
}
