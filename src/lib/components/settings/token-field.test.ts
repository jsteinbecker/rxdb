import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segment, tokenAt, unknownTokens } from './token-field.ts';

const join = (value: string, options = {}) =>
	segment(value, options)
		.map((part) => part.text)
		.join('');

test('segments rejoin to the original value', () => {
	for (const value of ['{actives}[ in {diluents}]', '  a  b ', '{oops', '{a}{b}', ''])
		for (const spaces of ['none', 'edges', 'all'] as const)
			assert.equal(join(value, { groups: ['[', ']'], spaces }), value);
});

test('a token becomes a chip only once its closing delimiter is typed', () => {
	assert.ok(!segment('{dos').some((part) => part.kind === 'token'));
	assert.deepEqual(segment('{dose}')[0], {
		kind: 'token',
		text: '{dose}',
		name: 'dose',
		known: true
	});
});

test('tokens outside the known list are marked unknown', () => {
	const parts = segment('{dose} {nope}', { known: ['dose'] });
	assert.deepEqual(
		parts.filter((p) => p.kind === 'token').map((p) => p.kind === 'token' && p.known),
		[true, false]
	);
	assert.deepEqual(unknownTokens('{nope}{dose}{nope}', ['dose']), ['nope']);
});

test('space marks: edges marks leading, trailing and doubled spaces only', () => {
	const kinds = (value: string, spaces: 'edges' | 'all') =>
		segment(value, { spaces })
			.map((p) => (p.kind === 'space' ? '_' : p.text))
			.join('');
	assert.equal(kinds(' a b  c ', 'edges'), '_a b__c_');
	assert.equal(kinds(' / ', 'all'), '_/_');
});

test('group delimiters are pulled out', () => {
	assert.deepEqual(
		segment('[ {dose}]', { groups: ['[', ']'] }).map((p) => p.kind),
		['group', 'text', 'token', 'group']
	);
});

test('tokenAt finds the whole token beside the caret', () => {
	assert.deepEqual(tokenAt('a {dose} b', 8, 'before'), [2, 8]);
	assert.deepEqual(tokenAt('a {dose} b', 2, 'after'), [2, 8]);
	assert.equal(tokenAt('a {dose} b', 5, 'before'), null);
});
