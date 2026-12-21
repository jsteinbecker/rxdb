/**
 * Label text is not stored. A package's `details.label.sections` is the full
 * label, ~95% of a snapshot; on write the sections are dropped and the label
 * keeps its set ids, and on read they are fetched again from openFDA and
 * DailyMed (label-fetch.ts) and kept in memory for a day. Callers always see
 * `sections`; it is empty when the sources cannot be reached.
 *
 * @module
 */
import { createHash } from 'node:crypto';
import type { ExternalPackage } from '../../catalog/types';
import { mapLimit } from '../providers/concurrency';
import { fetchLabelSections } from './label-fetch';

type Label = NonNullable<NonNullable<ExternalPackage['details']>['label']>;
type Section = Label['sections'][number];
/**
 * A label as stored: everything but the sections, plus the SPL its blocks came
 * from. Rows written before labels went live carry a `sectionsHash` instead.
 */
type StoredLabel = Omit<Label, 'sections'> & { xmlSetId?: string | null; sectionsHash?: string };

/** How each label's sections are fetched; tests replace it. */
export type LabelFetcher = (setId: string, xmlSetId: string | null) => Promise<Section[] | null>;

/** JSON with object keys sorted, so equal values always serialize alike. */
export function canonicalJson(value: unknown): string {
	return JSON.stringify(value, (_, nested) =>
		nested && typeof nested === 'object' && !Array.isArray(nested)
			? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
			: nested
	);
}

export const sectionsHash = (sections: Section[]) =>
	createHash('sha256').update(canonicalJson(sections)).digest();

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 3_000;
/** Labels fetched at once; DailyMed and openFDA both throttle. */
const CONCURRENCY = 4;
const sectionCache = new Map<string, { sections: Section[]; at: number }>();
const inFlight = new Map<string, Promise<Section[] | null>>();

function remember(key: string, sections: Section[]) {
	sectionCache.delete(key);
	sectionCache.set(key, { sections, at: Date.now() });
	if (sectionCache.size > CACHE_LIMIT) sectionCache.delete(sectionCache.keys().next().value!);
}

/** Forget every fetched label (tests). */
export function clearLabelCache() {
	sectionCache.clear();
	inFlight.clear();
}

/**
 * A copy of `item` whose label has no sections, only the set ids to fetch them
 * by. `xmlSetId` is the SPL the package was read from (its `splSetId`).
 */
export async function detachLabel<T extends Pick<ExternalPackage, 'details'>>(
	item: T & { splSetId?: string | null }
): Promise<T> {
	const label = item.details?.label as (Label & { sectionsHash?: string }) | null | undefined;
	if (!label || !Array.isArray(label.sections)) return item;
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const { sections, sectionsHash: _legacy, ...rest } = label;
	const stored: StoredLabel = { ...rest, xmlSetId: item.splSetId ?? label.setId ?? null };
	return { ...item, details: { ...item.details!, label: stored as unknown as Label } };
}

/**
 * Puts each item's label sections back, in place, fetching labels not seen in
 * the last day. A label whose sources fail gets no sections and is asked for
 * again next time.
 */
export async function attachLabels(
	items: (Pick<ExternalPackage, 'details'> | null | undefined)[],
	fetch: LabelFetcher = fetchLabelSections
): Promise<void> {
	const pending = items.flatMap((item) => {
		const label = item?.details?.label as
			(StoredLabel & { sections?: Section[] }) | null | undefined;
		return label && !Array.isArray(label.sections) ? [label] : [];
	});
	if (!pending.length) return;
	const keyOf = (label: StoredLabel) =>
		label.setId ? `${label.setId}|${label.xmlSetId ?? label.setId}` : null;
	const now = Date.now();
	const wanted = [
		...new Set(
			pending.flatMap((label) => {
				const key = keyOf(label);
				const hit = key ? sectionCache.get(key) : undefined;
				return key && !(hit && now - hit.at < DAY_MS) ? [key] : [];
			})
		)
	];
	await mapLimit(wanted, CONCURRENCY, async (key) => {
		let work = inFlight.get(key);
		if (!work) {
			const [setId, xmlSetId] = key.split('|');
			work = fetch(setId, xmlSetId || null)
				.catch(() => null)
				.finally(() => inFlight.delete(key));
			inFlight.set(key, work);
		}
		const sections = await work;
		if (sections) remember(key, sections);
	});
	for (const label of pending) {
		const key = keyOf(label);
		const restored = label as unknown as Label & Partial<StoredLabel>;
		restored.sections = (key && sectionCache.get(key)?.sections) || [];
		delete restored.sectionsHash;
		delete restored.xmlSetId;
	}
}
