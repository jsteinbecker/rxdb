import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dextroseName } from './dextrose-name';

const shown: [string, string][] = [
	['glucose 2500 MG/50ML Injection', 'dextrose 2500 MG/50ML Injection'],
	['Glucose 5000 MG/100ML Injection', 'Dextrose 5000 MG/100ML Injection'],
	['GLUCOSE 50 G/100 ML INTRAVENOUS SOLUTION', 'DEXTROSE 50 G/100 ML INTRAVENOUS SOLUTION'],
	[
		'glucose 5 G/100ML / sodium chloride 0.45 G/100ML Injectable Solution',
		'dextrose 5 G/100ML / sodium chloride 0.45 G/100ML Injectable Solution'
	]
];

test('injectable glucose reads as dextrose, in its casing', () => {
	for (const [input, expected] of shown) assert.equal(dextroseName(input), expected);
});

test('oral glucose and other drugs keep their names', () => {
	for (const input of [
		'glucose 4 G Chewable Tablet',
		'glucose 15 G Oral Gel',
		'ampicillin 1 G Injection'
	])
		assert.equal(dextroseName(input), input);
});
