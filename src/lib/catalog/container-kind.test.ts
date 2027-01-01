import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containerKind } from './container-kind.ts';

test('the package noun picks the container', () => {
	assert.equal(containerKind('SYRINGE', 'INJECTION, SOLUTION'), 'syringe');
	assert.equal(containerKind('PREFILLED SYRINGE', 'INJECTION, SOLUTION'), 'syringe');
	assert.equal(containerKind('CARTRIDGE', 'INJECTION, SOLUTION'), 'syringe');
	assert.equal(containerKind('BAG', 'INJECTION, SOLUTION'), 'bag');
	assert.equal(containerKind('VIAL', 'INJECTION, SOLUTION'), 'vial');
	assert.equal(containerKind('AMPULE', 'INJECTION, SOLUTION'), 'vial');
	assert.equal(containerKind('BOTTLE', 'SOLUTION'), 'bottle');
});

test('without a noun, injectables are vials and the rest bottles', () => {
	assert.equal(containerKind(null, 'INJECTION, SOLUTION'), 'vial');
	assert.equal(containerKind('', 'SUSPENSION'), 'bottle');
	assert.equal(containerKind(undefined, null), 'bottle');
});
