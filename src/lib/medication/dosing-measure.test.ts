import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	dosingConceptKey,
	dosingMeasureText,
	measuredIngredient,
	isCombo,
	parseDosingMeasure,
	type DosingMeasureSource
} from './dosing-measure';

const smxTmp = (rxcui = '198335'): DosingMeasureSource => ({
	ingredients: [
		{ name: 'SULFAMETHOXAZOLE', strength: '800 mg/1' },
		{ name: 'TRIMETHOPRIM', strength: '160 mg/1' }
	],
	details: {
		rxnav: { rxcui, conceptName: 'sulfamethoxazole 800 MG / trimethoprim 160 MG Oral Tablet' }
	}
});

test('packages under one RxCUI share a concept key', () => {
	assert.equal(dosingConceptKey(smxTmp()), dosingConceptKey({ ...smxTmp(), ingredients: [] }));
	assert.equal(dosingConceptKey({ ingredients: [] }), null);
});

test('only products with several ingredient groups are combos', () => {
	assert.equal(isCombo(smxTmp()), true);
	assert.equal(
		isCombo({
			ingredients: [
				{ name: 'CEFEPIME HYDROCHLORIDE', strength: '1 g/1' },
				{ name: 'cefepime', strength: '1 g/1' }
			]
		}),
		false
	);
});

test('sum and named ingredient are accepted; salts resolve to the moiety', () => {
	assert.deepEqual(parseDosingMeasure(smxTmp(), 'sum', null), { measure: { mode: 'sum' } });
	assert.deepEqual(parseDosingMeasure(smxTmp(), 'ingredient', 'Trimethoprim'), {
		measure: { mode: 'ingredient', ingredient: 'trimethoprim' }
	});
});

test('invalid selections are rejected', () => {
	assert.ok('error' in parseDosingMeasure(smxTmp(), 'ingredient', 'warfarin'));
	assert.ok('error' in parseDosingMeasure(smxTmp(), 'other', null));
	assert.ok(
		'error' in parseDosingMeasure({ ingredients: [{ name: 'X', strength: '1 mg' }] }, 'sum', null)
	);
	const unitless = smxTmp();
	unitless.ingredients![0].strength = '5 mL';
	assert.ok('error' in parseDosingMeasure(unitless, 'sum', null));
});

test('measure text reads the sum or the chosen ingredient', () => {
	assert.equal(dosingMeasureText(smxTmp(), { mode: 'sum' }), '960 mg (sum)');
	assert.equal(
		dosingMeasureText(smxTmp(), { mode: 'ingredient', ingredient: 'trimethoprim' }),
		'TRIMETHOPRIM 160 mg'
	);
});

test('sum puts every strength on a common denominator', () => {
	const amino: DosingMeasureSource = {
		ingredients: [
			{ name: 'LEUCINE', strength: '1.4 g/100 mL' },
			{ name: 'ACETYL L-TYROSINE', strength: '0.974 g/500 mL' },
			{ name: 'TAURINE', strength: '0.25 mg/mL' }
		]
	};
	// 1400 + 194.8 + 25 mg per 100 mL
	assert.equal(dosingMeasureText(amino, { mode: 'sum' }), '16.198 mg/mL (sum)');
	assert.ok(
		'error' in
			parseDosingMeasure(
				{
					ingredients: [
						{ name: 'A', strength: '1 g/100 mL' },
						{ name: 'B', strength: '5 mg/1' }
					]
				},
				'sum',
				null
			)
	);
});

test('sum may cover a subset of ingredient groups', () => {
	const amino: DosingMeasureSource = {
		ingredients: [
			{ name: 'LEUCINE', strength: '1.4 g/100 mL' },
			{ name: 'LYSINE ACETATE', strength: '1.2 g/100 mL' },
			{ name: 'SODIUM METABISULFITE', strength: '0.05 g/100 mL' }
		]
	};
	const parsed = parseDosingMeasure(amino, 'sum', null, ['Leucine', 'lysine acetate']);
	assert.ok('measure' in parsed);
	assert.equal(dosingMeasureText(amino, parsed.measure), '26 mg/mL (sum of 2)');
	assert.deepEqual(
		parseDosingMeasure(smxTmp(), 'sum', null, ['sulfamethoxazole', 'trimethoprim']),
		{
			measure: { mode: 'sum' }
		}
	);
	assert.ok('error' in parseDosingMeasure(amino, 'sum', null, ['leucine']));
	assert.ok('error' in parseDosingMeasure(amino, 'sum', null, ['leucine', 'warfarin']));
});

