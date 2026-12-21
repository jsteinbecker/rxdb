import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retainedNdcs } from './retention';

test('formulary products and curated packages are kept; the rest are not', async () => {
	const db = {
		$queryRaw: async (strings: TemplateStringsArray) =>
			strings.join('').includes('formulary_item_package')
				? [{ code: '123450001' }]
				: [{ ndc: '99999000101' }]
	} as never;
	const kept = await retainedNdcs(db, ['12345000110', '12345000120', '99999000101', '55555000101']);
	assert.deepEqual([...kept].sort(), ['12345000110', '12345000120', '99999000101']);
});
