/**
 * Reconstitution tables from SPL labels.
 *
 * RxNorm cannot answer "how do I reconstitute this vial", and the gap is
 * structural rather than a data-quality lapse: RxNorm has no injectable powder
 * dose form at all. It ships `Powder for Oral Solution`, `Powder for Nasal
 * Solution`, `Powder for Intravesical Solution` — but every lyophilized vial
 * collapses into plain `Injection`. Ceftriaxone 1 g (RxCUI 1665021) is a
 * dry-fill vial whose DF is `Injection` and whose DFG is `Injectable Product`,
 * indistinguishable by dose form from a ready-to-use ampule. So dose form is
 * the wrong signal; see `needsReconstitution` for the one that works, and
 * `medication/ingredient-content.ts` for why the strength denominator can't be trusted either.
 *
 * The instructions themselves live only in the SPL label, and — this is the
 * part that gets missed — usually not in the prose. openFDA splits tabular
 * content out of `dosage_and_administration` into a parallel
 * `dosage_and_administration_table` array of raw SPL markup. Scanning the
 * prose for a "reconstitute with N mL" sentence finds ceftriaxone's calcium
 * *warning* and none of its volumes, because the volumes are a matrix: vial
 * size down the stub column, target concentration across the header, diluent
 * volume in the cells.
 *
 * Everything here is pure and offline. Fetching is the caller's job.
 *
 * @module
 */

import { isVialForm } from '../medication/ingredient-content.js';
import { mgPer } from '../medication/units.js';
import {
	diluentList,
	diluentsIn,
	type ReconstitutionRoute,
	ROUTE_HEADING,
	routeList,
	routesIn
} from './reconstitution-terms.js';

/** One reconstitution instruction: a vial size and what to add to it. */
export interface ReconstitutionRow {
	/** Labeled content of the vial, in mg. */
	vialMassMg: number;
	/** Diluent to add, in mL. */
	diluentMl: number;
	/**
	 * Concentration the label states this yields, in mg/mL, or null when the
	 * table doesn't say. Never computed from mass ÷ volume: powder displaces
	 * diluent, so the yielded volume exceeds what was added and the arithmetic
	 * concentration is wrong — for ceftriaxone 1 g + 9.6 mL the label declares
	 * 100 mg/mL, not the 104 mg/mL the division gives.
	 */
	concentrationMgPerMl: number | null;
	/**
	 * Volume the label says the reconstituted vial yields or allows withdrawing
	 * ("Withdrawal Volume", "Approximate Available Volume"), in mL, or null.
	 * Never read as diluent: 1.5 g ampicillin/sulbactam takes 3.2 mL and
	 * yields 4 mL, and the two sit side by side in the same row.
	 */
	finalVolumeMl: number | null;
	/**
	 * The final volume sits under a "to be Withdrawn" header: the label's
	 * volume for the vial's whole content, not what the vial holds. An
	 * "Available Volume" can include overfill (ceftazidime's 10.8 mL, of which
	 * 10 mL is the 1 g dose); a withdrawal volume cannot.
	 */
	withdrawn?: true;
	/** Routes the table assigns this row (section row, column header or stub), when it does. */
	routes?: ReconstitutionRoute[];
	/** Diluents the table names for this row (`reconstitution-terms.ts` codes). */
	diluents?: string[];
}

const normalizeQuantity = (text: string) =>
	text
		.replace(/(?<=\d),(?=\d{3}\b)/g, '')
		.replace(/[µμ]/g, 'u')
		.replace(/milligrams?/gi, 'mg')
		.replace(/micrograms?/gi, 'mcg')
		.replace(/grams?/gi, 'g')
		.replace(/millilit(?:er|re)s?/gi, 'mL')
		// Footnote markers trailing a cell: ceftazidime's "10.8*" and "11.5**".
		.replace(/\s*[*†‡§¶]+\s*$/, '');

/** A trailing "vial" is allowed: ceftazidime's stub reads "1 gram vial". */
const MASS =
	/^\s*([\d.]+)\s*(mcg|ug|mg|gm|g)(?:\s*(?:\/|per\s+)\s*(?:single[- ]dose\s+)?vials?\s*\**|\s+(?:single[- ]dose\s+)?vials?\s*\**)?\s*$/i;
