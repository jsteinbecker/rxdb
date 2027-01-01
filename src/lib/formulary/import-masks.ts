/**
 * Import masks: rules that keep matching packages off a formulary item. A mask
 * is a list of conditions that must all hold; a package is masked when any
 * enabled mask that applies to its item matches it. A mask names the items it
 * applies to (an SCD and its siblings), or none to apply to every item. A fact
 * the sources never gave (no parsed size, unknown multi-dose status) matches no
 * condition, so a gap never masks.
 *
 * Masks act on every load and refresh of an item, and saving an item's mask
 * unlinks the packages it already matches.
 *
 * @module
 */
import { mgPer, mlPer } from '../medication/units';

export type MaskTextField = 'doseForm' | 'container' | 'packaging' | 'labeler';
export type MaskNumberField = 'volumeMl' | 'massMg' | 'count' | 'packQty';
export type MaskBooleanField = 'multiDose' | 'addVantage';
export type MaskField = MaskTextField | MaskNumberField | MaskBooleanField;

export type MaskTextOp = 'is' | 'isNot' | 'contains' | 'notContains';
export type MaskNumberOp = 'lt' | 'lte' | 'eq' | 'gte' | 'gt';

export type MaskCondition =
	| { field: MaskTextField; op: MaskTextOp; value: string }
	| { field: MaskNumberField; op: MaskNumberOp; value: number }
	| { field: MaskBooleanField; op: 'is'; value: boolean };

/** A formulary item a mask applies to; the name is kept for lists that don't load items. */
export type MaskItem = { id: string; name: string };

export type ImportMask = {
	/** Stable key for editing and deleting. */
	id: string;
	/** Shown as the skip reason, e.g. "Bulk bags over 1 L". */
	name: string;
	enabled: boolean;
	/** All must hold for the mask to match. */
	conditions: MaskCondition[];
	/** The items it applies to; empty applies to every item. */
	items: MaskItem[];
};

/** The package facts a mask reads; see `maskInputOf` and `maskInputOfRow`. */
export type MaskInput = {
	doseForm: string | null;
	description: string | null;
	labeler: string | null;
	/** Label and brand titles, read for system names such as ADD-Vantage. */
	titles: (string | null)[];
	isMultiDose: boolean | null;
	size: {
		kind: 'volume' | 'mass' | 'count';
		value: number;
		unit: string | null;
		container: string;
		packQty: number;
	} | null;
};

export const MASK_FIELDS: {
	field: MaskField;
	label: string;
	type: 'text' | 'number' | 'boolean';
	unit?: string;
}[] = [
	{ field: 'doseForm', label: 'Dose form', type: 'text' },
	{ field: 'container', label: 'Container', type: 'text' },
	{ field: 'packaging', label: 'Packaging text', type: 'text' },
	{ field: 'labeler', label: 'Labeler', type: 'text' },
	{ field: 'volumeMl', label: 'Container volume', type: 'number', unit: 'mL' },
	{ field: 'massMg', label: 'Container mass', type: 'number', unit: 'mg' },
	{ field: 'count', label: 'Units per container', type: 'number' },
	{ field: 'packQty', label: 'Containers per package', type: 'number' },
	{ field: 'multiDose', label: 'Multi-dose', type: 'boolean' },
	{ field: 'addVantage', label: 'ADD-Vantage', type: 'boolean' }
];

const ADD_VANTAGE = /\badd[\s-]?vantage\b/i;

export const TEXT_OPS: { op: MaskTextOp; label: string }[] = [
	{ op: 'is', label: 'is' },
	{ op: 'isNot', label: 'is not' },
	{ op: 'contains', label: 'contains' },
	{ op: 'notContains', label: 'does not contain' }
];
export const NUMBER_OPS: { op: MaskNumberOp; label: string }[] = [
	{ op: 'lt', label: '<' },
	{ op: 'lte', label: '≤' },
	{ op: 'eq', label: '=' },
	{ op: 'gte', label: '≥' },
	{ op: 'gt', label: '>' }
];

const fieldType = (field: unknown) => MASK_FIELDS.find((entry) => entry.field === field)?.type;
const norm = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

