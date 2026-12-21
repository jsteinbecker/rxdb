import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReconstitutionProse } from './dry-fill-volume';

test('a trailing vial parenthetical belongs to the volume before it, not the next one', () => {
	// Pip/tazo bulk label (81284-0154, 71357-0023): the second size drops its unit.
	const rows = parseReconstitutionProse(
		'Reconstitute the pharmacy bulk bottle with exactly 51mL (for 13.5 g bottle) and 152 mL (for 40.5 bottle) of a compatible reconstitution diluent, listed below, to a concentration of 200 mg/mL of piperacillin and 25 mg/mL of tazobactam.'
	);
	assert.deepEqual(
		rows.map((row) => [row.vialMassMg, row.diluentMl]),
		[
			[13500, 51],
			[40500, 152]
		]
	);
});
