import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildCompoundName,
	DEFAULT_NAMING,
	fillTemplate,
	migrateSections,
	type NamedComponent,
	parseNaming,
	uniqueName
} from './compound-naming';

const vanc: NamedComponent = {
	role: 'active',
	ingredients: ['vancomycin'],
	doseUnit: 'mg',
	conc: { n: 50, d: 1 },
	dose: { n: 1250, d: 1 },
	volume: { n: 25, d: 1 }
};
const saline: NamedComponent = {
	role: 'diluent',
	ingredients: ['sodium chloride'],
	doseUnit: 'mg',
	conc: null,
	dose: null,
	volume: { n: 250, d: 1 }
};

test('an empty optional token drops with the text joining it', () => {
	assert.equal(fillTemplate('{a} in *{b}', { a: 'x', b: '' }), 'x');
	assert.equal(fillTemplate('{a} in *{b}', { a: 'x', b: 'y' }), 'x in y');
	assert.equal(fillTemplate('*{a} of {b}', { a: '', b: 'y' }), 'y');
	assert.equal(fillTemplate('{a} {b}', { a: 'x', b: '' }), 'x ');
});

test('old [section] templates are migrated to * tokens', () => {
	assert.equal(migrateSections('{actives}[ in {diluents}]'), '{actives} in *{diluents}');
	assert.equal(migrateSections('{a}[ {b} and {c}]'), '{a}[ {b} and {c}]');
});

test('legacy sections still drop when a token inside is empty', () => {
	assert.equal(fillTemplate('{a}[ in {b}]', { a: 'x', b: '' }), 'x');
	assert.equal(fillTemplate('{a}[ in {b}]', { a: 'x', b: 'y' }), 'x in y');
});

test('the name grows as components are added', () => {
	assert.equal(buildCompoundName([], DEFAULT_NAMING), 'New compound');
	assert.equal(buildCompoundName([{ ...vanc, dose: null }], DEFAULT_NAMING), 'vancomycin');
	assert.equal(buildCompoundName([vanc], DEFAULT_NAMING), 'vancomycin 1250 mg');
	assert.equal(
		buildCompoundName([vanc, saline], DEFAULT_NAMING),
		'vancomycin 1250 mg in sodium chloride 250 mL'
	);
});

test('custom rules: concentration, case, joiner, total', () => {
	const naming = parseNaming({
		template: '{actives}[ ({total})]',
		active: '{ingredient} {conc}',
		joiner: ' + ',
		letterCase: 'title'
	});
	assert.equal(
		buildCompoundName([vanc, vanc], naming, { n: 275, d: 1 }),
		'Vancomycin 50 mg/mL + Vancomycin 50 mg/mL (275 mL)'
	);
});

test('parseNaming falls back on blank or malformed values', () => {
	assert.deepEqual(parseNaming({ template: '  ', letterCase: 'shout' }), DEFAULT_NAMING);
	assert.deepEqual(parseNaming(null), DEFAULT_NAMING);
});

test('uniqueName suffixes collisions', () => {
	assert.equal(uniqueName('A', new Set()), 'A');
	assert.equal(uniqueName('A', new Set(['A', 'A (2)'])), 'A (3)');
});

const pip: NamedComponent = {
	role: 'active',
	ingredients: ['piperacillin'],
	doseUnit: 'g',
	conc: null,
	dose: { n: 4, d: 1 },
	volume: null
};
const tazo: NamedComponent = {
	role: 'active',
	ingredients: ['tazobactam'],
	doseUnit: 'g',
	conc: null,
	dose: { n: 1, d: 1 },
	volume: null
};
const zosyn: NamedComponent = {
	...pip,
	ingredients: ['piperacillin', 'tazobactam'],
	dose: { n: 5, d: 1 }
};
const ns: NamedComponent = { ...saline, conc: { n: 9, d: 1 } };

