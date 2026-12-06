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

test('a final volume stated in its own sentence completes the step (ceftobiprole)', () => {
	assert.deepEqual(
		steps(
			'Reconstitute the lyophilized powder in the vial with 10 mL of sterile water for injection. After reconstitution, shake the vial vigorously until dissolution is completed, which in some cases may take up to 10 minutes. The volume of the resulting reconstituted solution is approximately 10.6 mL. The reconstituted solution contains 66.7 mg/mL of ceftobiprole medocaril sodium and must be further diluted prior to administration.'
		),
		[[null, 10, 10.6, [66.7]]]
	);
});

test('"by injecting N mL into the vial" is a reconstitution step (ganciclovir)', () => {
	assert.deepEqual(
		steps(
			'Reconstitute lyophilized Ganciclovir for Injection by injecting 10 mL of sterile water for injection, USP, into the vial.'
		),
		[[null, 10, null, []]]
	);
});

test('a concentration stated just ahead of its bulleted steps applies to them (belimumab)', () => {
	assert.deepEqual(
		steps(
			'The reconstituted solution will contain a concentration of 80 mg/mL belimumab. • Reconstitute the 120-mg vial with 1.5 mL Sterile Water for Injection, USP. • Reconstitute the 400-mg vial with 4.8 mL Sterile Water for Injection, USP.'
		),
		[
			[120, 1.5, null, [80]],
			[400, 4.8, null, [80]]
		]
	);
});

test('"0.85 mg/5 mL" is 0.17 mg/mL (terlipressin)', () => {
	const rows = steps(
		'Reconstitute each vial with 5 mL of 0.9% Sodium Chloride Injection to prepare a 0.85 mg/5 mL solution.'
	);
	assert.deepEqual(rows, [[null, 5, null, [0.17]]]);
});

test('"N mL … for a X mg vial and M mL for a Y mg vial" pairs each volume with its own vial (dexrazoxane)', () => {
	assert.deepEqual(
		steps(
			'Reconstitute with 25 mL for a dexrazoxane for injection 250 mg vial and 50 mL for a dexrazoxane for injection 500 mg vial to give a concentration of 10 mg/mL.'
		),
		[
			[250, 25, null, [10]],
			[500, 50, null, [10]]
		]
	);
});

test('volume-first bullets under an "as follows" lead-in (doxorubicin)', () => {
	assert.deepEqual(
		steps(
			'Reconstitute doxorubicin with 0.9% Sodium Chloride Injection, USP to obtain a final concentration of 2 mg per mL as follows: • 5 mL 0.9% Sodium Chloride Injection, USP to reconstitute 10 mg doxorubicin hydrochloride, USP vial. • 25 mL 0.9% Sodium Chloride Injection, USP to reconstitute 50 mg doxorubicin hydrochloride, USP vial.'
		),
		[
			[10, 5, null, [2]],
			[50, 25, null, [2]]
		]
	);
});

test('"Use X (8.6 mL as directed) to reconstitute" is a step (melphalan)', () => {
	assert.deepEqual(
		steps(
			'Use 0.9% Sodium Chloride Injection, USP (8.6 mL as directed) to reconstitute Evomela and make a 50 mg/10 mL (5 mg/ mL) nominal concentration of melphalan.'
		),
		[[null, 8.6, null, [5]]]
	);
});

test('"The resultant solution has … (total volume of approximately 50.0 mL)" completes the step (telavancin)', () => {
	assert.deepEqual(
		steps(
			'750 mg vial : Reconstitute the contents of a VIBATIV 750 mg vial with 45 mL of 5% Dextrose Injection, USP; The resultant solution has a concentration of 15 mg/mL (total volume of approximately 50.0 mL).'
		),
		[[750, 45, 50, [15]]]
	);
});

test('"Each mL of the resulting solution will contain 1 mg" (cisplatin)', () => {
	assert.deepEqual(
		steps(
			'Reconstitute 50 mg vials with 50 mL of Sterile Water for Injection, USP. Each mL of the resulting solution will contain 1 mg of cisplatin for injection.'
		),
		[[50, 50, null, [1]]]
	);
});