const VOLUME = /^\s*([\d.]+)\s*(m[Ll]|milliliters?)\s*$/;
/** A header like "250 mg/mL" naming the concentration this column produces. */
const CONCENTRATION = /([\d.]+)\s*(mcg|ug|mg|gm|g)\s*(?:\/|per)\s*(?:([\d.]+)\s*)?mL\b/i;

const finite = (value: number): number | null =>
	Number.isFinite(value) && value > 0 ? value : null;

/** Milligrams from a bare mass cell ("1 g", "250 mg"), or null if it isn't one. */
export function parseMassMg(text: string): number | null {
	const match = MASS.exec(normalizeQuantity(text));
	if (!match) return null;
	return finite(Number(match[1]) * mgPer(match[2])!);
}

/**
 * A stub cell naming the vial and, in parentheses, the route its row is for:
 * cefepime's "1 g (IV)" and "1 g (IM)" rows under a single "Single-Dose Vials
 * for Intravenous (IV)/Intramuscular (IM) Administration" header. Only route
 * words may sit in the parentheses, so "1 g (as the sodium salt)" stays text.
 */
const MASS_WITH_ROUTE =
	/^\s*(.+?)\s*\(\s*((?:I\.?V\.?|I\.?M\.?|S\.?C\.?|SQ)(?:\s*(?:\/|,|or|and)\s*(?:I\.?V\.?|I\.?M\.?|S\.?C\.?|SQ))*)\s*\)\s*$/i;

/** A stub cell's vial mass and the routes it names, or null if it states no mass. */
export function parseMassCell(text: string): { mg: number; routes: ReconstitutionRoute[] } | null {
	const bare = parseMassMg(text);
	if (bare !== null) return { mg: bare, routes: [] };
	const match = MASS_WITH_ROUTE.exec(text);
	const mg = match ? parseMassMg(match[1]) : null;
	return mg === null ? null : { mg, routes: routesIn(match![2].toUpperCase()) };
}

/** Milliliters from a bare volume cell ("3.6 mL"), or null if it isn't one. */
export function parseVolumeMl(text: string): number | null {
	const match = VOLUME.exec(normalizeQuantity(text));
	if (!match) return null;
	return finite(Number(match[1]));
}

/** mg/mL from a header like "350 mg/mL", or null when it names no concentration. */
export function parseConcentrationMgPerMl(text: string): number | null {
	const match = CONCENTRATION.exec(normalizeQuantity(text));
	if (!match) return null;
	return finite((Number(match[1]) * mgPer(match[2])!) / Number(match[3] ?? 1));
}

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

/** Cell text: strip SPL's `<paragraph>`/`<content>` wrappers and decode entities. */
const cellText = (markup: string): string =>
	markup
		.replace(
			/<(?:[\w.-]+:)?(?:footnote|sup)\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?(?:footnote|sup)>/gi,
			''
		)
		.replace(/<[^>]*>/g, ' ')
		.replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
		.replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
		.replace(/&([a-z]+);/gi, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole)
		.replace(/\s+/g, ' ')
		.trim();

const spanOf = (attrs: string, name: string): number => {
	const match = new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i').exec(attrs);
	const value = match ? Number(match[1]) : 1;
	// Clamp: a malformed span must not blow up the grid or loop forever.
	return Number.isFinite(value) && value >= 1 && value <= 64 ? value : 1;
};

/**
 * Expand one SPL `<table>` into a dense grid of cell strings, honoring rowspan
 * and colspan so a header that straddles two columns is repeated into both.
 * Ceftriaxone's table needs this: "Amount of Diluent to be Added" spans the two
 * concentration columns, and "Vial Dosage Size" spans both header rows.
 */