/** The value a field reads from a package, or null when the sources never gave it. */
export function maskValue(item: MaskInput, field: MaskField): string | number | boolean | null {
	const size = item.size;
	switch (field) {
		case 'doseForm':
			return item.doseForm;
		case 'container':
			return size?.container ?? null;
		case 'packaging':
			return item.description;
		case 'labeler':
			return item.labeler;
		case 'volumeMl': {
			const factor = size?.kind === 'volume' ? mlPer(size.unit) : null;
			return factor === null || !size ? null : size.value * factor;
		}
		case 'massMg': {
			const factor = size?.kind === 'mass' ? mgPer(size.unit) : null;
			return factor === null || !size ? null : size.value * factor;
		}
		case 'count':
			return size?.kind === 'count' ? size.value : null;
		case 'packQty':
			return size?.packQty ?? null;
		case 'multiDose':
			return item.isMultiDose;
		case 'addVantage':
			return [item.description, ...item.titles].some((text) => text && ADD_VANTAGE.test(text));
	}
}

export function conditionMatches(item: MaskInput, condition: MaskCondition): boolean {
	const actual = maskValue(item, condition.field);
	if (actual === null) return false;
	if (typeof condition.value === 'boolean') return actual === condition.value;
	if (typeof condition.value === 'number') {
		if (typeof actual !== 'number') return false;
		const value = condition.value;
		const close = Math.abs(actual - value) < 1e-9;
		switch (condition.op as MaskNumberOp) {
			case 'lt':
				return actual < value && !close;
			case 'lte':
				return actual < value || close;
			case 'eq':
				return close;
			case 'gte':
				return actual > value || close;
			case 'gt':
				return actual > value && !close;
		}
	}
	const have = norm(String(actual));
	const want = norm(String(condition.value));
	switch (condition.op as MaskTextOp) {
		case 'is':
			return have === want;
		case 'isNot':
			return have !== want;
		case 'contains':
			return have.includes(want);
		case 'notContains':
			return !have.includes(want);
	}
}

/** Whether a mask applies to the formulary item (always, for a mask naming no items). */
export const appliesTo = (mask: ImportMask, formularyItemId: string | null) =>
	mask.items.length === 0 || mask.items.some((item) => item.id === formularyItemId);

/** The masks that act on one item. */
export const masksFor = (masks: ImportMask[], formularyItemId: string) =>
	masks.filter((mask) => appliesTo(mask, formularyItemId));

/** The first enabled mask that matches the package, or null. Pass `masksFor` an item's masks. */
export function matchingMask(item: MaskInput, masks: ImportMask[]): ImportMask | null {
	return (
		masks.find(
			(mask) =>
				mask.enabled &&
				mask.conditions.length > 0 &&
				mask.conditions.every((condition) => conditionMatches(item, condition))
		) ?? null
	);
}

/** Skip reason recorded for a masked package. */
export const maskReason = (mask: ImportMask) => `mask: ${mask.name}`;

/** One condition from a form or stored JSON, or null when it doesn't make sense. */
export function parseMaskCondition(value: unknown): MaskCondition | null {
	if (!value || typeof value !== 'object') return null;
	const raw = value as Record<string, unknown>;
	const type = fieldType(raw.field);
	if (type === 'text') {
		const text = typeof raw.value === 'string' ? raw.value.trim() : '';
		if (!text || !TEXT_OPS.some((entry) => entry.op === raw.op)) return null;
		return { field: raw.field as MaskTextField, op: raw.op as MaskTextOp, value: text };
	}
	if (type === 'number') {
		const number = typeof raw.value === 'number' ? raw.value : Number(raw.value);
		if (
			!Number.isFinite(number) ||
			raw.value === '' ||
			!NUMBER_OPS.some((entry) => entry.op === raw.op)
		)
			return null;
		return { field: raw.field as MaskNumberField, op: raw.op as MaskNumberOp, value: number };
	}
	if (type === 'boolean') {
		const flag =
			raw.value === true || raw.value === 'true'
				? true
				: raw.value === false || raw.value === 'false'
					? false
					: null;
		return flag === null ? null : { field: raw.field as MaskBooleanField, op: 'is', value: flag };
	}
	return null;
}

export function parseImportMask(value: unknown): ImportMask | null {
	if (!value || typeof value !== 'object') return null;
	const raw = value as Record<string, unknown>;
	const id = typeof raw.id === 'string' && raw.id ? raw.id : null;
	const name = typeof raw.name === 'string' ? raw.name.trim() : '';
	const conditions = Array.isArray(raw.conditions)
		? raw.conditions.flatMap((entry) => parseMaskCondition(entry) ?? [])
		: [];
	if (!id || !name || !conditions.length) return null;
	const items = Array.isArray(raw.items)
		? raw.items.flatMap((entry): MaskItem[] => {
				const item = entry as Record<string, unknown> | null;
				return item && typeof item.id === 'string' && item.id
					? [{ id: item.id, name: typeof item.name === 'string' ? item.name : item.id }]
					: [];
			})
		: [];
	return { id, name, enabled: raw.enabled !== false, conditions, items };
}

