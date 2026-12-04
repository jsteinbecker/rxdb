/**
 * Runs the label-parsing benchmark over the checked-in corpus and gold set.
 * Offline and deterministic: labels are stored openFDA excerpts, gold is
 * stored JSON. See `bench/label-parsing/README.md`.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsePackageFacts } from '../../catalog/package-facts';
import { standardConcentration } from '../../compounds/standard-concentration';
import {
	type Finding,
	type GoldLabel,
	type PredictedStandard,
	scoreInstructions,
	scoreStandards,
	summarize
} from './score';

export interface CorpusLabel {
	id: string;
	setId: string;
	version: string;
	effectiveTime: string;
	generic: string;
	manufacturer: string | null;
	dosageForm: string | null;
	routes: string[];
	/** openFDA fields, trimmed to the reconstitution-relevant sentences and tables. */
	label: Record<string, string[]>;
}

const root = new URL('../../../../bench/label-parsing/', import.meta.url);
const load = <T>(name: string): T =>
	JSON.parse(readFileSync(fileURLToPath(new URL(name, root)), 'utf8'));

export const loadCorpus = () => load<CorpusLabel[]>('corpus.json');
export const loadGold = () => load<GoldLabel[]>('gold.json');
/** Labels never used while changing the parser: score them, don't tune to them. */
export const loadHeldOut = () => ({
	corpus: load<CorpusLabel[]>('heldout-corpus.json'),
	gold: load<GoldLabel[]>('heldout-gold.json')
});

const HEDGE = new Set([
	'computed',
	'displacement',
	'route-unstated',
	'conflict',
	'tie',
	'minority',
	'combination',
	'no-data'
]);

export function predictStandards(entry: CorpusLabel, gold: GoldLabel): PredictedStandard[] {
	return gold.standards.map(({ vialMassMg, route }) => {
		const reconstitution = parsePackageFacts(
			entry.id,
			'1 VIAL in 1 CARTON',
			entry.dosageForm,
			[{ name: entry.generic.toUpperCase(), strength: `${vialMassMg} mg/1` }],
			entry.label
		).reconstitution;
		const result = standardConcentration(route, [
			{
				itemId: entry.id,
				packages: [
					{ packageId: entry.id, ndc: entry.id, title: entry.id, isDryFill: true, reconstitution }
				]
			}
		]);
		const item = result.items[0];
		const flags = item?.flags ?? [];
		return {
			vialMassMg,
			route,
			mgPerMl: item?.mgPerMl ?? null,
			hedged: item?.status === 'review' || flags.some((flag) => HEDGE.has(flag)),
			flags
		};
	});
}

export function runBenchmark(corpus = loadCorpus(), gold = loadGold()) {
	const byId = new Map(corpus.map((entry) => [entry.id, entry]));
	const findings: Finding[] = [];
	for (const g of gold) {
		const entry = byId.get(g.id);
		if (!entry) throw new Error(`gold ${g.id} has no corpus label`);
		const rows = parsePackageFacts(
			entry.id,
			null,
			entry.dosageForm,
			[],
			entry.label
		).reconstitution;
		findings.push(...scoreInstructions(g.id, g.instructions, rows));
		findings.push(...scoreStandards(g.id, g.standards, predictStandards(entry, g)));
	}
	return { findings, summary: summarize(findings, gold.length) };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export function report(summary: ReturnType<typeof summarize>) {
	const lines = [
		`Labels: ${summary.labels}`,
		`Instruction recall: ${pct(summary.instructionRecall)}  precision: ${pct(summary.instructionPrecision)}`,
		`Field accuracy: final volume ${pct(summary.fieldAccuracy.finalVolume)}, stated concentration ${pct(
			summary.fieldAccuracy.concentration
		)}, routes ${pct(summary.fieldAccuracy.routes)}, standard conc ${pct(summary.fieldAccuracy.standard)}`,
		`Confident-wrong: ${summary.confidentWrong} (${pct(summary.confidentWrongRate)} of emitted values)`,
		'',
		'Worst confident-wrong:',
		...summary.worst.map((f) => `  [${f.label}] ${f.kind}: ${f.detail}`)
	];
	return lines.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const heldOut = process.argv.includes('--heldout');
	const { summary } = heldOut
		? runBenchmark(loadHeldOut().corpus, loadHeldOut().gold)
		: runBenchmark();
	if (heldOut) console.log('Held-out set');
	console.log(report(summary));
	if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2));
}
