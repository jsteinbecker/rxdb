/**
 * Parsing and editing helpers for `TokenField`: splits a token template such as
 * `"{ingredient} *{dose}"` into display segments (a leading `*` marks a token optional), and finds whole tokens around the
 * caret so the field can insert, skip and delete them as single units.
 */

/** A token a field accepts, offered as a clickable chip under the field. */
export interface TokenOption {
	/** The name between the delimiters, e.g. `"dose"` for `{dose}`. */
	name: string;
	/** Short label on the palette chip. @default the name */
	label?: string;
	/** One line on what the token fills in, shown as the chip's tooltip. */
	description?: string;
}

/** How visible space characters are drawn in the field. */
export type SpaceMarks =
	/** Never mark spaces. */
	| 'none'
	/** Mark spaces that are easy to miss: leading, trailing, and runs of two or more. */
	| 'edges'
	/** Mark every space; for values where spacing is the whole point, like a joiner. */
	| 'all';

/** One run of the value as the field draws it. */
export type Segment =
	| { kind: 'text'; text: string }
	| { kind: 'space'; text: string }
	| { kind: 'token'; text: string; name: string; known: boolean; optional: boolean }
	| { kind: 'group'; text: string };

export interface SegmentOptions {
	/** Opening and closing token delimiters. @default ['{', '}'] */
	delimiters?: readonly [string, string];
	/** Optional-section delimiters, or null when the field has none. @default null */
	groups?: readonly [string, string] | null;
	/** Token names that count as known; others render as invalid chips. Empty means any. */
	known?: readonly string[];
	/** Which spaces become marks. @default 'none' */
	spaces?: SpaceMarks;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Prefix that marks a token optional: blanked, with the text joining it, when its value is empty. */
export const OPTIONAL_MARK = '*';

/**
 * The regex for a whole, stylistically correct token: an optional `*`, delimiter, word
 * characters, delimiter. Group 1 is the `*` (or empty), group 2 the name.
 */
export function tokenPattern(delimiters: readonly [string, string] = ['{', '}']): RegExp {
	return new RegExp(
		`(${escape(OPTIONAL_MARK)}?)${escape(delimiters[0])}(\\w+)${escape(delimiters[1])}`,
		'g'
	);
}

/** Whether `name` appears in `value` as a token. */
export function hasToken(
	value: string,
	name: string,
	delimiters: readonly [string, string] = ['{', '}']
): boolean {
	return [...value.matchAll(tokenPattern(delimiters))].some((match) => match[2] === name);
}

/**
 * Toggle the optional `*` on every `name` token in `value`: if any is required they all
 * become optional, otherwise they all become required.
 */
export function toggleOptional(
	value: string,
	name: string,
	delimiters: readonly [string, string] = ['{', '}']
): string {
	const matches = [...value.matchAll(tokenPattern(delimiters))].filter(
		(match) => match[2] === name
	);
	const makeOptional = matches.some((match) => !match[1]);
	const bare = `${delimiters[0]}${name}${delimiters[1]}`;
	return value.replace(tokenPattern(delimiters), (whole, _mark: string, found: string) =>
		found === name ? (makeOptional ? OPTIONAL_MARK : '') + bare : whole
	);
}

/** Split `value` into the segments the field's overlay draws, in order; joined they equal `value`. */
export function segment(value: string, options: SegmentOptions = {}): Segment[] {
	const { delimiters = ['{', '}'], groups = null, known = [], spaces = 'none' } = options;
	const out: Segment[] = [];
	const pushText = (text: string, offset: number) => {
		if (!text) return;
		if (spaces === 'none') {
			out.push({ kind: 'text', text });
			return;
		}
		// Split on spaces; mark the ones the mode asks for.
		for (const match of text.matchAll(/ +|[^ ]+/g)) {
			const run = match[0];
			const start = offset + match.index;
			const end = start + run.length;
			const edge = start === 0 || end === value.length || run.length > 1;
			if (run[0] === ' ' && (spaces === 'all' || edge)) {
				for (const ch of run) out.push({ kind: 'space', text: ch });
			} else {
				const last = out.at(-1);
				if (last?.kind === 'text') last.text += run;
				else out.push({ kind: 'text', text: run });
			}
		}
	};
	const groupChars = groups ? new Set(groups) : new Set<string>();
	let cursor = 0;
	const flushText = (end: number) => {
		// Text between tokens, with optional-section brackets pulled out.
		let start = cursor;
		for (let i = cursor; i < end; i++) {
			if (groupChars.has(value[i])) {
				pushText(value.slice(start, i), start);
				out.push({ kind: 'group', text: value[i] });
				start = i + 1;
			}
		}
		pushText(value.slice(start, end), start);
		cursor = end;
	};
	for (const match of value.matchAll(tokenPattern(delimiters))) {
		flushText(match.index);
		out.push({
			kind: 'token',
			text: match[0],
			name: match[2],
			known: known.length === 0 || known.includes(match[2]),
			optional: match[1] === OPTIONAL_MARK
		});
		cursor = match.index + match[0].length;
	}
	flushText(value.length);
	return out;
}

/** The `[start, end)` range of the whole token touching `index` from `side`, or null. */
export function tokenAt(
	value: string,
	index: number,
	side: 'before' | 'after',
	delimiters: readonly [string, string] = ['{', '}']
): [number, number] | null {
	for (const match of value.matchAll(tokenPattern(delimiters))) {
		const start = match.index;
		const end = start + match[0].length;
		if (side === 'before' && end === index) return [start, end];
		if (side === 'after' && start === index) return [start, end];
		if (start > index) break;
	}
	return null;
}

/** Names of tokens in `value` that are not in `known`, without repeats. */
export function unknownTokens(
	value: string,
	known: readonly string[],
	delimiters: readonly [string, string] = ['{', '}']
): string[] {
	if (known.length === 0) return [];
	const names = [...value.matchAll(tokenPattern(delimiters))].map((match) => match[2]);
	return [...new Set(names.filter((name) => !known.includes(name)))];
}
