import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	describeMask,
	matchingMask,
	maskValue,
	parseImportMasks,
	type ImportMask,
	type MaskInput
} from './import-masks';
import { parseSettings } from './settings';

const pkg = (over: Partial<MaskInput> = {}): MaskInput => ({
	doseForm: 'INJECTION, SOLUTION',
	description: '1000 mL in 1 BAG',
	labelerName: 'Baxter',
	isMultiDose: false,
	size: { kind: 'volume', value: 1, unit: 'L', container: 'BAG', packQty: 1 },
	...over
});
const mask = (conditions: ImportMask['conditions'], over: Partial<ImportMask> = {}): ImportMask => ({
	id: 'm1',
	name: 'Big bags',
	enabled: true,
	conditions,
	...over
});

test('volume is read in mL whatever unit the package states', () => {
	assert.equal(maskValue(pkg(), 'volumeMl'), 1000);
	assert.equal(maskValue(pkg(), 'massMg'), null);
});

test('all conditions must hold, text ignores case and spacing', () => {
	const big = mask([
		{ field: 'container', op: 'is', value: 'bag' },
		{ field: 'volumeMl', op: 'gt', value: 250 }
	]);
	assert.equal(matchingMask(pkg(), [big])?.id, 'm1');
	const small = pkg({ size: { kind: 'volume', value: 100, unit: 'mL', container: 'BAG', packQty: 1 } });
	assert.equal(matchingMask(small, [big]), null);
	assert.equal(
		matchingMask(pkg({ doseForm: 'Injection,  Solution' }), [
			mask([{ field: 'doseForm', op: 'is', value: 'injection, solution' }])
		])?.id,
		'm1'
	);
});

test('missing facts never match, even negative operators', () => {
	const noSize = pkg({ size: null, isMultiDose: null, description: null });
	for (const condition of [
		{ field: 'volumeMl', op: 'lt', value: 10 },
		{ field: 'container', op: 'isNot', value: 'VIAL' },
		{ field: 'packaging', op: 'notContains', value: 'BULK' },
		{ field: 'multiDose', op: 'is', value: false }
	] as ImportMask['conditions'])
		assert.equal(matchingMask(noSize, [mask([condition])]), null);
});

test('disabled masks and boundary operators', () => {
	const at = mask([{ field: 'volumeMl', op: 'gte', value: 1000 }]);
	assert.ok(matchingMask(pkg(), [at]));
	assert.equal(matchingMask(pkg(), [{ ...at, enabled: false }]), null);
	assert.equal(matchingMask(pkg(), [mask([{ field: 'volumeMl', op: 'gt', value: 1000 }])]), null);
});

test('stored masks parse defensively and survive settings parsing', () => {
	const parsed = parseImportMasks([
		{ id: 'a', name: ' Bulk ', conditions: [{ field: 'packaging', op: 'contains', value: 'PHARMACY BULK' }] },
		{ id: 'a', name: 'dupe', conditions: [{ field: 'packaging', op: 'contains', value: 'x' }] },
		{ id: 'b', name: 'bad', conditions: [{ field: 'volumeMl', op: 'gt', value: '' }] },
		{ id: 'c', name: 'Packs', enabled: false, conditions: [{ field: 'packQty', op: 'gte', value: '25' }] },
		'junk'
	]);
	assert.deepEqual(
		parsed.map((entry) => [entry.id, entry.name, entry.enabled]),
		[
			['a', 'Bulk', true],
			['c', 'Packs', false]
		]
	);
	assert.equal(parsed[1].conditions[0].value, 25);
	assert.equal(parseSettings({ importMasks: parsed }).importMasks.length, 2);
	assert.deepEqual(parseSettings({}).importMasks, []);
	assert.equal(describeMask(parsed[1]), 'Containers per package ≥ 25');
});