export function toGrid(tableMarkup: string): string[][] {
	const grid: string[][] = [];
	// SPL puts <tfoot> before <tbody>, so read in source order a footnote lands
	// between the header and the body and would be taken for a header row.
	const body = tableMarkup
		.replace(/(<\/?)[\w.-]+:/g, '$1')
		.replace(/<tfoot\b[\s\S]*?<\/tfoot>/gi, '');
	const rows = body.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];

	rows.forEach((row, rowIndex) => {
		grid[rowIndex] ??= [];
		let column = 0;
		// An empty cell may be self-closing (`<td valign="top"/>`); matched as an
		// open tag it would swallow the next cell and shift the row left.
		for (const cell of row.match(/<t[hd]\b[^>]*\/>|<t[hd]\b[^>]*>[\s\S]*?<\/t[hd]>/gi) ?? []) {
			const attrs = /<t[hd]\b([^>]*)>/i.exec(cell)?.[1] ?? '';
			const text = cellText(cell.replace(/^<t[hd]\b[^>]*>|<\/t[hd]>$/gi, ''));
			const colspan = spanOf(attrs, 'colspan');
			const rowspan = spanOf(attrs, 'rowspan');

			while (grid[rowIndex][column] !== undefined) column++; // skip cells a rowspan above already filled
			for (let r = 0; r < rowspan; r++) {
				grid[rowIndex + r] ??= [];
				for (let c = 0; c < colspan; c++) grid[rowIndex + r][column + c] = text;
			}
			column += colspan;
		}
	});

	// A cell an earlier rowspan never reached stays a hole; make it a string.
	return grid.map((row) => Array.from(row, (cell) => cell ?? ''));
}

// What a column's header says its volumes are. Diluent is tested first:
// "Volume of Diluent to be Added" names both a volume and the diluent.
const DILUENT_HEADER = /diluent|\badd(?:ed)?\b|reconstitut|sterile water|water for injection/i;
const FINAL_HEADER = /withdraw|available|final|yield|resulting|approximate volume|total volume/i;
const CONCENTRATION_HEADER = /concentration|strength|(?:mg|mcg|ug|gm|g)\s*(?:\/|per)\s*mL/i;

type ColumnRole = 'diluent' | 'final' | 'concentration' | 'unknown';

/**
 * mg/mL from a concentration-column cell: stated outright ("250 mg/mL"), or a
 * bare mass ("250 mg", "250") when the column's header supplies "/mL".
 */
function perMlCell(cell: string, header: string): number | null {
	const stated = parseConcentrationMgPerMl(cell);
	if (stated !== null) return stated;
	const unit = /\b(mcg|ug|mg|gm|g)\s*(?:\/|per)\s*mL\b/i.exec(normalizeQuantity(header));
	if (!unit) return null;
	const bare = /^\s*([\d.]+)\s*(mcg|ug|mg|gm|g)?\s*$/i.exec(normalizeQuantity(cell));
	if (!bare) return null;
	return finite(Number(bare[1]) * mgPer(bare[2] ?? unit[1])!);
}

/**
 * Reconstitution rows from one SPL table, or `[]` when the table isn't one.
 *
 * Requires each row to pair a mass with a volume, which is what keeps the
 * stability and compatibility tables — same label, no mass/volume pairs — from
 * being read as instructions. The concentration comes from the header of the
 * column the volume sits in, so a matrix table yields one row per
 * (vial size, concentration) pair.
 *
 * A volume column is only read as diluent when its header says so, names a
 * concentration (ceftriaxone's matrix), or is the table's sole unlabeled
 * volume column. Ampicillin/sulbactam's "Vial Size | Volume of Diluent to be
 * Added | Withdrawal Volume" table otherwise reads as two diluent amounts per
 * vial; several unlabeled volume columns are ambiguous and yield nothing.
 *
 * The diluent may be named only in the table's title — its `<caption>`, or
 * the "Table 4: Volume of Sterile Water for Injection…" paragraph a document
 * puts above it (`contextTitle`) — and is read from there when neither the
 * column nor the row names one.
 */
