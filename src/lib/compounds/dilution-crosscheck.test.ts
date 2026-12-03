import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dilutionCrossCheck } from './dilution-crosscheck';
import type { VialPrepPackage } from './vial-prep-consensus';
import type { ProseReconstitution } from '../labels/dry-fill-volume';

const row = (
	vialMassMg: number,
	diluentMl: number,
	mgPerMl: number | null = null,
	over: Partial<ProseReconstitution> = {}
): ProseReconstitution => ({
	vialMassMg,
	diluentMl,
	concentrations: mgPerMl === null ? [] : [{ name: null, mgPerMl }],
	routes: ['IV'],
	...over
});
const pkg = (ndc: string, rows: ProseReconstitution[]): VialPrepPackage => ({
	packageId: ndc,
	ndc,
	title: ndc,
	isDryFill: true,
	reconstitution: rows
});

test('ampicillin IV as labelled: 500 mg in 5 mL vs 1 g in 7.4 mL is size-dependent', () => {
	const result = dilutionCrossCheck('IV', [
		{ itemId: '1g', packages: [pkg('a', [row(1000, 7.4)]), pkg('b', [row(1000, 7.4)])] },
		{ itemId: '2g', packages: [pkg('c', [row(2000, 14.8)])] },
		{ itemId: '500mg', packages: [pkg('d', [row(500, 5)])] }
	]);
	assert.equal(result.verdict, 'size-dependent');
	assert.equal(result.mgPerMl, null);
	assert.match(result.notes[0], /7\.4 mL\/g, 10 mL\/g/);
});

test('same diluent per gram with no stated result is proportional, with an upper bound only', () => {
	const result = dilutionCrossCheck('IV', [
		{ itemId: '1g', packages: [pkg('a', [row(1000, 7.4)])] },
		{ itemId: '2g', packages: [pkg('c', [row(2000, 14.8)])] }
	]);
	assert.equal(result.verdict, 'proportional');
	assert.equal(result.mgPerMl, null);
	assert.equal(result.items[0].upperBoundMgPerMl, 135.1);
});

test('one stated result anchors the rest through displacement', () => {
	// 1 g + 9.3 mL -> 100 mg/mL means 0.7 mL/g displacement.
	const result = dilutionCrossCheck('IV', [
		{ itemId: '1g', packages: [pkg('a', [row(1000, 9.3, 100)])] },
		{ itemId: '2g', packages: [pkg('c', [row(2000, 18.6)])] }
	]);
	assert.equal(result.verdict, 'consistent');
	assert.equal(result.mgPerMl, 100);
	assert.equal(result.displacementMlPerG, 0.7);
	assert.equal(result.items[1].predictedMgPerMl, 100);
});

test('displacements that disagree are a conflict, never averaged', () => {
	const result = dilutionCrossCheck('IV', [
		{ itemId: '1g', packages: [pkg('a', [row(1000, 9.3, 100)])] },
		{ itemId: '2g', packages: [pkg('c', [row(2000, 18.6, 80)])] }
	]);
	assert.equal(result.verdict, 'conflict');
	assert.equal(result.mgPerMl, null);
});

test('labels for one item with different ratios are a conflict', () => {
	const result = dilutionCrossCheck('IV', [
		{ itemId: '1g', packages: [pkg('a', [row(1000, 7.4)]), pkg('b', [row(1000, 10)])] },
		{ itemId: '2g', packages: [pkg('c', [row(2000, 14.8)])] }
	]);
	assert.equal(result.verdict, 'conflict');
	assert.ok(result.items[0].internalConflict);
});

test('route-specific steps win over routeless ones, and IM steps are ignored for IV', () => {
	const result = dilutionCrossCheck('IV', [
		{
			itemId: '1g',
			packages: [pkg('a', [row(1000, 3.5, null, { routes: ['IM'] }), row(1000, 7.4)])]
		},
		{ itemId: '2g', packages: [pkg('c', [row(2000, 14.8, null, { routes: undefined })])] }
	]);
	assert.equal(result.verdict, 'proportional');
});

test('a single item with nothing to compare is insufficient', () => {
	const result = dilutionCrossCheck('IV', [{ itemId: '1g', packages: [pkg('a', [row(1000, 7.4)])] }]);
	assert.equal(result.verdict, 'insufficient');
});

test('the same internal conflict on several items is noted once (vancomycin IV)', () => {
	const result = dilutionCrossCheck('IV', [
		{ itemId: '1g', packages: [pkg('a', [row(1000, 20)]), pkg('b', [row(1000, 10)])] },
		{ itemId: '500mg', packages: [pkg('c', [row(500, 10)]), pkg('d', [row(500, 5)])] }
	]);
	assert.equal(result.verdict, 'conflict');
	assert.equal(result.notes.length, new Set(result.notes).size);
	assert.equal(result.notes.filter((n) => n.startsWith('Labels for one item')).length, 1);
});
