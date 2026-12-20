import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seal, unseal } from './preview-seal';

test('a sealed value comes back unchanged until it expires', () => {
	const token = seal({ ndc: '00000000000', n: 1 }, 1000, 0);
	assert.deepEqual(unseal(token, 999), { ndc: '00000000000', n: 1 });
	assert.equal(unseal(token, 1000), null);
});

test('an altered or forged token is rejected', () => {
	const token = seal({ ndc: '00000000000' }, 60_000);
	const [body, mac] = token.split('.');
	const altered = Buffer.from(
		Buffer.from(body, 'base64url').toString().replace('00000000000', '11111111111')
	).toString('base64url');
	assert.equal(unseal(`${altered}.${mac}`), null);
	assert.equal(unseal(`${body}.x${mac.slice(1)}`), null);
	assert.equal(unseal('garbage'), null);
});
