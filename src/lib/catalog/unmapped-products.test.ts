import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	MAX_UNMAPPED_PACKAGES,
	pickUnmappedPackages,
	productKeyOf,
	unmappedSearch,
	unmappedSearchTerms,
	type UnmappedCandidate
} from './unmapped-products.ts';
import { parseQuery } from './search-relevance.ts';

const now = new Date('2026-12-06T00:00:00Z');

/** openFDA's listing for the FIRST-Lansoprazole kit: unfinished, no brand name, no RxCUI. */
const kit: UnmappedCandidate = {
	product_ndc: '65628-080',
	generic_name: 'Lansoprazole',
	labeler_name: 'Azurity Pharmaceuticals, Inc.',
	dosage_form: 'KIT',
	finished: false,
	openfda: {},
	packaging: [{ package_ndc: '65628-080-03' }, { package_ndc: '65628-080-05' }]
};
/** A bulk substance drum: unfinished and not a kit. */
const drum: UnmappedCandidate = {
	product_ndc: '59349-0015',
	generic_name: 'Lansoprazole',
	dosage_form: 'POWDER',
	finished: false,
	openfda: {},
	packaging: [{ package_ndc: '59349-0015-0' }]
};

describe('unmappedSearchTerms', () => {
	it('uses RxNav ingredient spelling for a misspelled query, then the query words', () => {
		const parsed = parseQuery('First-Lansoprosole Oral Liquid');
		console.log('parsed words', parsed.words);
		const terms = unmappedSearchTerms(parsed, null, ['lansoprazole']);
		console.log('terms', terms);
		assert.deepEqual(terms, ['lansoprazole', 'first', 'lansoprosole']);
	});

	it('drops short words and numbers, and caps the list', () => {
		const terms = unmappedSearchTerms(
			{ words: ['abc', '3mg', 'one', 'two'] },
			'alpha beta gamma delta epsilon',
			[]
		);
		assert.deepEqual(terms, ['alpha', 'beta', 'gamma', 'delta']);
	});
});

describe('unmappedSearch', () => {
	it('ORs generic and brand names and requires no RxCUI', () => {
		assert.equal(
			unmappedSearch(['lansoprazole']),
			'(generic_name:"lansoprazole" OR brand_name:"lansoprazole") AND _missing_:openfda.rxcui'
		);
	});
	it('is null without terms', () => assert.equal(unmappedSearch([]), null));
});

describe('pickUnmappedPackages', () => {
	it('keeps a compounding kit and leaves out bulk substance', () => {
		const ndcs = pickUnmappedPackages([drum, kit], ['lansoprazole'], ['lansoprazole'], now);
		console.log('picked', ndcs);
		assert.deepEqual(ndcs, ['65628008003', '65628008005']);
	});

	it('skips listings that have an RxCUI or whose marketing ended', () => {
		const mapped = { ...kit, product_ndc: '1-1', openfda: { rxcui: ['1'] } };
		const ended = { ...kit, product_ndc: '1-2', finished: true, marketing_end_date: '20200101' };
		assert.deepEqual(pickUnmappedPackages([mapped, ended], ['lansoprazole'], [], now), []);
	});

	it('ranks products matching more query words first and caps the count', () => {
		const other: UnmappedCandidate = {
			product_ndc: '00000-001',
			generic_name: 'Lansoprazole',
			brand_name: 'Other',
			finished: true,
			packaging: Array.from({ length: 20 }, (_, i) => ({
				package_ndc: `00000-001-${String(i).padStart(2, '0')}`
			}))
		};
		const named = { ...kit, brand_name: 'FIRST-Lansoprazole' };
		const ndcs = pickUnmappedPackages(
			[other, named],
			['lansoprazole'],
			['first', 'lansoprazole'],
			now
		);
		assert.equal(ndcs[0], '65628008003');
		assert.equal(ndcs.length, MAX_UNMAPPED_PACKAGES);
	});
});

describe('productKeyOf', () => {
	it('is the labeler and product digits', () =>
		assert.equal(productKeyOf('65628008003'), '656280080'));
});

describe('pickUnmappedPackages with required ingredients', () => {
	it('drops listings that only match a query word, not the ingredient', () => {
		const soap: UnmappedCandidate = {
			product_ndc: '2-2',
			generic_name: 'First Aid Soap',
			finished: true,
			packaging: [{ package_ndc: '00002-0002-01' }]
		};
		const ndcs = pickUnmappedPackages([soap, kit], ['lansoprazole', 'first'], ['first'], now, [
			'lansoprazole'
		]);
		assert.deepEqual(ndcs, ['65628008003', '65628008005']);
	});
});
