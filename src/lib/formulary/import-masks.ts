/**
 * Import masks: formulary rules that keep matching packages out when a product is
 * loaded. A mask is a list of conditions that must all hold; a package is masked
 * when any enabled mask matches it. A fact the sources never gave (no parsed
 * size, unknown multi-dose status) matches no condition, so a gap never masks.
 *
 * Masks only act on load. Packages already linked stay until they are removed.
 *
 * @module
 */
import { mgPer, mlPer } from '../medication/units';

export type MaskTextField = 'doseForm' | 'container' | 'packaging' | 'labeler';
export type MaskNumberField = 'volumeMl' | 'massMg' | 'count' | 'packQty';
export type MaskBooleanField = 'multiDose';
export type MaskField = MaskTextField | MaskNumberField | MaskBooleanField;

export type MaskTextOp = 'is' | 'isNot' | 'contains' | 'notContains';
export type MaskNumberOp = 'lt' | 'lte' | 'eq' | 'gte' | 'gt';

export type MaskCondition =
	| { field: MaskTextField; op: MaskTextOp; value: string }
	| { field: MaskNumberField; op: MaskNumberOp; value: number }
	| { field: MaskBooleanField; op: 'is'; value: boolean };

export type ImportMask = {
	/** Stable key for editing and deleting. */
	id: string;
	/** Shown as the skip reason, e.g. "Bulk bags over 1 L". */
	name: string;
	enabled: boolean;
	/** All must hold for the mask to match. */
	conditions: MaskCondition[];
};

/** The package facts a mask reads. `ExternalPackage` satisfies it. */
export type MaskInput = {
	doseForm: string | null;
	description: string | null;
	labelerName: string | null;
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
	{ field: 'multiDose', label: 'Multi-dose', type: 'boolean' }
];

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
			return item.labelerName;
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
			case 'lt': return actual < value && !close;
			case 'lte': return actual < value || close;
			case 'eq': return close;
			case 'gte': return actual > value || close;
			case 'gt': return actual > value && !close;
		}
	}
	const have = norm(String(actual));
	const want = norm(String(condition.value));
	switch (condition.op as MaskTextOp) {
		case 'is': return have === want;
		case 'isNot': return have !== want;
		case 'contains': return have.includes(want);
		case 'notContains': return !have.includes(want);
	}
}

/** The first enabled mask that matches the package, or null. */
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
		if (!Number.isFinite(number) || raw.value === '' || !NUMBER_OPS.some((entry) => entry.op === raw.op))
			return null;
		return { field: raw.field as MaskNumberField, op: raw.op as MaskNumberOp, value: number };
	}
	if (type === 'boolean') {
		const flag = raw.value === true || raw.value === 'true' ? true : raw.value === false || raw.value === 'false' ? false : null;
		return flag === null ? null : { field: 'multiDose', op: 'is', value: flag };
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
	return { id, name, enabled: raw.enabled !== false, conditions };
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
			if (typeof condition.value === 'boolean') return `${field.label.toLowerCase()} is ${condition.value ? 'yes' : 'no'}`;
			const op =
				typeof condition.value === 'number'
					? NUMBER_OPS.find((entry) => entry.op === condition.op)!.label
					: TEXT_OPS.find((entry) => entry.op === condition.op)!.label;
			const value =
				typeof condition.value === 'number'
					? `${condition.value}${field.unit ? ` ${field.unit}` : ''}`
					: `“${condition.value}”`;
			return `${field.label} ${op} ${value}`;
		})
		.join(' and ');
}
