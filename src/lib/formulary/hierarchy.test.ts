import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUnitOfUse } from '../catalog/ndc-packaging';
import {
	buildTree,
	comboKey,
	DIMENSIONS,
	type FormularyRow,
	hierarchyDoseForm,
	normalizeStrength,
	NOT_SPECIFIED,
	orderedComboLabel,
	packageSize,
	packagingClass,
	parseLevels,
	racemateNames,
	resolveRacemates,
	routeClass,
	strengthOf,
	summedStrength
} from './hierarchy';

test('a racemate beside its enantiomer splits into dextro and levo, salts summed', () => {
	const adderall = [
		{ name: 'DEXTROAMPHETAMINE SACCHARATE', strength: '1.25 mg' },
		{ name: 'AMPHETAMINE ASPARTATE MONOHYDRATE', strength: '1.25 mg' },
		{ name: 'DEXTROAMPHETAMINE SULFATE', strength: '1.25 mg' },
		{ name: 'AMPHETAMINE SULFATE', strength: '1.25 mg' }
	];
	assert.deepEqual(resolveRacemates(adderall), [
		{ name: 'DEXTROAMPHETAMINE', strength: '3.75 mg' },
		{ name: 'LEVOAMPHETAMINE', strength: '1.25 mg' }
	]);
	assert.equal(
		comboKey(row({ ingredients: resolveRacemates(adderall) })),
		'Dextroamphetamine / Levoamphetamine'
	);
	assert.equal(strengthOf(row({ ingredients: resolveRacemates(adderall) })), '3.75mg / 1.25mg');
	assert.deepEqual(
		racemateNames([
			'Amphetamine',
			'Amphetamine Aspartate',
			'Dextroamphetamine',
			'Dextroamphetamine Saccharate'
		]),
		['Dextroamphetamine', 'Levoamphetamine']
	);
	// A racemate alone, or salts that cannot be added, stay as listed.
	const evekeo = [{ name: 'AMPHETAMINE SULFATE', strength: '5 mg' }];
	assert.equal(resolveRacemates(evekeo), evekeo);
	const mixed = [
		{ name: 'DEXTROAMPHETAMINE SULFATE', strength: '1 mg' },
		{ name: 'AMPHETAMINE SULFATE', strength: '1 mg/mL' }
	];
	assert.equal(resolveRacemates(mixed), mixed);
});

const row = (overrides: Partial<FormularyRow>): FormularyRow => ({
	packageId: overrides.ndc ?? 'p',
	ndc: '00000000000',
	formularyItemId: 'f1',
	formularyItem: 'Amoxicillin 500 MG Oral Capsule',
	description: '100 CAPSULE in 1 BOTTLE (0000-0000-00)',
	routes: ['ORAL'],
	doseForm: 'CAPSULE',
	ingredients: [{ name: 'AMOXICILLIN', strength: '500 mg/1' }],
	brandName: null,
	genericName: 'Amoxicillin',
	labeler: 'Acme',
	size: { kind: 'count', value: 100, unit: 'CAPSULE', container: 'BOTTLE', packQty: 1 },
	isMultiDose: null,
	preferenceRank: 1,
	status: 'active',
	...overrides
});

test('routes classify into enteral and parenteral groups', () => {
	assert.equal(routeClass('ORAL'), 'Enteral');
	assert.equal(routeClass('INTRAVENOUS'), 'Parenteral');
	assert.equal(routeClass('WEIRD'), 'Other routes');
});

test('unit-dose packaging is recognized from the description', () => {
	assert.equal(
		packagingClass(row({ description: '10 BLISTER PACK in 1 CARTON' })),
		'Unit-dose packaging'
	);
	assert.equal(packagingClass(row({})), 'Bulk packaging');
});