export function parseReconstitutionTable(
	tableMarkup: string,
	contextRoutes: readonly ReconstitutionRoute[] = [],
	contextTitle = ''
): ReconstitutionRow[] {
	const grid = toGrid(tableMarkup);
	const caption = /<(?:[\w.-]+:)?caption\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?caption>/i.exec(
		tableMarkup
	);
	const titleDiluents = diluentsIn(`${caption ? cellText(caption[1]) : ''} ${contextTitle}`);
	// Units in column headers apply to bare numeric body cells only.
	const units: (string | undefined)[] = [];
	for (const row of grid) {
		row.forEach((cell, c) => {
			const normalized = normalizeQuantity(cell);
			if (/^\s*[\d.]+\s*$/.test(normalized) && units[c]) row[c] = `${normalized} ${units[c]}`;
			else if (!/\d/.test(normalized)) {
				const unit = /\b((?:mcg|ug|mg|gm|g)\s*(?:\/|per)\s*mL|mcg|ug|mg|gm|g|mL)\b/i.exec(
					normalized
				);
				if (unit) units[c] = unit[1];
			}
		});
	}
	if (grid.length < 2) return [];
	// A range cell is two steps: cefotetan's 2 g row adds "10 to 20" mL for
	// "11 to 21" mL at "182 to 95" mg/mL — the low ends together, the high ends
	// together. Only rows naming a vial are split.
	const RANGE = /^\s*([\d.]+)\s*(?:to|-|–)\s*([\d.]+)\s*$/i;
	for (let r = grid.length - 1; r >= 0; r--) {
		const row = grid[r];
		if (!row.some((cell) => parseMassCell(cell) !== null)) continue;
		if (!row.some((cell) => RANGE.test(normalizeQuantity(cell)))) continue;
		const end = (i: 1 | 2) =>
			row.map((cell, c) => {
				const range = RANGE.exec(normalizeQuantity(cell));
				return range ? `${range[i]}${units[c] ? ` ${units[c]}` : ''}` : cell;
			});
		grid.splice(r, 1, end(1), end(2));
	}

	// Header rows are the leading rows holding no mass value; the vial sizes
	// start at the first row that does.
	const firstBody = grid.findIndex((row) => row.some((cell) => parseMassCell(cell) !== null));
	if (firstBody < 1) return [];

	// A full-width "Intramuscular" row is a section divider, not a header: it
	// says which route the rows beneath it are for. Read as a header it would
	// stamp its route onto every column of the table.
	const sectionRoutes = (row: string[]): ReconstitutionRoute[] | null => {
		const cells = new Set(row.filter((cell) => cell.trim()));
		if (cells.size !== 1) return null;
		const routes = routesIn([...cells][0]);
		return routes.length ? routes : null;
	};
	const leading = grid.slice(0, firstBody);
	const headers = leading.filter((row) => !sectionRoutes(row));
	// Failing a divider, the route the document states above the table.
	let section: readonly ReconstitutionRoute[] =
		leading.map(sectionRoutes).filter(Boolean).pop() ?? contextRoutes;
	const columnConcentration = (column: number): number | null => {
		// Nearest header upward wins: the "250 mg/mL" subheader is more
		// specific than the "Amount of Diluent" banner spanning it.
		for (let r = headers.length - 1; r >= 0; r--) {
			const found = parseConcentrationMgPerMl(headers[r][column] ?? '');
			if (found !== null) return found;
		}
		return null;
	};
	const headerText = (column: number): string => headers.map((row) => row[column] ?? '').join(' ');
	const rowConcentration = (row: string[]): number | null => {
		// A body cell with a concentration may sit under an "Approximate
		// concentration" header or simply beside its corresponding volume.
		for (let c = 0; c < row.length; c++) {
			if (!CONCENTRATION_HEADER.test(headerText(c))) continue;
			const found = parseConcentrationMgPerMl(row[c] ?? '');
			if (found !== null) return found;
		}
		for (const cell of row) {
			const found = parseConcentrationMgPerMl(cell);
			if (found !== null) return found;
		}
		return null;
	};

	const body = grid.slice(firstBody);
	const width = Math.max(...body.map((row) => row.length));
	const roles: ColumnRole[] = Array.from({ length: width }, (_, column) => {
		const text = headerText(column);
		if (/diluent|\badd(?:ed)?\b|sterile water|water for injection/i.test(text)) return 'diluent';
		if (
			FINAL_HEADER.test(text) ||
			/volume.*(?:after|following) reconstitution|reconstituted volume/i.test(text)
		)
			return 'final';
		if (CONCENTRATION_HEADER.test(text) && columnConcentration(column) === null)
			return 'concentration';
		if (DILUENT_HEADER.test(text) || columnConcentration(column) !== null) return 'diluent';
		return 'unknown';
	});
	// With no header naming the diluent, a lone unlabeled volume column is it.
	const volumeColumn = (column: number) =>
		body.some((row) => parseVolumeMl(row[column] ?? '') !== null);
	const unknownVolumes = roles.filter((role, c) => role === 'unknown' && volumeColumn(c));
	if (!roles.includes('diluent') && unknownVolumes.length === 1) {
		roles[roles.findIndex((role, c) => role === 'unknown' && volumeColumn(c))] = 'diluent';
	}

	// A stub or "Diluent" column can name route and diluent in the row itself;
	// only text cells are read, never quantities.
	const textCells = (row: string[]) =>
		row
			.filter(
				(cell) =>
					parseMassCell(cell) === null &&
					parseVolumeMl(cell) === null &&
					parseConcentrationMgPerMl(cell) === null
			)
			.join(' ');

	// A blank concentration cell continues the one above: Wilshire's vancomycin
	// kit table states "25 mg/mL" once for both the 3.75 g and 7.5 g bottles.
	roles.forEach((role, column) => {
		if (role !== 'concentration') return;
		body.forEach((row, r) => {
			if (
				r > 0 &&
				!row[column]?.trim() &&
				// Never into a route divider: ceftazidime's blank "Intravenous" row
				// would gain a cell and stop reading as one.
				!sectionRoutes(row) &&
				parseConcentrationMgPerMl(body[r - 1][column] ?? '') !== null
			)
				row[column] = body[r - 1][column];
		});
	});

	const rows: ReconstitutionRow[] = [];
	for (const row of body) {
		const divider = sectionRoutes(row);
		if (divider) {
			section = divider;
			continue;
		}
		// A "Dose" column holds masses too, but not the vial's: olanzapine
		// pamoate tabulates Dose | Vial Strength | Diluent, and its 150 mg dose
		// comes from the 210 mg vial. Prefer a column the header calls the vial.
		const isMass = (c: number) => parseMassCell(row[c] ?? '') !== null;
		const vialColumn = row.findIndex((_, c) => VIAL_HEADER.test(headerText(c)) && isMass(c));
		const massIndex =
			vialColumn >= 0
				? vialColumn
				: row.findIndex((_, c) => isMass(c) && !DOSE_HEADER.test(headerText(c)));
		if (massIndex < 0) continue;
		const rowText = textCells(row);
		const { mg: vialMassMg, routes: massRoutes } = parseMassCell(row[massIndex])!;

		let finalVolumeMl: number | null = null;
		let withdrawn = false;
		// A body cell like "375 mg/mL" under "Approximate Concentration" beats
		// a header that names none.
		let bodyConcentration: number | null = null;
		for (let column = 0; column < row.length; column++) {
			// A concentration column whose header carries the per-mL unit may
			// write bare masses: ampicillin's "Concentration (in mg/mL)" over
			// "250 mg". Never the vial-size cell itself.
			if (roles[column] === 'concentration' && column !== massIndex)
				bodyConcentration ??= perMlCell(row[column], headerText(column));
			// The final volume may sit left of the vial size, as in the kit table.
			if (roles[column] === 'final' && finalVolumeMl === null) {
				finalVolumeMl = parseVolumeMl(row[column]);
				withdrawn = finalVolumeMl !== null && /withdraw/i.test(headerText(column));
			}
			if (column <= massIndex) continue;
			if (parseVolumeMl(row[column]) === null)
				bodyConcentration ??= parseConcentrationMgPerMl(row[column]);
		}

		for (let column = massIndex + 1; column < row.length; column++) {
			if (roles[column] !== 'diluent') continue;
			const diluentMl = parseVolumeMl(row[column]);
			if (diluentMl === null) continue; // an em-dash "not applicable" cell
			// Most specific first: the column ("Diluent for IM Use"), the row's
			// own stub, then the section divider above it.
			const columnRoutes = routesIn(headerText(column));
			const stubRoutes = massRoutes.length ? massRoutes : routesIn(rowText);
			const routes = routeList(
				columnRoutes.length ? columnRoutes : stubRoutes.length ? stubRoutes : section
			);
			const named = [...diluentsIn(headerText(column)), ...diluentsIn(rowText)];
			const diluents = diluentList(named.length ? named : titleDiluents);
			rows.push({
				vialMassMg,
				diluentMl,
				concentrationMgPerMl:
					columnConcentration(column) ?? bodyConcentration ?? rowConcentration(row),
				finalVolumeMl,
				...(withdrawn ? { withdrawn: true as const } : {}),
				...(routes ? { routes } : {}),
				...(diluents ? { diluents } : {})
			});
		}
	}
	return rows;
}