export function parseImportMasks(value: unknown): ImportMask[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	return value.flatMap((entry) => {
		const mask = parseImportMask(entry);
		if (!mask || seen.has(mask.id)) return [];
		seen.add(mask.id);
		return [mask];
	});
}

/** "Dose form contains injection and container volume > 100 mL". */
export function describeMask(mask: ImportMask): string {
	return mask.conditions
		.map((condition) => {
			const field = MASK_FIELDS.find((entry) => entry.field === condition.field)!;
			if (typeof condition.value === 'boolean')
				return `${field.label.toLowerCase()} is ${condition.value ? 'yes' : 'no'}`;
			const op =
				typeof condition.value === 'number'
					? NUMBER_OPS.find((entry) => entry.op === condition.op)!.label
					: TEXT_OPS.find((entry) => entry.op === condition.op)!.label;
			const value =
				typeof condition.value === 'number'
					? formatAmount(condition.field, condition.value)
					: `“${condition.value}”`;
			return `${field.label} ${op} ${value}`;
		})
		.join(' and ');
}

/** "40.5 g", "250 mL", "1 L", "25": masses and volumes in the unit a person would write. */
export function formatAmount(field: MaskField, value: number): string {
	const round = (n: number) => String(Math.round(n * 1000) / 1000);
	if (field === 'massMg') return value >= 1000 ? `${round(value / 1000)} g` : `${round(value)} mg`;
	if (field === 'volumeMl')
		return value >= 1000 ? `${round(value / 1000)} L` : `${round(value)} mL`;
	return round(value);
}

/** Mask input from a provider package. */
export const maskInputOf = (item: {
	doseForm: string | null;
	description: string | null;
	labelerName: string | null;
	isMultiDose: boolean | null;
	splTitle?: string | null;
	brandName?: string | null;
	size: MaskInput['size'];
}): MaskInput => ({
	doseForm: item.doseForm,
	description: item.description,
	labeler: item.labelerName,
	isMultiDose: item.isMultiDose,
	titles: [item.splTitle ?? null, item.brandName ?? null],
	size: item.size
});

/** Mask input from a formulary row, as the item page holds them. */
export const maskInputOfRow = (row: {
	doseForm: string | null;
	description: string | null;
	labeler: string | null;
	isMultiDose: boolean | null;
	displayTitle?: string | null;
	brandName?: string | null;
	size: MaskInput['size'];
}): MaskInput => ({
	doseForm: row.doseForm,
	description: row.description,
	labeler: row.labeler,
	isMultiDose: row.isMultiDose,
	titles: [row.displayTitle ?? null, row.brandName ?? null],
	size: row.size
});

/**
 * Ready-made conditions drawn from an item's own packages, so a mask can be
 * built by picking "40.5 g vial" or "Injection, Solution" instead of typing.
 * Each lists how many of the packages it matches.
 */
export function maskSuggestions(
	packages: MaskInput[]
): { label: string; condition: MaskCondition; count: number }[] {
	const out = new Map<string, { label: string; condition: MaskCondition; count: number }>();
	const add = (label: string, condition: MaskCondition) => {
		const key = JSON.stringify(condition);
		const count = packages.filter((pkg) => conditionMatches(pkg, condition)).length;
		if (count && !out.has(key)) out.set(key, { label, condition, count });
	};
	for (const pkg of packages) {
		if (pkg.doseForm) add(pkg.doseForm, { field: 'doseForm', op: 'is', value: pkg.doseForm });
		for (const field of ['massMg', 'volumeMl'] as const) {
			const value = maskValue(pkg, field);
			if (typeof value === 'number')
				add(`${formatAmount(field, value)} ${pkg.size?.container.toLowerCase() ?? ''}`.trim(), {
					field,
					op: 'eq',
					value
				});
		}
		if (pkg.size?.container)
			add(pkg.size.container, { field: 'container', op: 'is', value: pkg.size.container });
		if (pkg.size && pkg.size.packQty > 1)
			add(`Packs of ${pkg.size.packQty}`, { field: 'packQty', op: 'eq', value: pkg.size.packQty });
		if (maskValue(pkg, 'addVantage') === true)
			add('ADD-Vantage', { field: 'addVantage', op: 'is', value: true });
		if (pkg.isMultiDose === true) add('Multi-dose', { field: 'multiDose', op: 'is', value: true });
	}
	return [...out.values()];
}
