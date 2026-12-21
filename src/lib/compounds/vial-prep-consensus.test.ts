import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	rowsWithListedRoute,
	parseAdoptedVialPrep,
	sameConsensusStep,
	vialPrepConsensus,
	type VialPrepPackage
} from './vial-prep-consensus';
import type { ProseReconstitution } from '../labels/dry-fill-volume';

const row = (
	diluentMl: number,
	mgPerMl: number | null,
	over: Partial<ProseReconstitution> = {}
) => ({
	vialMassMg: 1000,
	diluentMl,
	concentrations: mgPerMl === null ? [] : [{ name: null, mgPerMl }],
	...over
});
const pkg = (
	id: string,
	rows: ProseReconstitution[],
	isDryFill: boolean | null = true
): VialPrepPackage => ({
	packageId: id,
	ndc: id,
	title: id,
	isDryFill,
	reconstitution: rows
});

test('ready-to-use packages need no preparation', () => {
	assert.equal(vialPrepConsensus([pkg('a', [], false)]).status, 'not-needed');
});

test('every vial agreeing on a step is consensus', () => {
	const result = vialPrepConsensus([
		pkg('a', [
			row(9.6, 100, { diluents: ['SWFI', 'NS'], routes: ['IV'] }),
			row(2.1, 350, { routes: ['IM'] })
		]),
		pkg('b', [row(9.6, 100, { diluents: ['SWFI'] })])
	]);
	assert.equal(result.status, 'consensus');
	assert.deepEqual('steps' in result && result.steps, [
		{
			vialMassMg: 1000,
			diluentMl: 9.6,
			concentrationMgPerMl: 100,
			diluents: ['SWFI'],
			routes: ['IV']
		}
	]);
});

test('different volumes or concentrations conflict', () => {
	assert.equal(
		vialPrepConsensus([pkg('a', [row(9.6, 100)]), pkg('b', [row(10, 95)])]).status,
		'conflict'
	);
	assert.equal(
		vialPrepConsensus([pkg('a', [row(10, 100)]), pkg('b', [row(10, 95)])]).status,
		'conflict'
	);
});

test('disjoint diluents conflict', () => {
	const result = vialPrepConsensus([
		pkg('a', [row(2.1, 350, { diluents: ['lidocaine 1%'] })]),
		pkg('b', [row(2.1, 350, { diluents: ['SWFI'] })])
	]);
	assert.equal(result.status, 'conflict');
});

test('a dry fill without an instruction makes the consensus partial', () => {
	const result = vialPrepConsensus([pkg('a', [row(9.6, 100)]), pkg('b', [])]);
	assert.equal(result.status, 'partial');
	assert.deepEqual('missing' in result && result.missing.map((p) => p.packageId), ['b']);
});

test('ready-to-use packages do not vote', () => {
	const result = vialPrepConsensus([pkg('a', [row(9.6, 100)]), pkg('rtu', [], false)]);
	assert.equal(result.status, 'consensus');
});

test('bottle rows are not vial preparation', () => {
	assert.equal(
		vialPrepConsensus([pkg('a', [row(90, 40, { bottle: true })], null)]).status,
		'not-needed'
	);
});

const step = {
	vialMassMg: 1000,
	diluentMl: 9.6,
	concentrationMgPerMl: 100,
	diluents: ['SWFI'],
	routes: []
};

test('an adopted step reads back, and junk does not', () => {
	const stored = { step, ndcs: ['1'], adoptedAt: '2026-11-02T00:00:00.000Z' };
	assert.deepEqual(parseAdoptedVialPrep(JSON.parse(JSON.stringify(stored))), stored);
	assert.equal(parseAdoptedVialPrep(null), null);
	assert.equal(parseAdoptedVialPrep({ step: {}, ndcs: [], adoptedAt: 'x' }), null);
});

test('steps compare on volume, concentration, diluents and routes', () => {
	assert.ok(sameConsensusStep(step, { ...step, diluentMl: 9.61 }));
	assert.ok(!sameConsensusStep(step, { ...step, concentrationMgPerMl: 95 }));
	assert.ok(!sameConsensusStep(step, { ...step, diluents: ['NS'] }));
});

test("the compound's route sets aside label steps for other routes", () => {
	const ceftriaxone = [
		pkg('a', [row(9.6, 100, { routes: ['IV'] }), row(2.1, 350, { routes: ['IM'] }), row(5, 200)]),
		pkg('b', [row(9.6, 100, { routes: ['IV'] }), row(2.1, 350, { routes: ['IM'] }), row(5, 200)])
	];
	const steps = (route: 'IV' | 'IM' | null) => {
		const result = vialPrepConsensus(ceftriaxone, route);
		return 'steps' in result ? result.steps.map((step) => step.diluentMl) : [];
	};
	assert.deepEqual(steps(null), [9.6, 2.1, 5]);
	assert.deepEqual(steps('IV'), [9.6, 5]);
	assert.deepEqual(steps('IM'), [2.1, 5]);
});