test('single-use vials, bags and premix containers are unit dose', () => {
	for (const description of [
		'10 VIAL, SINGLE-USE in 1 CARTON (0409-3383-02)  / 10 mL in 1 VIAL, SINGLE-USE (0409-3383-11)',
		'12 BAG in 1 CARTON (14537-817-75)  / 750 mL in 1 BAG',
		'24 CONTAINER in 1 CASE (0264-3446-11)  / 50 mL in 1 CONTAINER'
	])
		assert.equal(packagingClass(row({ description })), 'Unit-dose packaging', description);
});

test('a vial is classed by its dose type, not defaulted to bulk', () => {
	const vial = '10 VIAL in 1 TRAY (44567-104-10)  / 100 mL in 1 VIAL';
	assert.equal(
		packagingClass(row({ description: vial, isMultiDose: false })),
		'Unit-dose packaging'
	);
	assert.equal(packagingClass(row({ description: vial, isMultiDose: true })), 'Bulk packaging');
	assert.equal(packagingClass(row({ description: vial })), 'Not specified');
});

test('pharmacy bulk packages and stock containers are bulk', () => {
	assert.equal(
		packagingClass(
			row({ description: '1 INJECTION in 1 VIAL, PHARMACY BULK PACKAGE', isMultiDose: false })
		),
		'Bulk packaging'
	);
	assert.equal(
		packagingClass(row({ description: '8 CAPSULE in 1 PAIL (81964-350-98)' })),
		'Bulk packaging'
	);
});

test('text that is not package text is not specified', () => {
	assert.equal(
		packagingClass(row({ description: 'Ampicillin Sodium', size: null })),
		'Not specified'
	);
});

test('package size omits single- and multi-dose container qualifiers', () => {
	assert.equal(
		packageSize(
			row({
				size: { kind: 'volume', value: 5, unit: 'mL', container: 'VIAL, MULTI-DOSE', packQty: 1 }
			})
		),
		'5mL Vial'
	);
	assert.equal(
		packageSize(
			row({
				size: { kind: 'volume', value: 5, unit: 'mL', container: 'VIAL, SINGLE-DOSE', packQty: 1 }
			})
		),
		'5mL Vial'
	);
});

test('buildTree nests levels and leaves rows at the last level', () => {
	const rows = [
		row({ ndc: '1', description: '100 CAPSULE in 1 BLISTER PACK' }),
		row({ ndc: '2' }),
		row({
			ndc: '3',
			routes: ['INTRAVENOUS'],
			doseForm: 'INJECTION, SOLUTION',
			formularyItem: 'Cefazolin'
		})
	];
	const tree = buildTree(rows, ['routeClass', 'routeForm', 'packaging']);
	assert.deepEqual(
		tree.map((node) => [node.label, node.count]),
		[
			['Enteral', 2],
			['Parenteral', 1]
		]
	);
	const oral = tree[0].children[0];
	assert.equal(oral.label, 'Oral Capsule');
	assert.deepEqual(
		oral.children.map((node) => node.label),
		['Bulk packaging', 'Unit-dose packaging']
	);
	assert.deepEqual(
		oral.children[1].rows.map((item) => item.ndc),
		['1']
	);
	assert.equal(oral.rows.length, 0);
});

test('missing values bucket last and multi-values repeat', () => {
	const tree = buildTree(
		[
			row({ ndc: '1', labeler: null }),
			row({
				ndc: '2',
				ingredients: [
					{ name: 'A', strength: null },
					{ name: 'B', strength: null }
				]
			})
		],
		['ingredient']
	);
	assert.deepEqual(
		tree.map((node) => node.label),
		['A', 'Amoxicillin', 'B']
	);
	const combined = buildTree(
		[
			row({ ndc: '1', ingredients: [{ name: 'A', strength: null }] }),
			row({
				ndc: '2',
				ingredients: [
					{ name: 'B', strength: null },
					{ name: 'A', strength: null }
				]
			})
		],
		['ingredientCombo']
	);
	assert.deepEqual(
		combined.map((node) => [node.label, node.rows.map((item) => item.ndc)]),
		[
			['A', ['1']],
			['A / B', ['2']]
		]
	);
	const byLabeler = buildTree([row({ labeler: null }), row({})], ['labeler']);
	assert.equal(byLabeler.at(-1)!.label, NOT_SPECIFIED);
});

