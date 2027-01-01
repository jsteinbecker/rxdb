import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configPrep, fillFromStandards, reconLines, stepForVial } from './compound-configs';
import type { Line } from './compound-builder';
import type { ConsensusStep } from './vial-prep-consensus';
import { rational, type Rational } from '../medication/rational';

const r = (n: number, d = 1): Rational => rational(n, d)!;
const step = (over: Partial<ConsensusStep>): ConsensusStep => ({
	vialMassMg: null,
	diluentMl: 10,
	concentrationMgPerMl: null,
	diluents: [],
	routes: [],
	...over
});
const line = (over: Partial<Line> = {}): Line => ({
	slotId: 's1',
	role: 'active',
	label: 'Cefazolin',
	doseUnit: 'mg',
	conc: null,
	dose: null,
	volume: null,
	...over
});

test('stepForVial matches the vial mass, or the only unsized step', () => {
	const oneGram = step({ vialMassMg: 1000, diluentMl: 3 });
	const twoGram = step({ vialMassMg: 2000, diluentMl: 6 });
	assert.equal(stepForVial(2000, [oneGram, twoGram]), twoGram);
	assert.equal(stepForVial(500, [oneGram, twoGram]), null);
	const unsized = step({});
	assert.equal(stepForVial(500, [unsized]), unsized);
	assert.equal(stepForVial(500, [unsized, step({})]), null);
});

test('configPrep draws from the largest vials first and totals the mL', () => {
	const prep = configPrep(
		{
			picks: [
				{ packageId: 'a', amount: r(500), count: 1 },
				{ packageId: 'b', amount: r(1000), count: 1 }
			],
			total: r(1500),
			waste: r(250),
			vials: 2
		},
		r(1250),
		'mg',
		[
			step({ vialMassMg: 1000, diluentMl: 10, concentrationMgPerMl: 100 }),
			step({ vialMassMg: 500, diluentMl: 5, concentrationMgPerMl: 100 })
		]
	);
	assert.deepEqual(
		prep.picks.map((pick) => [pick.packageId, pick.drawnMg, pick.drawnMl]),
		[
			['b', 1000, 10],
			['a', 250, 2.5]
		]
	);
	assert.equal(prep.drawnMl, 12.5);
	assert.equal(prep.missingStep, false);
});

test('configPrep estimates a concentration the label does not state', () => {
	const prep = configPrep(
		{ picks: [{ packageId: 'a', amount: r(1), count: 1 }], total: r(1), waste: r(0), vials: 1 },
		r(1),
		'g',
		[step({ vialMassMg: 1000, diluentMl: 4 })]
	);
	assert.equal(prep.picks[0].mgPerMl, 250);
	assert.equal(prep.picks[0].approximate, true);
	assert.equal(prep.drawnMl, 4);
});

test('configPrep leaves the volume unknown without a step', () => {
	const prep = configPrep(
		{
			picks: [{ packageId: 'a', amount: r(1000), count: 2 }],
			total: r(2000),
			waste: r(0),
			vials: 2
		},
		r(2000),
		'mg',
		[]
	);
	assert.equal(prep.drawnMl, null);
	assert.equal(prep.missingStep, true);
});

test('fillFromStandards fills the concentration and solves the volume', () => {
	const filled = fillFromStandards(line({ dose: r(2000) }), [
		{ field: 'conc', value: r(100), source: 'Standard', note: null }
	]);
	assert.deepEqual(filled?.conc, r(100));
	assert.deepEqual(filled?.volume, r(20));
});

test('fillFromStandards leaves typed concentrations, diluents and empty lines alone', () => {
	const standards = [{ field: 'conc' as const, value: r(100), source: 'Standard', note: null }];
	assert.equal(fillFromStandards(line({ dose: r(1), conc: r(50) }), standards), null);
	assert.equal(fillFromStandards(line({ role: 'diluent', volume: r(50) }), standards), null);
	assert.equal(fillFromStandards(line(), standards), null);
	assert.equal(fillFromStandards(line({ dose: r(1) }), []), null);
});

test('reconstitution lines show distinct alternatives or the adopted step only', () => {
	const a = step({ diluents: ['A', 'B'] });
	const b = step({ diluentMl: 5 });
	const result = { status: 'consensus' as const, steps: [a, a, b], voters: [], missing: [] };
	assert.equal(reconLines(result).length, 2);
	assert.deepEqual(reconLines(result, a), ['A or B · 10 mL per vial']);
	assert.deepEqual(reconLines({ status: 'not-needed', packages: [] }), []);
});