test('a vial whose label covers only other routes is missing for this one', () => {
	const result = vialPrepConsensus(
		[pkg('a', [row(9.6, 100, { routes: ['IV'] })]), pkg('b', [row(2.1, 350, { routes: ['IM'] })])],
		'IV'
	);
	assert.equal(result.status, 'partial');
	assert.deepEqual('missing' in result && result.missing.map((p) => p.ndc), ['b']);
});

import { vialPrepVariants } from './vial-prep-consensus';

const stated = (packages: VialPrepPackage[]) => {
	const result = vialPrepVariants(packages);
	assert.equal(result.status, 'stated');
	return result as Extract<typeof result, { status: 'stated' }>;
};

test('variants: all ready-to-use needs no preparation', () => {
	assert.deepEqual(vialPrepVariants([pkg('a', [], false)]), {
		status: 'not-needed',
		readyToUse: ['a']
	});
});

test('variants: agreeing labels are one unanimous variant', () => {
	const result = stated([
		pkg('a', [row(9.6, 100)]),
		pkg('b', [row(9.6, 100)]),
		pkg('c', [], false)
	]);
	assert.equal(result.groups.length, 1);
	assert.equal(result.groups[0].route, null);
	assert.equal(result.groups[0].status, 'unanimous');
	assert.deepEqual(result.groups[0].variants[0].ndcs, ['a', 'b']);
	assert.deepEqual(result.readyToUse, ['c']);
});

test('variants: a different volume splits, most-stated first, and flags the field', () => {
	const group = stated([
		pkg('a', [row(10, 95)]),
		pkg('b', [row(9.6, 100)]),
		pkg('c', [row(9.6, 100)])
	]).groups[0];
	assert.equal(group.status, 'split');
	assert.deepEqual(
		group.variants.map((v) => v.ndcs),
		[['b', 'c'], ['a']]
	);
	assert.deepEqual(group.differs[1], { diluentMl: true, concentration: true, diluents: false });
});

test('variants: concentration-only difference flags only concentration', () => {
	const group = stated([pkg('a', [row(9.6, 100)]), pkg('b', [row(9.6, 90)])]).groups[0];
	assert.equal(group.variants.length, 2);
	assert.deepEqual(group.differs[1], { diluentMl: false, concentration: true, diluents: false });
});

test('variants: routes group separately; route-less steps get their own group', () => {
	const result = stated([
		pkg('a', [row(9.6, 100, { routes: ['IV'] }), row(2.1, 350, { routes: ['IM'] })]),
		pkg('b', [row(9.6, 100)])
	]);
	assert.deepEqual(
		result.groups.map((g) => g.route),
		['IV', 'IM', null]
	);
	// b states a route-less step, so it is not missing from the routed groups.
	assert.deepEqual(
		result.groups.map((g) => g.missing),
		[[], [], []]
	);
	assert.deepEqual(result.groups[2].variants[0].ndcs, ['b']);
});

test('variants: an IM-only label leaves the IV group incomplete', () => {
	const result = stated([
		pkg('a', [row(9.6, 100, { routes: ['IV'] })]),
		pkg('b', [row(2.1, 350, { routes: ['IM'] })])
	]);
	const iv = result.groups.find((g) => g.route === 'IV')!;
	assert.equal(iv.status, 'incomplete');
	assert.deepEqual(iv.missing, ['b']);
});

test('variants: a dry fill with no instruction is reported missing', () => {
	const result = stated([pkg('a', [row(9.6, 100)]), pkg('b', [])]);
	assert.deepEqual(result.missing, ['b']);
	assert.equal(result.groups[0].status, 'incomplete');
});

test('variants: two steps every label states are alternatives, not a split', () => {
	const group = stated([
		pkg('a', [row(2.1, 350, { routes: ['IM'] }), row(3.6, 250, { routes: ['IM'] })]),
		pkg('b', [row(2.1, 350, { routes: ['IM'] }), row(3.6, 250, { routes: ['IM'] })])
	]).groups[0];
	assert.equal(group.status, 'unanimous');
	assert.deepEqual(group.differs[1], { diluentMl: false, concentration: false, diluents: false });
});