test('parseLevels drops unknown and duplicate keys', () => {
	assert.deepEqual(parseLevels('route,bogus,route,labeler'), ['route', 'labeler']);
	assert.deepEqual(parseLevels(''), []);
});

test('PARENTERAL is not enteral, and child levels see only the parent route', () => {
	assert.equal(routeClass('PARENTERAL'), 'Parenteral');
	const tree = buildTree(
		[row({ routes: ['INTRAMUSCULAR', 'INTRAVENOUS', 'ORAL'], doseForm: 'SOLUTION' })],
		['routeClass', 'routeForm']
	);
	assert.deepEqual(
		tree.map((node) => [node.label, node.children.map((child) => child.label)]),
		[
			['Enteral', ['Oral Solution']],
			['Parenteral', ['Intramuscular Solution', 'Intravenous Solution']]
		]
	);
});

test('hierarchy combines lyophilized powder for solution with powder for solution', () => {
	assert.equal(
		hierarchyDoseForm('INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION'),
		'Injection, Powder, For Solution'
	);
	const tree = buildTree(
		[
			row({ ndc: '1', doseForm: 'INJECTION, POWDER, FOR SOLUTION' }),
			row({ ndc: '2', doseForm: 'INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION' }),
			row({ ndc: '3', doseForm: 'INJECTION, SOLUTION' })
		],
		['doseForm']
	);
	assert.deepEqual(
		tree.map((node) => [node.label, node.count]),
		[
			['Injection, Powder, For Solution', 2],
			['Injection, Solution', 1]
		]
	);
	const routeFormTree = buildTree(
		[
			row({ ndc: '1', routes: ['INTRAVENOUS'], doseForm: 'INJECTION, POWDER, FOR SOLUTION' }),
			row({
				ndc: '2',
				routes: ['INTRAVENOUS'],
				doseForm: 'INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION'
			})
		],
		['routeForm']
	);
	assert.deepEqual(
		routeFormTree.map((node) => [node.label, node.count]),
		[['Intravenous Injection, Powder, For Solution', 2]]
	);
});

test('combination dose display: each, sum in one unit, or a single ingredient', () => {
	const combo = row({
		ingredients: [
			{ name: 'AMOXICILLIN', strength: '875 mg' },
			{ name: 'CLAVULANATE', strength: '0.125 g' }
		]
	});
	assert.equal(comboKey(combo), 'Amoxicillin / Clavulanate');
	assert.equal(strengthOf(combo), '875mg / 125mg');
	assert.equal(strengthOf({ ...combo, doseDisplay: { mode: 'sum' } }), '1g total');
	assert.equal(
		strengthOf({ ...combo, doseDisplay: { mode: 'single', ingredient: 'Clavulanate' } }),
		'125mg'
	);
	assert.equal(summedStrength(['5 mg/5 mL', '1 mg/mL']), null);
	assert.equal(summedStrength(['250 mcg/mL', '0.25 mg/mL']), '500mcg/mL');
	assert.equal(summedStrength(['10 mg', '5 [iU]']), null);
	assert.equal(summedStrength(['2 g/1', '.25 g/1']), '2.25g');
});

