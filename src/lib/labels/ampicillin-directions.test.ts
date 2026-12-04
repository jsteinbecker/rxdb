import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePackageFacts } from '../catalog/package-facts';
import { parseReconstitutionTable } from './reconstitution';
import { parseReconstitutionProse, tableContextFromProse } from './dry-fill-volume';
import { standardConcentration } from '../compounds/standard-concentration';

// Eugia's ampicillin for injection, "Directions for Use".
const prose = `DIRECTIONS FOR USE
For Intramuscular Use – Dissolve contents of a vial with the amount of Sterile Water for Injection, USP, or Bacteriostatic Water for Injection, USP, listed in the table below:
While ampicillin for injection, USP, 1 g and 2 g, are primarily for intravenous use, they may be administered intramuscularly when the 250 mg or 500 mg vials are unavailable. In such instances, dissolve in 3.5 or 6.8 mL Sterile Water for Injection, USP, or Bacteriostatic Water for Injection, USP, respectively. The resulting solution will provide a concentration of 250 mg per mL.
Bacteriostatic Water for Injection, USP is not to be used as a diluent when the product will be used in newborns.
For Direct Intravenous Use – Add 5 mL Sterile Water for Injection, USP, or Bacteriostatic Water for Injection, USP to the 250 mg, and 500 mg vials and administer slowly over a 3- to 5-minute period. Ampicillin for injection, USP, 1 g or 2 g may also be given by direct intravenous administration. Dissolve in 7.4 or 14.8 mL Sterile Water for Injection, USP, or Bacteriostatic Water for Injection, USP, respectively, and administer slowly over at least 10 to 15 minutes.
For Administration by Intravenous Drip – Reconstitute as directed above (For Direct Intravenous Use) prior to diluting with Intravenous Solution.`;
const table = `<table><thead><tr><th>NDC</th><th>Label Claim</th><th>Recommended Amount of Diluent</th><th>Withdrawable Volume</th><th>Concentration (in mg/mL)</th></tr></thead><tbody>
<tr><td>55150-111-10</td><td>250 mg</td><td>1 mL</td><td>1 mL</td><td>250 mg</td></tr>
<tr><td>55150-112-10</td><td>500 mg</td><td>1.8 mL</td><td>2 mL</td><td>250 mg</td></tr>
<tr><td>55150-113-10</td><td>1 gram</td><td>3.5 mL</td><td>4 mL</td><td>250 mg</td></tr>
<tr><td>55150-114-20</td><td>2 grams</td><td>6.8 mL</td><td>8 mL</td><td>250 mg</td></tr></tbody></table>`;
const vials = [
	['55150-111-10', 0.25],
	['55150-112-10', 0.5],
	['55150-113-10', 1],
	['55150-114-20', 2]
] as const;
const facts = (ndc: string, grams: number) =>
	parsePackageFacts(
		ndc,
		'1 VIAL in 1 CARTON',
		'INJECTION, POWDER, FOR SOLUTION',
		[{ name: 'AMPICILLIN SODIUM', strength: `${grams} g/1` }],
		{ dosage_and_administration: [prose], dosage_and_administration_table: [table] }
	);

test('reads a concentration column of bare masses under a per-mL header', () => {
	const rows = parseReconstitutionTable(table);
	assert.deepEqual(
		rows.map((row) => [row.vialMassMg, row.diluentMl, row.finalVolumeMl, row.concentrationMgPerMl]),
		[
			[250, 1, 1, 250],
			[500, 1.8, 2, 250],
			[1000, 3.5, 4, 250],
			[2000, 6.8, 8, 250]
		]
	);
});

test('a "resulting solution" sentence completes the instructions just before it', () => {
	const im = parseReconstitutionProse(prose).filter((row) => row.routes?.includes('IM'));
	assert.deepEqual(
		im.map((row) => [row.vialMassMg, row.diluentMl, row.concentrations.map((c) => c.mgPerMl)]),
		[
			[1000, 3.5, [250]],
			[2000, 6.8, [250]]
		]
	);
	// The direct IV steps state no concentration and must not borrow one.
	const iv = parseReconstitutionProse(prose).filter((row) => row.routes?.includes('IV'));
	assert.ok(iv.length >= 2);
	assert.ok(iv.every((row) => !row.concentrations.length));
});

test('the prose introducing a table gives it its route and diluents', () => {
	assert.deepEqual(tableContextFromProse(prose), { routes: ['IM'], diluents: ['SWFI', 'BWFI'] });
	const ivAndIm = `For IM use, reconstitute with the volume in the table below. For IV use, reconstitute with the volume in the table below.`;
	assert.equal(tableContextFromProse(ivAndIm).routes, null);
	const half = facts('55150-112-10', 0.5).reconstitution.find((row) => row.diluentMl === 1.8)!;
	assert.deepEqual(half.routes, ['IM']);
});

test('ampicillin votes 250 mg/mL for IM and works out ~125 mg/mL for direct IV of 1 g and 2 g', () => {
	const items = vials.map(([ndc, grams]) => ({
		itemId: ndc,
		packages: [
			{
				packageId: ndc,
				ndc,
				title: ndc,
				isDryFill: true,
				reconstitution: facts(ndc, grams).reconstitution
			}
		]
	}));
	const im = standardConcentration('IM', items, false);
	assert.equal(im.status, 'agreed');
	assert.equal(im.mgPerMl, 250);
	const iv = standardConcentration('IV', items, false);
	const byItem = new Map(iv.items.map((item) => [item.itemId, item]));
	// 1 g + 7.4 mL, displacing the 0.5 mL its IM row shows; 2 g + 14.8 mL + 1.2 mL.
	assert.equal(byItem.get('55150-113-10')!.mgPerMl, 125);
	assert.equal(byItem.get('55150-114-20')!.mgPerMl, 125);
	assert.ok(byItem.get('55150-113-10')!.options.every((option) => option.computed));
});