test('variants: a route-less step beside routed ones is unassigned', () => {
	const result = stated([pkg('a', [row(9.6, 100, { routes: ['IV'] })]), pkg('b', [row(50, 20)])]);
	assert.equal(result.groups.find((g) => g.route === null)!.status, 'unassigned');
});

test('variants: oral bottles of different sizes are PO steps that do not disagree', () => {
	const bottle = (waterMl: number, bottleMl: number) => ({
		vialMassMg: null,
		diluentMl: waterMl,
		concentrations: [],
		finalVolumeMl: bottleMl,
		bottle: true as const,
		routes: ['PO' as const],
		diluents: ['distilled water']
	});
	const result = stated([
		pkg('a', [bottle(47, 80)]),
		pkg('b', [bottle(90, 150)]),
		pkg('c', [bottle(47, 80)])
	]);
	assert.equal(result.groups.length, 1);
	const [po] = result.groups;
	assert.equal(po.route, 'PO');
	assert.equal(po.status, 'unanimous');
	assert.deepEqual(
		po.variants.map((v) => [v.step.bottleMl, v.ndcs.length, v.of]),
		[
			[80, 2, 2],
			[150, 1, 1]
		]
	);
	assert.deepEqual(po.variants[0].step.diluents, ['distilled water']);
});

test('variants: two labels disagreeing on one bottle size are a split', () => {
	const bottle = (waterMl: number) => ({
		vialMassMg: null,
		diluentMl: waterMl,
		concentrations: [],
		finalVolumeMl: 100,
		bottle: true as const,
		routes: ['PO' as const]
	});
	const [po] = stated([pkg('a', [bottle(60)]), pkg('b', [bottle(75)])]).groups;
	assert.equal(po.status, 'split');
	assert.deepEqual(po.differs[1].diluentMl, true);
});

const bulkRow = row(95, 100, { vialMassMg: 10000 });
const listedPkg = (routes: string[], extra: Partial<ProseReconstitution> = {}) => ({
	packageId: 'p',
	ndc: '1',
	title: '1',
	isDryFill: true,
	reconstitution: [{ ...bulkRow, ...extra } as ProseReconstitution],
	routes
});

test('a routeless vial row takes the single listed parenteral route', () => {
	assert.deepEqual(rowsWithListedRoute(listedPkg(['INTRAVENOUS']))[0].routes, ['IV']);
	assert.deepEqual(rowsWithListedRoute(listedPkg(['INTRAVENOUS', 'ORAL']))[0].routes, ['IV']);
});

test('several listed parenteral routes leave a routeless row unassigned', () => {
	assert.equal(
		rowsWithListedRoute(listedPkg(['INTRAVENOUS', 'INTRAMUSCULAR']))[0].routes,
		undefined
	);
});

test('a route the label states is kept', () => {
	assert.deepEqual(rowsWithListedRoute(listedPkg(['INTRAVENOUS'], { routes: ['IM'] }))[0].routes, [
		'IM'
	]);
});

test('an oral bottle row takes PO when it is listed', () => {
	assert.deepEqual(rowsWithListedRoute(listedPkg(['ORAL'], { bottle: true }))[0].routes, ['PO']);
});

test('a bulk vial listed IV groups under IV, not "route not stated"', () => {
	const prep = vialPrepVariants([listedPkg(['INTRAVENOUS'])]);
	assert.deepEqual(prep.status === 'stated' && prep.groups.map((g) => g.route), ['IV']);
});

test('variants: different vial sizes are different containers, not a split', () => {
	// Pip/tazo bulk vials: 13.5 g takes 51 mL, 40.5 g takes 152 mL, both to 225 mg/mL.
	const small = (id: string) => pkg(id, [row(51, 225, { vialMassMg: 13500 })]);
	const large = (id: string) => pkg(id, [row(152, 225, { vialMassMg: 40500 })]);
	const group = stated([small('a'), small('b'), large('c')]).groups[0];
	assert.equal(group.status, 'unanimous');
	assert.deepEqual(
		group.variants.map((v) => [v.step.vialMassMg, v.step.diluentMl, v.ndcs, v.of]),
		[
			[13500, 51, ['a', 'b'], 2],
			[40500, 152, ['c'], 1]
		]
	);
	assert.ok(group.differs.every((d) => !d.diluentMl && !d.concentration && !d.diluents));
});

test('variants: two labels for one vial size still split', () => {
	const group = stated([
		pkg('a', [row(51, 225, { vialMassMg: 13500 })]),
		pkg('b', [row(152, 225, { vialMassMg: 13500 })])
	]).groups[0];
	assert.equal(group.status, 'split');
	assert.equal(group.differs[1].diluentMl, true);
});