test('equal strengths share one node however they are written', () => {
	assert.equal(normalizeStrength('1 g/1'), '1g');
	assert.equal(normalizeStrength('1000 mg/1'), '1g');
	assert.equal(normalizeStrength('1 g'), '1g');
	assert.equal(normalizeStrength('1.13 g/1'), '1.13g');
	assert.equal(normalizeStrength('500 mg/1'), '500mg');
	assert.equal(normalizeStrength('0.5 g'), '500mg');
	assert.equal(normalizeStrength('1000 mg/10 mL'), '1g/10mL');
	assert.equal(normalizeStrength('0.5 mg/mL'), '0.5mg/mL');
	assert.equal(normalizeStrength('250 mcg/mL'), '250mcg/mL');
	assert.equal(normalizeStrength('1000 mcg'), '1mg');
	assert.equal(normalizeStrength('5 [iU]/mL'), '5[iu]/mL');
	const cefepime = (strength: string, ndc: string) =>
		row({ ndc, ingredients: [{ name: 'CEFEPIME HYDROCHLORIDE', strength }] });
	const tree = buildTree(
		[
			cefepime('1 g/1', '1'),
			cefepime('1000 mg/1', '2'),
			cefepime('1 g', '3'),
			cefepime('2 g/1', '4')
		],
		['ingredient', 'strength']
	);
	assert.deepEqual(
		tree[0].children.map((node) => [node.label, node.count]),
		[
			['1g', 3],
			['2g', 1]
		]
	);
});

test('a merging level absorbs an only child, radix-tree style', () => {
	const thiamine = (ndc: string, routes: string[], ingredients: FormularyRow['ingredients']) =>
		row({ ndc, routes, ingredients, formularyItem: ndc });
	const rows = [
		thiamine('1', ['INTRAVENOUS'], [{ name: 'THIAMINE', strength: '100 mg/mL' }]),
		thiamine('2', ['ORAL'], [{ name: 'THIAMINE', strength: '200 mg/1' }]),
		thiamine(
			'3',
			['ORAL'],
			[
				{ name: 'THIAMINE', strength: '200 mg/1' },
				{ name: 'FOLIC ACID', strength: '1 mg/1' }
			]
		)
	];
	const read = (nodes: ReturnType<typeof buildTree>): unknown[] =>
		nodes.map((node) => {
			const label = [...(node.merged ?? []).map((part) => part.label), node.label].join(' – ');
			return node.children.length ? [label, read(node.children)] : label;
		});

	assert.deepEqual(read(buildTree(rows, ['route~', 'ingredientCombo', 'strength'])), [
		['Intravenous route – Thiamine', ['100mg/mL']],
		[
			'Oral route',
			[
				['Folic Acid / Thiamine', ['1mg / 200mg']],
				['Thiamine', ['200mg']]
			]
		]
	]);
	assert.deepEqual(read(buildTree(rows, ['route~', 'ingredientCombo~', 'strength'])), [
		'Intravenous route – Thiamine – 100mg/mL',
		['Oral route', ['Folic Acid / Thiamine – 1mg / 200mg', 'Thiamine – 200mg']]
	]);

	const [iv] = buildTree(rows, ['route~', 'ingredientCombo~', 'strength']);
	assert.deepEqual(
		iv.merged?.map((part) => part.dimension),
		['route', 'ingredientCombo']
	);
	assert.equal(iv.dimension, 'strength');
	assert.deepEqual(
		iv.rows.map((item) => item.ndc),
		['1']
	);
});

test('parseLevels keeps merge marks and drops a dimension given twice', () => {
	assert.deepEqual(parseLevels('route~,route,bogus~,labeler'), ['route~', 'labeler']);
});

test('equivalence groups merge sibling values into their display', () => {
	const rows = [
		row({ ndc: '1', doseForm: 'TABLET, COATED' }),
		row({ ndc: '2', doseForm: 'TABLET, FILM COATED' }),
		row({ ndc: '3', doseForm: 'Tablet, film-coated' }),
		row({ ndc: '4', doseForm: 'TABLET' })
	];
	const equivalenceGroups = [
		{ dimension: 'doseForm', display: 'Tablet, Coated', members: ['Tablet, Film Coated'] }
	];
	const tree = buildTree(rows, ['doseForm'], { equivalenceGroups });
	assert.deepEqual(
		tree.map((node) => [node.label, node.count, node.equivalent]),
		[
			['Tablet', 1, undefined],
			['Tablet, Coated', 3, ['Tablet, Film Coated', 'Tablet, Film-Coated']]
		]
	);
	// A dose-form group also merges the form within Route + form.
	assert.deepEqual(
		buildTree(rows, ['routeForm'], { equivalenceGroups }).map((node) => [node.label, node.count]),
		[
			['Oral Tablet', 1],
			['Oral Tablet, Coated', 3]
		]
	);
});

