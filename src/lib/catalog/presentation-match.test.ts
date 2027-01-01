import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { presentationMatcher, presentationSuffix } from './presentation-match';

const pkg = (container: string | null, description: string, doseForm: string | null = null) => ({
	description,
	doseForm,
	size: container ? { container } : null
});

describe('presentationSuffix', () => {
	it('reads the qualifier', () => {
		assert.equal(presentationSuffix('1659149:presentation:vial'), 'vial');
		assert.equal(presentationSuffix('1807631:presentation:bag-50'), 'bag-50');
		assert.equal(presentationSuffix('1659149'), null);
	});
});

describe('presentationMatcher', () => {
	const vial00409339011 = pkg('VIAL, SINGLE-USE', '20 mL in 1 VIAL, SINGLE-USE');
	const container00264180031 = pkg(
		'CONTAINER',
		'84 CONTAINER in 1 CASE (0264-1800-31)  / 50 mL in 1 CONTAINER'
	);
	const bag00338004911 = pkg('BAG', '4 BAG in 1 PACKAGE (0338-0049-11)  / 50 mL in 1 BAG');
	const bag00338101948 = pkg('BAG', '100 mL in 1 BAG (0338-1019-48)');
	const powderBag66288710001 = pkg(
		'BAG',
		'1 BAG in 1 BAG (66288-7100-1)  / 1 INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION in 1 BAG'
	);

	it('vial keeps vials only', () => {
		const m = presentationMatcher('vial')!;
		assert.equal(m(vial00409339011), true);
		assert.equal(m(bag00338101948), false);
		assert.equal(m(pkg('VIAL, PHARMACY BULK PACKAGE', '100 mL in 1 VIAL, PHARMACY BULK PACKAGE')), true);
	});

	it('bag-N keeps bags and containers filled with N mL', () => {
		const m50 = presentationMatcher('bag-50')!;
		assert.equal(m50(container00264180031), true);
		assert.equal(m50(bag00338004911), true);
		assert.equal(m50(bag00338101948), false);
		assert.equal(m50(vial00409339011), false);
		assert.equal(presentationMatcher('bag-100')!(bag00338101948), true);
	});

	it('powderBag keeps powder in a bag', () => {
		const m = presentationMatcher('powderBag')!;
		assert.equal(m(powderBag66288710001), true);
		assert.equal(m(bag00338004911), false);
	});

	it('ampule and bottle', () => {
		assert.equal(presentationMatcher('ampule')!(pkg('AMPULE', '10 mL in 1 AMPULE (0264-9375-88)')), true);
		assert.equal(presentationMatcher('bottle')!(pkg('BOTTLE', '1 BOTTLE in 1 CARTON / 100 mL in 1 BOTTLE')), true);
		assert.equal(presentationMatcher('bottle')!(vial00409339011), false);
	});

	it('falls back to the description without a container', () => {
		assert.equal(presentationMatcher('vial')!(pkg(null, '10 VIAL in 1 BOX (63323-309-20)  / 10 mL in 1 VIAL')), true);
	});

	it('unspecified keeps only the NDCs the item holds', () => {
		const m = presentationMatcher('unspecified', new Set(['00143935801']))!;
		assert.equal(m({ ...pkg('CARTON', '1 INJECTION, POWDER, FOR SOLUTION in 1 CARTON'), ndc: '00143935801' }), true);
		assert.equal(m({ ...vial00409339011, ndc: '00409339011' }), false);
		assert.equal(m(vial00409339011), false);
	});

	it('applies no filter to unspecified, unknown or missing suffixes', () => {
		assert.equal(presentationMatcher('unspecified'), null);
		assert.equal(presentationMatcher('syringe-ish'), null);
		assert.equal(presentationMatcher(null), null);
	});
});
