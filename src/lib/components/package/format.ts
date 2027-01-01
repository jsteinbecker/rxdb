/** "Yes"/"No"-style text for a tri-state flag; null reads as unknown. */
export const flag = (value: boolean | null | undefined, yes: string, no: string) =>
	value === true ? yes : value === false ? no : 'Unknown';

/** A YYYYMMDD date as YYYY-MM-DD; anything else passes through. */
export const date = (value: string | null | undefined) =>
	value && /^\d{8}$/.test(value)
		? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`
		: (value ?? null);

/** The source a fact came from, for its citation mark. */
export type SourceId = 'ndc' | 'spl' | 'label' | 'rxnav' | 'catalog';