test('a route group narrows rows to every route it gathers', () => {
	const rows = [row({ routes: ['INTRAVENOUS', 'INTRAMUSCULAR', 'SUBCUTANEOUS'] })];
	const tree = buildTree(rows, ['route', 'routeForm'], {
		equivalenceGroups: [
			{
				dimension: 'route',
				display: 'Injection',
				members: ['Intravenous route', 'Intramuscular route']
			}
		]
	});
	assert.deepEqual(
		tree.map((node) => [node.label, node.children.map((child) => child.label)]),
		[
			['Injection', ['Intramuscular Capsule', 'Intravenous Capsule']],
			['Subcutaneous route', ['Subcutaneous Capsule']]
		]
	);
});

test('the container dose type beats the isMultiDose flag when they disagree', () => {
	assert.equal(
		packagingClass(
			row({
				description: '1 VIAL, SINGLE-DOSE in 1 CARTON / 1 mL in 1 VIAL, SINGLE-DOSE',
				isMultiDose: true
			})
		),
		'Unit-dose packaging'
	);
	assert.equal(
		packagingClass(
			row({
				description: '1 VIAL, MULTI-DOSE in 1 CARTON / 10 mL in 1 VIAL, MULTI-DOSE',
				isMultiDose: false
			})
		),
		'Bulk packaging'
	);
});

test('only the innermost container decides, wherever the outer ones sit', () => {
	for (const [description, expected] of [
		// A bag of vials is vials.
		['25 VIAL in 1 BAG / 2 mL in 1 VIAL', 'Unit-dose packaging'],
		// A blister in a carton, a bottle in a box.
		['50 BLISTER PACK in 1 CARTON / 1 TABLET in 1 BLISTER PACK', 'Unit-dose packaging'],
		['1 BOTTLE in 1 BOX / 473 mL in 1 BOTTLE', 'Bulk packaging'],
		['1 BOX in 1 CASE / 100 PACKET in 1 BOX', 'Bulk packaging'],
		// A trailing package NDC does not hide the container.
		[
			'10 AMPULE in 1 CARTON (0409-1234-10)  / 1 mL in 1 AMPULE (0409-1234-01)',
			'Unit-dose packaging'
		]
	] as const)
		assert.equal(packagingClass(row({ description, isMultiDose: false })), expected, description);
});

test('patient-specific containers are unit dose, stock containers bulk', () => {
	for (const description of [
		'1 SYRINGE, GLASS in 1 CARTON / 1 mL in 1 SYRINGE, GLASS',
		'5 PEN in 1 CARTON / 3 mL in 1 PEN',
		'5 CARTRIDGE in 1 CARTON / 3 mL in 1 CARTRIDGE',
		'100 CUP, UNIT-DOSE in 1 CASE / 15 mL in 1 CUP, UNIT-DOSE',
		'1 POUCH in 1 CARTON / 1 PATCH in 1 POUCH',
		'30 TABLET in 1 BOTTLE, UNIT-DOSE'
	])
		assert.equal(packagingClass(row({ description })), 'Unit-dose packaging', description);
	for (const description of [
		'100 CAPSULE in 1 BOTTLE, PLASTIC',
		'5 mL in 1 BOTTLE, DROPPER',
		'30 g in 1 TUBE',
		'500 g in 1 JAR'
	])
		assert.equal(packagingClass(row({ description })), 'Bulk packaging', description);
});

test('a vial with no dose type and no flag is not guessed', () => {
	assert.equal(
		packagingClass(
			row({
				description: '10 VIAL in 1 CARTON / 10 mL in 1 VIAL (0409-1234-01)',
				isMultiDose: null
			})
		),
		NOT_SPECIFIED
	);
	// Unknown containers stay unknown rather than defaulting to bulk.
	assert.equal(
		packagingClass(
			row({ description: '1 INHALER in 1 CARTON / 200 AEROSOL, METERED in 1 INHALER' })
		),
		NOT_SPECIFIED
	);
});