/** Headers naming the vial's own content, and ones naming a dose drawn from it. */
const VIAL_HEADER = /\b(?:vial|bottle)\s*(?:strength|size|content)|\bstrength\b|\blabel claim\b/i;
const DOSE_HEADER = /^\s*(?:(?:prescribed|recommended|desired)\s+)?dose\b/i;

/** The openFDA fields carrying tabular content worth mining, richest first. */
export const TABLE_SECTIONS = [
	'dosage_and_administration_table',
	'how_supplied_table',
	'spl_unclassified_section_table'
] as const;

/** How far above a table to look for the heading that introduces it. */
const HEADING_WINDOW = 2500;

/**
 * The route a table sits under in document order, from the nearest
 * administration heading above it. Ceftriaxone's label writes "Intramuscular
 * Administration: Reconstitute ... with the appropriate diluent" and then the
 * 250/350 mg/mL table, then "Intravenous Administration:" and the 100 mg/mL
 * table; nothing in either table says which it is. Only a document keeps this
 * — openFDA's `_table` arrays have lost their surroundings — so it is read
 * from the SPL XML, and table text in the window is dropped so a previous
 * table's "Diluent for IM Use" column cannot pose as a heading.
 */
function routesAbove(markup: string, tableStart: number): ReconstitutionRoute[] {
	const window = markup
		.slice(Math.max(0, tableStart - HEADING_WINDOW), tableStart)
		.replace(/^(?:(?!<(?:[\w.-]+:)?table\b)[\s\S])*?<\/(?:[\w.-]+:)?table>/i, ' ')
		.replace(/<(?:[\w.-]+:)?table\b[\s\S]*?<\/(?:[\w.-]+:)?table>/gi, ' ')
		.replace(/<[^>]*>/g, ' ');
	const headings = [...window.matchAll(ROUTE_HEADING)];
	return headings.length ? routesIn(headings[headings.length - 1][0]) : [];
}

