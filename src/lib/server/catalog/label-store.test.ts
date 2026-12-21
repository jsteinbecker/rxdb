import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachLabels, clearLabelCache, detachLabel } from './label-store';
import type { ExternalPackage } from '../../catalog/types';

const section = (text: string) => ({ key: 'description', title: 'Description', text });
const pkg = (setId: string, sections?: ReturnType<typeof section>[]) =>
	({
		splSetId: `${setId}-spl`,
		details: {
			label: { setId, version: '3', effectiveTime: null, ...(sections ? { sections } : {}) }
		}
	}) as unknown as ExternalPackage;

test('detaching drops the text and keeps the set ids to fetch it by', async () => {
	const stored = await detachLabel(pkg('a', [section('long text')]));
	const label = stored.details!.label as unknown as Record<string, unknown>;
	assert.equal(label.sections, undefined);
	assert.equal(label.setId, 'a');
	assert.equal(label.xmlSetId, 'a-spl');
});

test('attaching fetches each label once and caches it', async () => {
	clearLabelCache();
	const calls: string[] = [];
	const fetch = async (setId: string, xmlSetId: string | null) => {
		calls.push(`${setId}|${xmlSetId}`);
		return [section(`text of ${setId}`)];
	};
	const items = [await detachLabel(pkg('a', [])), await detachLabel(pkg('a', []))];
	await attachLabels(items, fetch);
	await attachLabels([await detachLabel(pkg('a', []))], fetch);
	assert.deepEqual(calls, ['a|a-spl']);
	assert.equal(items[1].details!.label!.sections[0].text, 'text of a');
	assert.equal((items[0].details!.label as unknown as Record<string, unknown>).xmlSetId, undefined);
});

test('a failed fetch leaves no sections and is retried next time', async () => {
	clearLabelCache();
	let up = false;
	const fetch = async () => (up ? [section('back')] : null);
	const first = await detachLabel(pkg('b', []));
	await attachLabels([first], fetch);
	assert.deepEqual(first.details!.label!.sections, []);
	up = true;
	const second = await detachLabel(pkg('b', []));
	await attachLabels([second], fetch);
	assert.equal(second.details!.label!.sections[0].text, 'back');
});

test('rows stored by hash before labels went live are fetched by set id', async () => {
	clearLabelCache();
	const legacy = {
		details: { label: { setId: 'c', sectionsHash: 'ab12' } }
	} as unknown as ExternalPackage;
	await attachLabels([legacy], async (setId) => [section(setId)]);
	const label = legacy.details!.label as unknown as Record<string, unknown>;
	assert.equal(label.sectionsHash, undefined);
	assert.deepEqual(legacy.details!.label!.sections, [section('c')]);
});
