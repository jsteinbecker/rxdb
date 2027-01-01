import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	type AllowedItem,
	allowedSummary,
	checkedPackages,
	constraintFor,
	itemState
} from './allowed';

const pkg = (id: string) => ({ id, ndc: id.padStart(11, '0'), title: id });
const items: AllowedItem[] = [
	{ id: 'one', name: 'Ampicillin 1 g', packages: [pkg('a'), pkg('b')] },
	{ id: 'two', name: 'Ampicillin 2 g', packages: [pkg('c')] },
	{ id: 'ten', name: 'Ampicillin 10 g bulk', packages: [pkg('d')] }
];

test('everything checked stores as any item', () => {
	assert.deepEqual(constraintFor(items, ['a', 'b', 'c', 'd']), {
		formularyItemId: null,
		packageIds: []
	});
});

test('one whole item pins it without a subset', () => {
	assert.deepEqual(constraintFor(items, ['a', 'b']), { formularyItemId: 'one', packageIds: [] });
});

test('part of one item pins it with a subset', () => {
	assert.deepEqual(constraintFor(items, ['b']), { formularyItemId: 'one', packageIds: ['b'] });
});

test('several items store an unpinned subset', () => {
	assert.deepEqual(constraintFor(items, ['c', 'a', 'b']), {
		formularyItemId: null,
		packageIds: ['a', 'b', 'c']
	});
});

test('nothing checked has no constraint', () => {
	assert.equal(constraintFor(items, []), null);
});

test('stored constraints round-trip to checked sets', () => {
	for (const checked of [['a', 'b', 'c', 'd'], ['a', 'b'], ['b'], ['a', 'b', 'c'], ['a', 'd']]) {
		const constraint = constraintFor(items, checked)!;
		const back = checkedPackages(items, {
			formularyItemId: constraint.formularyItemId,
			restriction: constraint.packageIds.length
				? { reason: null, packageIds: constraint.packageIds }
				: null
		});
		assert.deepEqual([...back].sort(), [...checked].sort());
	}
});

test('item state and summary', () => {
	const checked = new Set(['a', 'c']);
	assert.equal(itemState(items[0], checked), 'some');
	assert.equal(itemState(items[1], checked), 'all');
	assert.equal(itemState(items[2], checked), 'none');
	assert.equal(allowedSummary(items, checked), 'Only Ampicillin 1 g (1 of 2 NDCs), Ampicillin 2 g');
	assert.equal(allowedSummary(items, new Set(['a', 'b', 'c', 'd'])), 'Any of 3 products (4 NDCs)');
});

test('a gone pin or subset never widens the line', () => {
	assert.equal(checkedPackages(items, { formularyItemId: 'gone', restriction: null }).size, 0);
	assert.deepEqual(
		[
			...checkedPackages(items, {
				formularyItemId: 'one',
				restriction: { reason: null, packageIds: ['zz'] }
			})
		],
		['a', 'b']
	);
	assert.equal(
		checkedPackages(items, {
			formularyItemId: null,
			restriction: { reason: null, packageIds: ['zz'] }
		}).size,
		0
	);
});
