import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byLabeler, byStrength, strengthMg, tally } from './detail-view.ts';

test('tally collapses repeats into counts, most common first', () => {
	assert.deepEqual(tally([0, 180, 0, 0, 180, 0.6]), [
		{ value: 0, count: 3 },
		{ value: 180, count: 2 },
		{ value: 0.6, count: 1 }
	]);
	assert.deepEqual(tally([]), []);
});

test('strengthMg reads the first amount in mg', () => {
	assert.equal(strengthMg('vancomycin 1000 MG Injection'), 1000);
	assert.equal(strengthMg('vancomycin 1.5 G Injection'), 1500);
	assert.equal(strengthMg('cefazolin 10,000 mg bulk'), 10000);
	assert.equal(strengthMg('Kit'), null);
});

test('byStrength orders by vial size, unknown last', () => {
	const names = ['x 1250 MG', 'Kit', 'x 500 MG', 'x 10000 MG (Bulk)', 'x 750 MG'];
	assert.deepEqual(
		byStrength(names.map((name) => ({ name }))).map((item) => item.name),
		['x 500 MG', 'x 750 MG', 'x 1250 MG', 'x 10000 MG (Bulk)', 'Kit']
	);
});

test('byLabeler groups, largest first, falls back to labeler code', () => {
	const groups = byLabeler([
		{ ndc: '00409653301', labeler: 'Hospira' },
		{ ndc: '00143916201', labeler: 'Hikma' },
		{ ndc: '00409653311', labeler: 'Hospira' },
		{ ndc: '25021015120', labeler: null }
	]);
	assert.deepEqual(
		groups.map((g) => [g.labeler, g.packages.length]),
		[
			['Hospira', 2],
			['Hikma', 1],
			['Labeler 25021', 1]
		]
	);
});