/**
 * The title a document gives the table that follows it: the paragraph
 * immediately above, when it reads as one — "Table 4: …" or wholly bold, as
 * meropenem's "Table 4: Volume of Sterile Water for Injection for
 * Reconstitution of Injection Vials" is. An ordinary sentence above a table
 * is the prose parser's to read, not a title.
 */
function titleAbove(markup: string, tableStart: number): string {
	const before = markup.slice(Math.max(0, tableStart - HEADING_WINDOW), tableStart);
	const last =
		/<((?:[\w.-]+:)?(?:paragraph|p))\b[^>]*>((?:(?!<\/?\1\b)[\s\S])*)<\/\1>(?:\s|<\/?(?:[\w.-]+:)?(?:text|div|br)\b[^>]*>)*$/i.exec(
			before
		);
	if (!last) return '';
	const text = cellText(last[2]);
	const bold =
		/^\s*<(?:[\w.-]+:)?(?:content|b|strong)\b[^>]*>[\s\S]*<\/(?:[\w.-]+:)?(?:content|b|strong)>\s*$/i.test(
			last[2]
		);
	return /^\s*table\s+\d+/i.test(text) || bold ? text : '';
}

/** Every reconstitution row across a label's tables, de-duplicated. */
export function reconstitutionFromLabel(label: Record<string, unknown>): ReconstitutionRow[] {
	const rows: ReconstitutionRow[] = [];

	for (const section of new Set([
		...TABLE_SECTIONS,
		...Object.keys(label).filter((key) => key.endsWith('_table'))
	])) {
		const tables = label[section];
		if (!Array.isArray(tables)) continue;
		for (const table of tables) {
			if (typeof table !== 'string') continue;
			const found = [
				...table.matchAll(/<(?:[\w.-]+:)?table\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?table>/gi)
			];
			if (!found.length) rows.push(...parseReconstitutionTable(table));
			for (const match of found) {
				rows.push(
					...parseReconstitutionTable(
						match[0],
						routesAbove(table, match.index),
						titleAbove(table, match.index)
					)
				);
			}
		}
	}
	return dedupeReconstitutionRows(rows);
}

