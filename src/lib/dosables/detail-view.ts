/**
 * View helpers for the dosable component page: collapse repeated per-NDC values into
 * distinct values with counts, order items by vial strength, and group NDCs by labeler.
 */

export interface Tally<T> {
	value: T;
	count: number;
}

/** Distinct values with how often each occurs, most frequent first (ties by value). */
export function tally(values: readonly number[]): Tally<number>[] {
	const counts = new Map<number, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [...counts]
		.map(([value, count]) => ({ value, count }))
		.sort((a, b) => b.count - a.count || a.value - b.value);
}

const UNIT_MG: Record<string, number> = { mcg: 0.001, mg: 1, g: 1000 };

/**
 * The vial strength in mg from an item name ("vancomycin 1.5 G Injection" → 1500), or
 * null when the name states none. Only the first amount counts.
 */
export function strengthMg(name: string): number | null {
	const match = /(\d+(?:\.\d+)?)\s*(mcg|mg|g)\b/i.exec(name.replace(/,(?=\d{3}\b)/g, ''));
	if (!match) return null;
	return Number(match[1]) * UNIT_MG[match[2].toLowerCase()];
}

/** Sort by vial strength ascending; names without a strength go last, by name. */
export function byStrength<T extends { name: string }>(items: readonly T[]): T[] {
	return [...items].sort((a, b) => {
		const sa = strengthMg(a.name);
		const sb = strengthMg(b.name);
		if (sa !== null && sb !== null && sa !== sb) return sa - sb;
		if ((sa === null) !== (sb === null)) return sa === null ? 1 : -1;
		return a.name.localeCompare(b.name);
	});
}

export interface LabelerGroup<P> {
	/** The labeler's name, or its NDC labeler code when the name is unknown. */
	labeler: string;
	packages: P[];
}

/** Packages grouped by labeler, largest group first, NDCs in order within each. */
export function byLabeler<P extends { ndc: string; labeler?: string | null }>(
	packages: readonly P[]
): LabelerGroup<P>[] {
	const groups = new Map<string, P[]>();
	for (const pkg of packages) {
		const key = pkg.labeler?.trim() || `Labeler ${pkg.ndc.slice(0, 5)}`;
		groups.set(key, [...(groups.get(key) ?? []), pkg]);
	}
	return [...groups]
		.map(([labeler, list]) => ({
			labeler,
			packages: list.sort((a, b) => a.ndc.localeCompare(b.ndc))
		}))
		.sort((a, b) => b.packages.length - a.packages.length || a.labeler.localeCompare(b.labeler));
}
