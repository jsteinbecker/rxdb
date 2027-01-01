import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	describeMask,
	type ImportMask,
	type MaskInput,
	masksFor,
	maskSuggestions,
	maskValue,
	matchingMask,
	parseImportMasks
} from './import-masks';
import { parseSettings } from './settings';

const pkg = (over: Partial<MaskInput> = {}): MaskInput => ({
	doseForm: 'INJECTION, SOLUTION',
	description: '1000 mL in 1 BAG',
	labeler: 'Baxter',
	titles: [],
	isMultiDose: false,
	size: { kind: 'volume', value: 1, unit: 'L', container: 'BAG', packQty: 1 },
	...over
});
const mask = (
	conditions: ImportMask['conditions'],
	over: Partial<ImportMask> = {}
): ImportMask => ({
	id: 'm1',
	name: 'Big bags',
	enabled: true,
	conditions,
	items: [],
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
	const small = pkg({
		size: { kind: 'volume', value: 100, unit: 'mL', container: 'BAG', packQty: 1 }
	});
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
		{
			id: 'a',
			name: ' Bulk ',
			conditions: [{ field: 'packaging', op: 'contains', value: 'PHARMACY BULK' }]
		},
		{ id: 'a', name: 'dupe', conditions: [{ field: 'packaging', op: 'contains', value: 'x' }] },
		{ id: 'b', name: 'bad', conditions: [{ field: 'volumeMl', op: 'gt', value: '' }] },
		{
			id: 'c',
			name: 'Packs',
			enabled: false,
			conditions: [{ field: 'packQty', op: 'gte', value: '25' }]
		},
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

test('item masks act only on their items; masks naming none act on all', () => {
	const own = mask([{ field: 'massMg', op: 'eq', value: 40500 }], {
		id: 'pt',
		items: [{ id: 'pip-tazo', name: 'Pip-tazo' }]
	});
	const all = mask([{ field: 'addVantage', op: 'is', value: true }], { id: 'av' });
	assert.deepEqual(
		masksFor([own, all], 'pip-tazo').map((m) => m.id),
		['pt', 'av']
	);
	assert.deepEqual(
		masksFor([own, all], 'nafcillin').map((m) => m.id),
		['av']
	);
});

test('the three examples: bulk vial mass, solution forms, ADD-Vantage', () => {
	const bulk = pkg({
		doseForm: 'INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION',
		description: '1 VIAL in 1 CARTON > 40.5 g in 1 VIAL',
		size: { kind: 'mass', value: 40.5, unit: 'g', container: 'VIAL', packQty: 1 }
	});
	const vial = pkg({
		doseForm: 'INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION',
		description: '10 VIAL in 1 CARTON > 4.5 g in 1 VIAL',
		size: { kind: 'mass', value: 4.5, unit: 'g', container: 'VIAL', packQty: 10 }
	});
	const noBulk = mask([{ field: 'massMg', op: 'eq', value: 40500 }]);
	assert.ok(matchingMask(bulk, [noBulk]));
	assert.equal(matchingMask(vial, [noBulk]), null);

	const solution = mask([{ field: 'doseForm', op: 'is', value: 'Injection, Solution' }]);
	assert.ok(matchingMask(pkg(), [solution]));
	assert.equal(matchingMask(vial, [solution]), null);

	const addVantage = mask([{ field: 'addVantage', op: 'is', value: true }]);
	assert.ok(matchingMask(pkg({ titles: ['Cefazolin in ADD-Vantage vial'] }), [addVantage]));
	assert.ok(matchingMask(pkg({ description: '25 VIAL in 1 TRAY (ADD-VANTAGE)' }), [addVantage]));
	assert.equal(matchingMask(vial, [addVantage]), null);

	const suggestions = maskSuggestions([bulk, vial]);
	const bulkChip = suggestions.find((s) => s.label === '40.5 g vial');
	assert.deepEqual(bulkChip && [bulkChip.condition, bulkChip.count], [
		{ field: 'massMg', op: 'eq', value: 40500 },
		1
	]);
	assert.ok(suggestions.some((s) => s.label === 'Packs of 10'));
	assert.equal(describeMask(noBulk), 'Container mass = 40.5 g');
});

test('stored items survive parsing', () => {
	const [parsed] = parseImportMasks([
		{
			id: 'a',
			name: 'x',
			conditions: [{ field: 'addVantage', op: 'is', value: 'true' }],
			items: [{ id: 'i1', name: 'Naf 1 g' }, { bad: 1 }]
		}
	]);
	assert.deepEqual(parsed.items, [{ id: 'i1', name: 'Naf 1 g' }]);
	assert.deepEqual(parsed.conditions, [{ field: 'addVantage', op: 'is', value: true }]);
});
