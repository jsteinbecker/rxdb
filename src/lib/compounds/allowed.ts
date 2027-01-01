/**
 * What a compound line may be filled from, as a set of checked packages (NDCs).
 *
 * The picker shows every formulary item of the line's drug + route with its NDCs,
 * all checked when anything goes. Unchecking narrows the line. The checked set is
 * stored in the smallest form that says the same thing:
 *
 * - everything checked: any item (no pin, no subset)
 * - all of one item: pinned to that item
 * - part of one item: that item plus an NDC subset
 * - NDCs across several items: no pinned item, an NDC subset
 *
 * @module
 */

export interface AllowedPackage {
	id: string;
	ndc: string;
	/** The package as the formulary titles it ("Ampicillin 1 g vial, 10 ct"). */
	title: string;
	/** Who makes it, when known. */
	labeler?: string | null;
}

export interface AllowedItem {
	id: string;
	name: string;
	packages: AllowedPackage[];
}

export interface StoredAllowed {
	/** The item the line is pinned to; null when any item may fill it. */
	formularyItemId: string | null;
	/** The NDC subset, with its reason; null when not narrowed. */
	restriction: { reason: string | null; packageIds: string[] } | null;
}

/** The packages a stored constraint admits, as the picker's checked set. */
export function checkedPackages(items: AllowedItem[], stored: StoredAllowed): Set<string> {
	const all = items.flatMap((item) => item.packages.map((pkg) => pkg.id));
	const pinned = stored.formularyItemId
		? items.find((entry) => entry.id === stored.formularyItemId)
		: undefined;
	// A narrowed line never reads as wider than it was: an NDC or item that left the
	// formulary drops out, and may leave nothing checked ("Nothing allowed").
	if (stored.restriction?.packageIds.length) {
		const live = stored.restriction.packageIds.filter((id) => all.includes(id));
		return new Set(live.length || !pinned ? live : pinned.packages.map((pkg) => pkg.id));
	}
	if (stored.formularyItemId) return new Set(pinned ? pinned.packages.map((pkg) => pkg.id) : []);
	return new Set(all);
}

/** The smallest constraint that admits exactly `checked`. Null when nothing is checked. */
export function constraintFor(
	items: AllowedItem[],
	checked: Iterable<string>
): { formularyItemId: string | null; packageIds: string[] } | null {
	const set = new Set(checked);
	const touched = items.filter((item) => item.packages.some((pkg) => set.has(pkg.id)));
	if (!touched.length) return null;
	const ids = touched.flatMap((item) =>
		item.packages.filter((pkg) => set.has(pkg.id)).map((pkg) => pkg.id)
	);
	const whole = (item: AllowedItem) => item.packages.every((pkg) => set.has(pkg.id));
	if (touched.length === items.length && touched.every(whole))
		return { formularyItemId: null, packageIds: [] };
	if (touched.length === 1)
		return { formularyItemId: touched[0].id, packageIds: whole(touched[0]) ? [] : ids };
	return { formularyItemId: null, packageIds: ids };
}

/** Whether an item is fully, partly or not checked. */
export function itemState(item: AllowedItem, checked: Set<string>): 'all' | 'some' | 'none' {
	const count = item.packages.filter((pkg) => checked.has(pkg.id)).length;
	return count === 0 ? 'none' : count === item.packages.length ? 'all' : 'some';
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** One line naming what the checked set admits: "Any of 3 products", "Only Ampicillin 1 g", … */
export function allowedSummary(items: AllowedItem[], checked: Set<string>): string {
	const total = items.reduce((sum, item) => sum + item.packages.length, 0);
	const touched = items.filter((item) => itemState(item, checked) !== 'none');
	if (!touched.length) return 'Nothing allowed';
	if (
		touched.length === items.length &&
		touched.every((item) => itemState(item, checked) === 'all')
	)
		return items.length === 1
			? `Any NDC of ${items[0].name}`
			: `Any of ${plural(items.length, 'product')} (${plural(total, 'NDC')})`;
	const names = touched.map((item) =>
		itemState(item, checked) === 'all'
			? item.name
			: `${item.name} (${item.packages.filter((pkg) => checked.has(pkg.id)).length} of ${item.packages.length} NDCs)`
	);
	const shown = names.length > 2 ? [...names.slice(0, 2), `+${names.length - 2} more`] : names;
	return `Only ${shown.join(', ')}`;
}