test('without package text, the parsed size container decides', () => {
	assert.equal(
		packagingClass(
			row({
				description: null,
				size: { kind: 'volume', value: 2, unit: 'mL', container: 'AMPULE', packQty: 10 }
			})
		),
		'Unit-dose packaging'
	);
	assert.equal(packagingClass(row({ description: null, size: null })), NOT_SPECIFIED);
});

test('a container of many solid doses is bulk', () => {
	for (const description of [
		'1 BOTTLE in 1 CARTON / 100 TABLET in 1 CONTAINER',
		'1000 TABLET in 1 BAG (1234-5678-90)'
	])
		assert.equal(packagingClass(row({ description })), 'Bulk packaging', description);
	// A premix bag, one tablet in a container, or a unit-dose container are not.
	for (const description of [
		'12 BAG in 1 CARTON / 750 mL in 1 BAG',
		'30 CONTAINER in 1 BOX / 1 TABLET in 1 CONTAINER',
		'1 CASE in 1 BOX / 100 TABLET in 1 CONTAINER, UNIT-DOSE'
	])
		assert.equal(packagingClass(row({ description })), 'Unit-dose packaging', description);
});

test('injectables are classed SDV, MDV, pharmacy bulk, RTU or PFS', () => {
	const injectable = (description: string, isMultiDose: boolean | null = null) =>
		packagingClass(
			row({ description, isMultiDose, routes: ['INTRAVENOUS'], doseForm: 'INJECTION, SOLUTION' })
		);
	for (const [description, expected] of [
		['10 VIAL, SINGLE-DOSE in 1 CARTON / 10 mL in 1 VIAL, SINGLE-DOSE', 'SDV'],
		['10 AMPULE in 1 CARTON / 1 mL in 1 AMPULE', 'Ampule'],
		['1 VIAL, MULTI-DOSE in 1 CARTON / 30 mL in 1 VIAL, MULTI-DOSE', 'MDV'],
		[
			'1 VIAL, PHARMACY BULK PACKAGE in 1 CARTON / 100 mL in 1 VIAL, PHARMACY BULK PACKAGE',
			'Pharmacy Bulk Packaging'
		],
		['1 INJECTION in 1 VIAL, PHARMACY BULK PACKAGE', 'Pharmacy Bulk Packaging'],
		['12 BAG in 1 CARTON / 750 mL in 1 BAG', 'RTU'],
		['24 CONTAINER in 1 CASE / 50 mL in 1 CONTAINER', 'RTU'],
		['10 SYRINGE in 1 CARTON / 1 mL in 1 SYRINGE, GLASS', 'PFS'],
		['5 PEN in 1 CARTON / 3 mL in 1 PEN', 'PFS'],
		['10 VIAL in 1 CARTON / 10 mL in 1 VIAL', NOT_SPECIFIED]
	] as const)
		assert.equal(injectable(description), expected, description);
	// A plain vial takes its dose type from the flag; the container's own beats it.
	const vial = '10 VIAL in 1 TRAY / 100 mL in 1 VIAL';
	assert.equal(injectable(vial, false), 'SDV');
	assert.equal(injectable(vial, true), 'MDV');
	assert.equal(injectable('1 mL in 1 VIAL, SINGLE-DOSE', true), 'SDV');
	// A dose form is enough without a parenteral route.
	assert.equal(
		packagingClass(
			row({ description: '1 mL in 1 VIAL, MULTI-DOSE', routes: [], doseForm: 'INJECTION' })
		),
		'MDV'
	);
});