test('unit spacing, unit case and gram/microgram labels', () => {
	const upper = parseNaming({
		letterCase: 'upper',
		unitSpacing: 'none',
		active: '{ingredient} {conc}'
	});
	assert.equal(
		buildCompoundName([{ ...vanc, ingredients: ['amoxicillin'] }], upper),
		'AMOXICILLIN 50mg/mL'
	);
	assert.equal(
		buildCompoundName([{ ...vanc, ingredients: ['amoxicillin'] }], {
			...upper,
			unitCase: 'follow'
		}),
		'AMOXICILLIN 50MG/ML'
	);
	assert.equal(buildCompoundName([pip], parseNaming({ gramLabel: 'gm' })), 'piperacillin 4 gm');
	const fent = { ...vanc, ingredients: ['fentanyl'], doseUnit: 'mcg' };
	assert.equal(
		buildCompoundName([fent], parseNaming({ microgramLabel: 'µg' })),
		'fentanyl 1250 µg'
	);
});

test('combination products and separate products join differently', () => {
	const naming = parseNaming({ joiner: ' + ', unitSpacing: 'none', letterCase: 'title' });
	assert.equal(buildCompoundName([zosyn], naming), 'Piperacillin-Tazobactam 5g');
	assert.equal(buildCompoundName([pip, tazo], naming), 'Piperacillin 4g + Tazobactam 1g');
});

test('final volume and diluent abbreviations', () => {
	const naming = parseNaming({ volumeSource: 'final', diluentStyle: 'abbreviation' });
	assert.equal(
		buildCompoundName([vanc, ns], naming, { n: 275, d: 1 }),
		'vancomycin 1250 mg in NS 275 mL'
	);
	assert.equal(
		buildCompoundName([vanc, ns], { ...naming, salineLabel: '0.9% NaCl', letterCase: 'upper' }),
		'VANCOMYCIN 1250 mg IN 0.9% NaCl 250 mL'
	);
	const d5w = { ...saline, ingredients: ['dextrose'], conc: { n: 50, d: 1 } };
	assert.equal(buildCompoundName([vanc, d5w], naming), 'vancomycin 1250 mg in D5W 250 mL');
	const lr = {
		...saline,
		ingredients: ['sodium chloride', 'sodium lactate', 'potassium chloride', 'calcium chloride']
	};
	assert.equal(buildCompoundName([vanc, lr], naming), 'vancomycin 1250 mg in LR 250 mL');
	assert.equal(
		buildCompoundName([vanc, saline], naming),
		'vancomycin 1250 mg in sodium chloride 250 mL'
	);
});

test('fractional amounts as decimals, mixed numbers or typeset fractions', () => {
	const combo = { ...zosyn, dose: { n: 9, d: 2 } };
	const base = { letterCase: 'upper', unitSpacing: 'none', comboJoiner: '-' };
	assert.equal(
		buildCompoundName([combo], parseNaming({ ...base, numberStyle: 'decimal' })),
		'PIPERACILLIN-TAZOBACTAM 4.5g'
	);
	assert.equal(
		buildCompoundName([combo], parseNaming({ ...base, numberStyle: 'mixed' })),
		'PIPERACILLIN-TAZOBACTAM 4 1/2g'
	);
	assert.equal(
		buildCompoundName([combo], parseNaming({ ...base, numberStyle: 'typeset' })),
		'PIPERACILLIN-TAZOBACTAM 4½g'
	);
	assert.equal(
		buildCompoundName(
			[{ ...combo, dose: { n: 37, d: 16 } }],
			parseNaming({ ...base, numberStyle: 'typeset' })
		),
		'PIPERACILLIN-TAZOBACTAM 2⁵⁄₁₆g'
	);
	assert.equal(
		buildCompoundName(
			[{ ...combo, dose: { n: 1, d: 3 } }],
			parseNaming({ ...base, numberStyle: 'decimal' })
		),
		'PIPERACILLIN-TAZOBACTAM 0.333g'
	);
});