// ── Bottles for oral constitution ────────────────────────────────────────────
// An oral powder is tabulated by what it becomes, not by what it contains:
// "Strength | Bottle Size | Amount of Water Required for Reconstitution", with
// "200 mg/5 mL | 100 mL | 69 mL". There is no vial mass to key a row on, so
// these never pass `parseReconstitutionTable`'s mass/volume test — and the
// bottle size is the finished volume, which is the fact worth having.

/** One oral-constitution instruction: a bottle, its water, its strength. */
export interface BottleReconstitution {
	/** Volume the constituted bottle holds, in mL — the size the carton states. */
	bottleMl: number;
	/** Water to add, in mL. */
	waterMl: number;
	/** Combined strength the row is for, in mg/mL, when the table says. */
	concentrationMgPerMl: number | null;
	/** Diluents the water column's header names ("Amount of Purified Water"). */
	diluents?: string[];
}

/**
 * Combined mg/mL from a strength cell: "Oral Suspension 200 mg/5 mL" is 40,
 * and amoxicillin/clavulanate's "250 mg/62.5 mg per 5 mL" is 62.5 — every
 * mass before the volume denominator, summed, as the package's per-mL
 * ingredient strengths sum.
 */
export function parseCombinedConcentration(text: string): number | null {
	const normalized = normalizeQuantity(text);
	const denominators = [...normalized.matchAll(/(?:\/|\bper\b)\s*(?:([\d.]+)\s*)?mL\b/gi)];
	const last = denominators[denominators.length - 1];
	if (!last) return null;
	const masses = [...normalized.slice(0, last.index).matchAll(/([\d.]+)\s*(mcg|ug|mg|gm|g)\b/gi)];
	const per = finite(Number(last[1] ?? 1));
	if (!masses.length || per === null) return null;
	const total = masses.reduce((sum, m) => sum + Number(m[1]) * mgPer(m[2])!, 0);
	return finite(total / per);
}

const volumesIn = (cell: string): number[] =>
	[...normalizeQuantity(cell).matchAll(/([\d.]+)\s*mL\b/gi)].flatMap((m) => {
		const value = finite(Number(m[1]));
		return value === null ? [] : [value];
	});

/**
 * Bottle rows from one SPL table, or `[]` when it isn't a bottle table.
 *
 * The header row names a bottle column and a water column. A strength cell
 * left blank continues the one above (amoxicillin lists 200 mg/5 mL once for
 * its three bottles), and a cell listing several volumes ("75 mL 100 mL
 * 150 mL") pairs with its water cell in order — only when the counts agree.
 */
export function parseBottleTable(tableMarkup: string): BottleReconstitution[] {
	const grid = toGrid(tableMarkup);
	const headerIndex = grid.findIndex(
		(row) =>
			row.some((cell) => /\bbottle\b/i.test(cell) && !/water|diluent/i.test(cell)) &&
			row.some((cell) => /water|diluent/i.test(cell))
	);
	if (headerIndex < 0) return [];
	const header = grid[headerIndex];
	const bottleColumn = header.findIndex(
		(cell) => /\bbottle\b/i.test(cell) && !/water|diluent/i.test(cell)
	);
	const waterColumn = header.findIndex(
		(cell, c) => c !== bottleColumn && /water|diluent/i.test(cell)
	);
	const strengthColumn = header.findIndex((cell) => /strength/i.test(cell));
	const diluents = diluentList(diluentsIn(header[waterColumn] ?? ''));

	const rows: BottleReconstitution[] = [];
	let strength: number | null = null;
	for (const row of grid.slice(headerIndex + 1)) {
		if (strengthColumn >= 0 && row[strengthColumn]?.trim())
			strength = parseCombinedConcentration(row[strengthColumn]);
		const bottles = volumesIn(row[bottleColumn] ?? '');
		const waters = volumesIn(row[waterColumn] ?? '');
		if (!bottles.length || bottles.length !== waters.length) continue;
		bottles.forEach((bottleMl, i) => {
			// Water beyond the finished volume is not constitution; it is a misread.
			if (waters[i] > bottleMl * 1.02) return;
			rows.push({
				bottleMl,
				waterMl: waters[i],
				concentrationMgPerMl: strength,
				...(diluents ? { diluents } : {})
			});
		});
	}
	return rows;
}