// NDC 0264-1933 (TrophAmine 10%): the listing gives lysine acetate's printed
// 1.2 g/100 mL, but only 0.8506 g of that is lysine. Summing the salt's mass
// put total amino acids at ~104 g/L against the label's 100.
test('sum counts a heavy salt by its moiety equivalent, not its printed mass', () => {
	const trophamine: DosingMeasureSource = {
		ingredients: [
			{ name: 'LEUCINE', strength: '1.4 g/100mL' },
			{ name: 'LYSINE ACETATE', strength: '1.2 g/100mL' }
		],
		details: {
			spl: {
				ingredients: [
					{ name: 'LEUCINE', kind: 'active', strength: '7 g' },
					{
						name: 'LYSINE ACETATE',
						kind: 'active',
						strength: '4.253 g',
						labelStrength: { strength: '6 g', correction: 'moiety-equivalent' }
					}
				]
			}
		}
	};
	assert.equal(dosingMeasureText(trophamine, { mode: 'sum' }), '22.506 mg/mL (sum)');
});

test('the measured ingredient is what a combination is dosed by', () => {
	const pipTazo: DosingMeasureSource = {
		ingredients: [
			{ name: 'PIPERACILLIN SODIUM', strength: '4 g/1' },
			{ name: 'TAZOBACTAM SODIUM', strength: '0.5 g/1' }
		]
	};
	assert.deepEqual(
		measuredIngredient(pipTazo, { mode: 'ingredient', ingredient: 'piperacillin' }),
		{
			name: 'PIPERACILLIN SODIUM',
			strength: '4000 mg'
		}
	);
	assert.deepEqual(measuredIngredient(pipTazo, { mode: 'sum' }), {
		name: 'piperacillin + tazobactam',
		strength: '4500 mg'
	});
	// A premix sums per its volume.
	const bag: DosingMeasureSource = {
		ingredients: [
			{ name: 'PIPERACILLIN', strength: '2 g/50 mL' },
			{ name: 'TAZOBACTAM', strength: '0.25 g/50 mL' }
		]
	};
	assert.deepEqual(measuredIngredient(bag, { mode: 'sum' }), {
		name: 'piperacillin + tazobactam',
		strength: '2250 mg/50 mL'
	});
	assert.equal(measuredIngredient(pipTazo, null), null);
	assert.equal(measuredIngredient(pipTazo, { mode: 'ingredient', ingredient: 'warfarin' }), null);
	assert.equal(
		measuredIngredient({ ingredients: [{ name: 'CEFEPIME', strength: '1 g/1' }] }, { mode: 'sum' }),
		null
	);
});

test('the builder reads a measured combination like a single-drug vial', async () => {
	const { vialContent } = await import('../compounds/generic-components');
	const { packageConcentration } = await import('../compounds/compound-builder');
	const vial: DosingMeasureSource = {
		ingredients: [
			{ name: 'PIPERACILLIN', strength: '4 g/1' },
			{ name: 'TAZOBACTAM', strength: '0.5 g/1' }
		]
	};
	// Unmeasured, a combination has no single content to dose by.
	assert.equal(vialContent(vial.ingredients!), null);
	const byPip = measuredIngredient(vial, { mode: 'ingredient', ingredient: 'piperacillin' })!;
	assert.deepEqual(vialContent([byPip]), { amount: { n: 4000, d: 1 }, unit: 'mg' });
	const summed = measuredIngredient(vial, { mode: 'sum' })!;
	assert.deepEqual(vialContent([summed]), { amount: { n: 4500, d: 1 }, unit: 'mg' });
	const bag = measuredIngredient(
		{
			ingredients: [
				{ name: 'PIPERACILLIN', strength: '2 g/50 mL' },
				{ name: 'TAZOBACTAM', strength: '0.25 g/50 mL' }
			]
		},
		{ mode: 'sum' }
	)!;
	assert.deepEqual(packageConcentration([bag]), { conc: { n: 45, d: 1 }, doseUnit: 'mg' });
});
