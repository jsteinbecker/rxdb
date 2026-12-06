import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCorpus, loadGold, loadHeldOut, report, runBenchmark } from './run';
import { scoreInstructions, scoreStandards } from './score';

/**
 * Regression floor for the label-parsing benchmark (bench/label-parsing).
 * Raise these when the parser improves; never lower them to make a change pass
 * without saying why in the PR. Run `npm run bench:labels` for the full report.
 */
const FLOOR = {
	instructionRecall: 0.95,
	instructionPrecision: 0.99,
	concentration: 0.9,
	standard: 0.9,
	/** Ceiling: confident-wrong findings may not grow. */
	confidentWrong: 0
};

test('every gold label has a corpus label', () => {
	const ids = new Set(loadCorpus().map((entry) => entry.id));
	for (const gold of loadGold()) assert.ok(ids.has(gold.id), gold.id);
});

test('label-parsing benchmark holds its floor', () => {
	const { summary } = runBenchmark();
	const msg = '\n' + report(summary);
	assert.ok(summary.instructionRecall >= FLOOR.instructionRecall, msg);
	assert.ok(summary.instructionPrecision >= FLOOR.instructionPrecision, msg);
	assert.ok(summary.fieldAccuracy.concentration >= FLOOR.concentration, msg);
	assert.ok(summary.fieldAccuracy.standard >= FLOOR.standard, msg);
	assert.ok(summary.confidentWrong <= FLOOR.confidentWrong, msg);
});

test('a value the label never states, shown unflagged, is confident-wrong', () => {
	const gold = [{ vialMassMg: 1000, route: 'IV', mgPerMl: null }];
	const flagged = scoreStandards('x', gold, [
		{ vialMassMg: 1000, route: 'IV', mgPerMl: 125, hedged: true, flags: ['computed'] }
	]);
	const bare = scoreStandards('x', gold, [
		{ vialMassMg: 1000, route: 'IV', mgPerMl: 125, hedged: false, flags: [] }
	]);
	assert.equal(flagged[0].outcome, 'correct');
	assert.equal(bare[0].outcome, 'confident-wrong');
});

test('a missing concentration is a miss, a wrong one is confident-wrong', () => {
	const gold = [
		{ vialMassMg: 1000, diluentMl: 3.5, finalVolumeMl: null, concentrationMgPerMl: 250, routes: [] }
	];
	const row = (c: number[]) => ({
		vialMassMg: 1000,
		diluentMl: 3.5,
		concentrations: c.map((mgPerMl) => ({ name: null, mgPerMl }))
	});
	assert.equal(
		scoreInstructions('x', gold, [row([])]).find((f) => f.kind === 'concentration')?.outcome,
		'missed'
	);
	assert.equal(
		scoreInstructions('x', gold, [row([1000])]).find((f) => f.kind === 'concentration')?.outcome,
		'confident-wrong'
	);
});

test('the held-out set shows no confident-wrong values', () => {
	const { corpus, gold } = loadHeldOut();
	const { summary } = runBenchmark(corpus, gold);
	assert.equal(summary.confidentWrong, 0, '\n' + report(summary));
});