test('a "(Bulk)" item is pharmacy bulk and a bottle of powder is not RTU', () => {
	const powder = (formularyItem: string, description: string, isMultiDose: boolean | null = null) =>
		packagingClass(
			row({
				formularyItem,
				description,
				isMultiDose,
				size: null,
				routes: ['INTRAVENOUS'],
				doseForm: 'INJECTION, POWDER, FOR SOLUTION'
			})
		);
	const pipTazoBulk = 'piperacillin 36000 MG / tazobactam 4500 MG Injection (Bulk)';
	const ampBulk = 'ampicillin 10000 MG Injection (Bulk)';
	for (const [formularyItem, description, isMultiDose] of [
		// 63323-304-74, 25021-197-99: bulk powder in a bottle.
		[pipTazoBulk, '1 BOTTLE in 1 CARTON (63323-304-74)  / 180 mL in 1 BOTTLE', null],
		[ampBulk, '1 BOTTLE in 1 CARTON (25021-197-99)  / 100 mL in 1 BOTTLE', null],
		// 72485-423-10: bulk powder whose only container is the carton.
		[ampBulk, '1 INJECTION, POWDER, FOR SOLUTION in 1 CARTON (72485-423-10)', null],
		// 00781-3409-46: no package text, only a name.
		[ampBulk, 'Ampicillin Sodium', false]
	] as const)
		assert.equal(
			powder(formularyItem, description, isMultiDose),
			'Pharmacy Bulk Packaging',
			description
		);
	// 55150-179-99: a bottle of powder that is not a bulk product needs mixing, so not RTU.
	assert.equal(
		powder(
			'ampicillin 2000 MG / sulbactam 1000 MG Injection',
			'10 BOTTLE in 1 BOX (55150-179-99)  / 1 INJECTION, POWDER, FOR SOLUTION in 1 BOTTLE'
		),
		NOT_SPECIFIED
	);
	// 0264-3155-11: a dual-chamber powder container is ready to use once activated.
	assert.equal(
		powder(
			'ceftriaxone 2000 MG Injection',
			'24 CONTAINER in 1 CASE (0264-3155-11)  / 50 mL in 1 CONTAINER'
		),
		'RTU'
	);
});

test('strength labels follow display rules; grouping keys do not', () => {
	const rules = [
		{
			ingredient: 'epinephrine',
			withIngredients: ['lidocaine'],
			doseForm: 'Injection',
			style: 'ratio' as const
		},
		{
			ingredient: 'lidocaine',
			withIngredients: [],
			doseForm: 'Injection',
			style: 'percent' as const
		}
	];
	const lidoEpi = row({
		displayTitle: 'Epinephrine 0.01 MG/ML / Lidocaine Hydrochloride 10 MG/ML Injectable Solution',
		doseForm: 'INJECTION, SOLUTION',
		ingredients: [
			{ name: 'LIDOCAINE HYDROCHLORIDE', strength: '10 mg/mL' },
			{ name: 'EPINEPHRINE', strength: '0.01 mg/mL' }
		]
	});
	assert.equal(strengthOf(lidoEpi), '0.01mg/mL / 10mg/mL');
	assert.equal(strengthOf(lidoEpi, rules), '1:100,000 / 1%');
	// A total is derived, so it keeps its units.
	assert.equal(strengthOf({ ...lidoEpi, doseDisplay: { mode: 'sum' } }, rules), '10.01mg/mL total');
	assert.equal(
		strengthOf({ ...lidoEpi, doseDisplay: { mode: 'single', ingredient: 'Epinephrine' } }, rules),
		'1:100,000'
	);
});

test("an item's ingredient order reorders its combo label and strengths, never its key", () => {
	const amoxClav = row({
		ingredients: [
			{ name: 'Amoxicillin', strength: '875 MG' },
			{ name: 'Clavulanate Potassium', strength: '125 MG' }
		]
	});
	assert.equal(comboKey(amoxClav), 'Amoxicillin / Clavulanate');
	assert.equal(
		orderedComboLabel('Amoxicillin / Clavulanate', ['clavulanate']),
		'Clavulanate / Amoxicillin'
	);
	assert.equal(orderedComboLabel('Amoxicillin / Clavulanate', []), 'Amoxicillin / Clavulanate');
	assert.equal(strengthOf(amoxClav), '875mg / 125mg');
	assert.equal(strengthOf(amoxClav, [], ['clavulanate']), '125mg / 875mg');
});