/** Every bottle row across a label's tables, de-duplicated. */
export function bottleReconstitutionFromLabel(
	label: Record<string, unknown>
): BottleReconstitution[] {
	const rows = new Map<string, BottleReconstitution>();
	for (const section of new Set([
		...TABLE_SECTIONS,
		...Object.keys(label).filter((key) => key.endsWith('_table'))
	])) {
		const tables = label[section];
		if (!Array.isArray(tables)) continue;
		for (const table of tables) {
			if (typeof table !== 'string') continue;
			const found = table.match(/<(?:[\w.-]+:)?table\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?table>/gi) ?? [
				table
			];
			for (const markup of found) {
				for (const row of parseBottleTable(markup)) {
					rows.set(
						`${row.bottleMl}|${row.waterMl}|${row.concentrationMgPerMl}|${row.diluents}`,
						row
					);
				}
			}
		}
	}
	return [...rows.values()];
}

/** Remove exact duplicates while preserving conflicting label alternatives. */
export function dedupeReconstitutionRows(rows: readonly ReconstitutionRow[]): ReconstitutionRow[] {
	const byInstruction = new Map<string, ReconstitutionRow>();
	const instruction = (row: ReconstitutionRow) =>
		`${row.vialMassMg}|${row.diluentMl}|${row.concentrationMgPerMl}|${row.finalVolumeMl}|${row.routes}`;
	// openFDA's copy of a table has lost the title above it; the SPL's copy,
	// read with its title, names the diluent. They are one instruction.
	const named = new Set(rows.filter((row) => row.diluents).map(instruction));
	for (const row of rows) {
		if (!row.diluents && named.has(instruction(row))) continue;
		byInstruction.set(`${instruction(row)}|${row.diluents}`, row);
	}
	return [...byInstruction.values()];
}

// ── Does this RxNorm concept need reconstituting at all? ─────────────────────
// Since every lyophilized vial is dose form `Injection`, the working signal is
// the strength denominator instead: a ready-to-use injectable always declares a
// concentration ("40 MG/ML"), because the volume is a physical fact about the
// container. A dry-fill vial has no volume until someone adds one, so its
// strength is bare mass ("1000 MG"). Checked across known powders (ceftriaxone,
// cefazolin, vancomycin, ampicillin/sulbactam, pembrolizumab, trastuzumab,
// azacitidine) and known ready-to-use products (ondansetron, ketorolac,
// heparin, insulin glargine, methylprednisolone acetate), this separates them
// where dose form does not.
//
// It is a screen, not a determination: it says a concept *may* require
// reconstitution and is worth a label lookup. Only the SPL settles it.

/** A strength carrying a per-volume denominator — i.e. a real concentration. */
const PER_VOLUME = /\/\s*(?:[\d.]+\s*)?m[Ll]\b/i;

/**
 * Whether an RxNorm concept looks like a vial requiring reconstitution.
 *
 * `doseForm` is the DF or DFG name (`related.json?tty=DF+DFG`), and `strength`
 * the SCDC strength or `AVAILABLE_STRENGTH` attribute — note that dose form is
 * absent from `allProperties.json?prop=attributes`, so it has to be fetched as
 * a related concept.
 */
export function needsReconstitution(doseForm: string, strength: string): boolean {
	return isVialForm(doseForm) && strength.trim() !== '' && !PER_VOLUME.test(strength);
}
