import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReconstitutionProse, tableContextFromProse } from './dry-fill-volume';
import { parseReconstitutionTable } from './reconstitution';

const steps = (text: string) =>
	parseReconstitutionProse(text).map((r) => [
		r.vialMassMg,
		r.diluentMl,
		r.finalVolumeMl ?? null,
		r.concentrations.map((c) => c.mgPerMl)
	]);

test('each volume pairs with the vial named as its own destination (nafcillin)', () => {
	assert.deepEqual(
		steps(
			'For Intramuscular Use Reconstitute with Sterile Water for Injection; add 3.4 mL to the 1 g vial for 4 mL resulting solution and 6.6 mL to the 2 g vial for 8 mL resulting solution. All reconstituted vials have a concentration of 250 mg per mL.'
		),
		[
			[1000, 3.4, 4, [250]],
			[2000, 6.6, 8, [250]]
		]
	);
});

test('a result sentence after a shake step completes the instruction (azacitidine)', () => {
	assert.deepEqual(
		steps(
			'Reconstitute each vial with 10 mL Sterile Water for Injection, USP. Vigorously shake or roll the vial until all solids are dissolved. The resulting solution will contain azacitidine 10 mg/mL.'
		),
		[[null, 10, null, [10]]]
	);
});

test('a later "N mg vial: each mL contains" gives the step its vials (micafungin)', () => {
	assert.deepEqual(
		steps(
			'Reconstitute micafungin for injection vials by aseptically adding 5 mL of 0.9% Sodium Chloride Injection. Micafungin for injection 50 mg vial: after reconstitution each mL contains 10 mg of micafungin. Micafungin for injection 100 mg vial: after reconstitution each mL contains 20 mg of micafungin.'
		),
		[
			[50, 5, null, [10]],
			[100, 5, null, [20]]
		]
	);
});

test('a bag concentration is never read as the vial result (fosaprepitant)', () => {
	assert.deepEqual(
		steps(
			'Aseptically inject 5 mL 0.9% Sodium Chloride Injection, USP into the vial. Aseptically withdraw the entire volume from the vial and transfer it into the infusion bag containing 145 mL of 0.9% Sodium Chloride Injection, USP to yield a total volume of 150 mL and a final concentration of 1 mg/mL.'
		).every((row) => !(row[3] as number[]).length),
		true
	);
});

test('only the words leading up to "the table below" give the table its route', () => {
	const ctx = tableContextFromProse(
		'For Intramuscular Use - Dissolve contents of a vial with the amount of Sterile Water for Injection listed in the table below: NDC 250 mg 1 mL While 1 g and 2 g are primarily for intravenous use, they may be given intramuscularly'
	);
	assert.deepEqual(ctx.routes, ['IM']);
});

test('a Dose column is not the vial strength (olanzapine pamoate)', () => {
	const rows = parseReconstitutionTable(
		'<table><tr><th>Dose</th><th>Vial Strength</th><th>Diluent to Add</th></tr><tr><td>150 mg</td><td>210 mg</td><td>1.3 mL</td></tr><tr><td>300 mg</td><td>300 mg</td><td>1.8 mL</td></tr></table>'
	);
	assert.deepEqual(
		rows.map((r) => [r.vialMassMg, r.diluentMl]),
		[
			[210, 1.3],
			[300, 1.8]
		]
	);
});

test('a range row is two steps (cefotetan)', () => {
	const rows = parseReconstitutionTable(
		'<table><tr><th>Vial Size</th><th>Amount of Diluent Added (mL)</th><th>Approximate Withdrawable Vol (mL)</th><th>Approximate Average Concentration (mg/mL)</th></tr><tr><td>2 grams</td><td>10 to 20</td><td>11 to 21</td><td>182 to 95</td></tr></table>'
	);
	assert.deepEqual(
		rows.map((r) => [r.vialMassMg, r.diluentMl, r.finalVolumeMl, r.concentrationMgPerMl]),
		[
			[2000, 10, 11, 182],
			[2000, 20, 21, 95]
		]
	);
});