test("siblings sort by the label they show, with their items' ingredient order applied", () => {
	const combo = (id: string, a: string, b: string, order?: string[]) =>
		row({
			formularyItemId: id,
			ndc: id,
			ingredients: [
				{ name: a, strength: '5 MG' },
				{ name: b, strength: '325 MG' }
			],
			ingredientOrder: order
		});
	const tree = buildTree(
		[
			combo('1', 'Hydrocodone', 'Acetaminophen', ['hydrocodone', 'acetaminophen']),
			combo('2', 'Codeine', 'Acetaminophen'),
			combo('3', 'Ibuprofen', 'Famotidine')
		],
		['ingredientCombo']
	);
	assert.deepEqual(
		tree.map((node) => node.label),
		['Acetaminophen / Codeine', 'Famotidine / Ibuprofen', 'Acetaminophen / Hydrocodone']
	);
});

test('normalizeStrength groups SPL bulk-package strengths with their clean spelling', () => {
	assert.equal(normalizeStrength('5g/1VIAL,PHARMACYBULKPACKAGE'), '5g');
	assert.equal(normalizeStrength('10 g/1 VIAL, PHARMACY BULK PACKAGE'), '10g');
	assert.equal(normalizeStrength('100 mg/ML'), '100mg/mL');
	assert.equal(normalizeStrength('500 MG/10 ML'), '500mg/10mL');
});

test('strength reads a package row by its gross contents and flags a bare concentration', () => {
	const strength = DIMENSIONS.find((dimension) => dimension.key === 'strength')!;
	const ingredients = [{ name: 'VANCOMYCIN', strength: '100 mg/mL' }];
	assert.deepEqual(
		strength.values(row({ ingredients, contents: [{ name: 'VANCOMYCIN', strength: '10000 mg' }] })),
		['10g']
	);
	assert.deepEqual(strength.values(row({ ingredients, concentrationOnly: true })), [
		'100mg/mL (package volume unknown)'
	]);
});

test('the merged summary distinguishes equal totals and retains the container when dose type is unknown', () => {
	const rows = [50, 250, 500].map((ml) =>
		row({
			ndc: String(ml),
			doseForm: 'INJECTION, SOLUTION',
			description: `${ml} mL in 1 VIAL`,
			ingredients: [{ name: 'Dextrose', strength: '25 g' }],
			contents: [{ name: 'Dextrose', strength: `25 g/${ml} mL` }]
		})
	);
	const tree = buildTree(rows, [
		'ingredientCombo',
		'doseForm',
		'strength~',
		'doseType',
		'packaging'
	]);
	const strengths = tree[0].children[0].children;
	assert.equal(strengths.length, 3);
	for (const node of strengths) {
		assert.equal(node.label, NOT_SPECIFIED);
		assert.equal(node.children[0].label, 'Vial');
		assert.equal(node.count, 1);
	}
	assert.equal(parseUnitOfUse('30 CASE in 1 BOTTLE (50090-4458-1) / 24 mL in 1 CASE'), null);
});

test('filtering out the carton preserves sibling evidence, but two unknown sizes never match', () => {
	const inner = row({
		ndc: '00641628501',
		doseForm: 'INJECTION',
		description: '10 mL in 1 VIAL',
		size: { kind: 'volume', unit: 'mL', value: 10, container: 'VIAL', packQty: 1 }
	});
	const carton = { ...inner, ndc: '00641628510', isMultiDose: true };
	const filtered = (size: typeof inner.size) =>
		buildTree([{ ...inner, size }], ['doseType'], {
			doseEvidence: [
				{ ...inner, size },
				{ ...carton, size }
			]
		})[0].label;
	assert.equal(filtered(inner.size), 'Multi-dose');
	assert.equal(filtered(null), NOT_SPECIFIED);
});
