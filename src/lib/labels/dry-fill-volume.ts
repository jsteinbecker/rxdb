/**
 * What does a dry-fill vial's labeled volume actually mean?
 *
 * `medication/ingredient-content.ts` establishes that a lyophilized vial's
 * strength denominator is labeler choice, not physics, and keys content
 * equivalence on the mass numerator instead. That fixes *concept* grouping. It does not fix the
 * presentation tier, which reads its volume from the packaging description —
 * and that number is the same labeler choice wearing a different hat.
 *
 * Piperacillin/tazobactam 225 mg/mL is the clean case. Every one of these
 * packages holds one of exactly two vials, 13.5 g or 40.5 g of drug substance:
 *
 * ```text
 *   Hospira    0409-2999   "12 g/60mL"    60 mL in 1 VIAL, PHARMACY BULK
 *   Sandoz     0781-3117   "12 g/100mL"   (13.5 g, same vial)
 *   Provepharm 81284-155   "36 g/180mL"   180 mL in 1 VIAL, PHARMACY BULK
 *   Sagent     25021-181   "36 g/152mL"   152 mL in 1 BOTTLE
 *   Sandoz     0781-3180   "36 g/250mL"   250 mL in 1 VIAL, PHARMACY BULK
 *   Eugia      55150-473   "36 g/250mL"   152 mL in 1 VIAL, PHARMACY BULK
 * ```
 *
 * and the labels say why they disagree. Sagent: "Reconstitute the pharmacy bulk
 * package bottle with exactly 152 mL ... to a concentration of 200 mg per mL of
 * piperacillin". Hospira: "with exactly 51 mL". Both describe the same
 * reconstitution — 200 mg/mL piperacillin — so 152 mL is *diluent added* while
 * Hospira's 60 mL is the *volume that results* from adding 51 mL. Sandoz's
 * 250 mL is neither: it is the bottle's capacity. Eugia writes one number in
 * the strength and another in the packaging.
 *
 * Three incompatible meanings for one field, and nothing in the NDC directory
 * distinguishes them. The label does, and it is a document this app already
 * fetches: `server/catalog/enrich-packages.ts` pulls whole prescribing-information
 * documents from openFDA to settle multi-dose. Mining reconstitution out of the same response
 * costs no additional call.
 *
 * The arithmetic that closes it:
 *
 * ```text
 *   finalVolume = contentMass / statedConcentration
 * ```
 *
 * — 40 500 mg ÷ 225 mg/mL = 180 mL, 13 500 mg ÷ 225 mg/mL = 60 mL. Never
 * diluent + something: powder displaces diluent, so 152 mL of diluent yields
 * 180 mL, not 152. The stated concentration is the only honest route, which is
 * why a row with no concentration resolves nothing here rather than guessing.
 *
 * Everything in this module is pure. Fetching is the caller's job.
 *
 * @module
 */

import {
    administrationRoutesIn,
    diluentList,
    diluentsIn,
    type ReconstitutionRoute,
    routeList,
    routesIn
} from './reconstitution-terms.js';
import {mgPer} from '../medication/units.js';

/** What a labeled volume on a dry-fill package turns out to denote. */
export type VolumeMeaning =
	/** The volume the reconstituted vial yields — a real, comparable size. */
	| 'final'
	/** Diluent to be added. Smaller than the yield; not a container size. */
	| 'diluent'
	/** Neither: the container's capacity, or a number the label never uses. */
	| 'capacity'
	/** No label evidence reached this package. */
	| 'unknown';

/** One ingredient's stated post-reconstitution concentration. */
export interface StatedConcentration {
	/** Ingredient as the sentence names it, uppercased; null when unattributed. */
	name: string | null;
	mgPerMl: number;
}

/** A reconstitution instruction recovered from label prose. */
export interface ProseReconstitution {
	/** Vial content the sentence names ("of 13.5 grams/vial"), when it does. */
	vialMassMg: number | null;
	/** Diluent to add, in mL. */
	diluentMl: number;
	/** Concentrations the sentence says result. Empty when it states none. */
	concentrations: StatedConcentration[];
	/** Volume the label states the vial yields ("Withdrawal Volume"), when it does. */
	finalVolumeMl?: number | null;
	/** `finalVolumeMl` is the volume to withdraw for the vial's content (reconstitution.ts). */
	withdrawn?: true;
	/**
	 * Routes this instruction is for, when the label says. Absent means
	 * unstated, not "any": a label with one instruction often never names it.
	 */
	routes?: ReconstitutionRoute[];
	/** Diluents the label allows for this instruction (`reconstitution-terms.ts` codes). */
	diluents?: string[];
	/**
	 * An oral-constitution bottle row: `finalVolumeMl` is the bottle, and its
	 * concentration is the product's strength rather than a vial's yield. Only
	 * `resolveBottleVolume` reads these; a vial resolver dividing a per-5 mL
	 * strength by them would invent a volume.
	 */
	bottle?: true;
	/**
	 * Stable handle for this row within its package, derived from its content
	 * (`reconstitutionRowId`). Assigned per package, so bare parser output has none.
	 */
	id?: string;
}

/**
 * Sentence boundaries, minus the one that matters here: a period between two
 * digits is a decimal point. "Reconstitute the pharmacy bulk vial of 13.5
 * grams/vial with exactly 152 mL" is one sentence, and a naive split turns the
 * vial mass into a fragment and the diluent volume into a sentence with no
 * reconstitution verb in it — losing both halves of the pair.
 */
const SENTENCE = /[.;](?=\s|$)|\n+/;

/** Split label prose into sentences without severing decimal numbers. */
export const sentences = (text: string): string[] =>
	text
		.split(SENTENCE)
		.map((sentence) => sentence.replace(/\s+/g, ' ').trim())
		.filter(Boolean);

/**
 * Diluent volume from "with exactly 152 mL", "with 10 mL of Sterile Water".
 *
 * `and`/`or` continue a `with` clause rather than opening one — "with exactly
 * 51mL (for 13.5 g bottle) and 152 mL (for 40.5 bottle)" states two
 * instructions under one verb. They are safe to admit only because the verb
 * governing the *first* volume is checked separately (see `head` below); on
 * their own they would swallow the stability paragraph's bag sizes.
 */
const DILUENT =
	/\b(?:with|and|or|by\s+(?:\w+ly\s+)?(?:adding|injecting)|add|inject|introduce|transfer)\s+(?:either\s+)?(?:room\s+temperature\s*\([^)]{0,30}\)\s*)?(?:exactly\s+|approximately\s+|about\s+)?([\d.]+)\s*mL\b/gi;

/**
 * A bare "add N mL" (or "inject"/"transfer N mL ... into the vial") names its own action, so it governs itself — bivalirudin's
 * "To each 250 mg vial, add 5 mL of Sterile Water for Injection" has no
 * reconstitute verb at all. It is reconstitution only when a vial or bottle is
 * the destination and nothing says the liquid is already a solution or bound
 * for a bag: "Add 5 mL of the reconstituted solution to a 250 mL infusion bag"
 * is dilution.
 */
const ADD_TO_VIAL = (sentence: string, head: string): boolean =>
	/\b(?:vials?|bottles?|pharmacy bulk package)\b/i.test(sentence) &&
	!/\b(?:bags?|infusion container|reconstituted|contents|solution of|dilut\w*|further)\b/i.test(
		sentence
	) &&
	![...head.matchAll(GOVERNING_VERB)].some((verb) => !/^reconstitut/i.test(verb[1]));

/**
 * Vial content the sentence states before a diluent clause — "the pharmacy
 * bulk vial of 13.5 grams/vial with exactly 152 mL", and the `and 40.5 grams`
 * that continues the same sentence for the other bottle. The negative lookahead
 * keeps "to a concentration of 200 mg per mL" from reading as a vial mass.
 */
const VIAL_MASS =
	/(?:\bof|\band)\s+([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)\b(?!\s*(?:\/|\s+per\s+)\s*mL)/gi;

/**
 * The vial a volume is for, stated after it instead of before — "with exactly
 * 51mL (for 13.5 g bottle) and 152 mL (for 40.5 bottle)". The unit is optional
 * because labelers drop it on the second one, having written it on the first.
 */
const TRAILING_VIAL_MASS = /^\s*\(\s*(?:for\s+)?(?:the\s+)?([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)?\b/i;

/**
 * The vial named as the *destination* of the diluent — "by adding 47 mL of
 * Sterile Water for Injection to the 5 g vial of dry, sterile vancomycin
 * powder". Bounded to a few words between the mass and the container noun so
 * it cannot reach into a later clause.
 */
const DESTINATION_VIAL_MASS =
	/^[^,;]*?\b(?:to|into|for)\s+(?:the|each|a)\s+(?:[\w-]+\s+){0,4}?([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)\s+(?:[\w-]+\s+){0,3}?(?:vial|bottle|package)\b/i;

/**
 * Several destination vials sharing one volume — "Add 5 mL Sterile Water for
 * Injection ... to the 125 mg, 250 mg, and 500 mg vials" is one instruction
 * per vial. The list is captured whole and split by `LISTED_MASS`.
 */
const DESTINATION_VIAL_LIST =
	/\b(?:to|into)\s+(?:the|each|a)\s+((?:[\d.]+\s*(?:mcg|ug|mg|gm|grams?|g)?\s*,?\s*(?:and|or)?\s*){2,})\s*(?:[\w-]+\s+){0,3}?(?:vials|bottles)\b/i;
const LISTED_MASS = /([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)?/gi;

/**
 * Verbs that can govern a diluent volume. The last one before the first
 * volume decides whether the sentence is reconstitution; "the reconstituted
 * solution" is a noun phrase and never governs.
 */
const GOVERNING_VERB =
	/\b(?<!(?:the|this|of|with)\s)(reconstitut\w*|dilut\w*|mix\w*|combin\w*|sweeten\w*|blend\w*)/gi;

/** Where the resulting concentration is announced. */
const YIELD = /\b(?:to|yield(?:s|ing)?|result(?:s|ing)? in|providing|giving)\b[^]*$/i;

/**
 * "200 mg/mL of piperacillin", "25 mg per mL of tazobactam", "100 mg/mL".
 * The ingredient tail is optional: a single-ingredient label states the
 * concentration bare, and attributing it to nothing is the honest reading.
 * A trailing `with` starts a property of that solution, not more of its name:
 * Trodelvy's "a concentration of 10 mg/mL with a pH of 6.5".
 */
const CONCENTRATION =
	/([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)\s*(?:\/|\s+per\s+)\s*mL\b(?:\s+of\s+([A-Za-z][A-Za-z' -]*?))?(?=\s*(?:and\b|with\b|[,.;:(]|$))/gi;

/**
 * Where a diluent clause ends and the sentence moves on — to the yield ("to
 * yield 2 mL", "to a concentration of") or to a next step ("then further
 * dilute in 100 mL of 0.9% Sodium Chloride").
 */
const DILUENT_CLAUSE_END =
	/\b(?:then|further|yield\w*|resulting|giving|providing|to\s+(?:a|an|yield|make|give|provide|obtain|prepare)\b)/i;

const HEADING_SMALL_WORD = /^(?:and|or|of|for|the|to|in|by|with|a|an|use)$/;

/**
 * A heading line — "Intramuscular Injection", "For Intravenous Use",
 * "Storage" — rather than a sentence: a few capitalized words and no volume.
 * Headings set the route context for what follows; one naming no route clears it.
 */
const isHeading = (sentence: string): boolean => {
	const words = sentence.replace(/[:.]$/, '').split(' ');
	return (
		words.length <= 6 &&
		!/\d/.test(sentence) &&
		words.every((word) => /^[A-Z(]/.test(word) || HEADING_SMALL_WORD.test(word))
	);
};

const finite = (value: number): number | null =>
	Number.isFinite(value) && value > 0 ? value : null;

const toMg = (value: string, unit: string): number | null => {
	const scale = mgPer(unit);
	return scale === null ? null : finite(Number(value) * scale);
};

const normalizeName = (name: string): string => name.trim().toUpperCase().replace(/\s+/g, ' ');

/**
 * Reconstitution instructions stated in prose.
 *
 * Complements `parseReconstitutionTable` in reconstitution.ts, which reads the
 * matrix tables that carry the same facts for products like ceftriaxone. Some
 * labels tabulate and some write a sentence; piperacillin/tazobactam does both,
 * and the prose is the half that names the diluent volume for the bulk bottle.
 *
 * A sentence yields a row only when it pairs the reconstitution verb with a
 * diluent volume, which is what keeps the dilution, stability and Y-site
 * compatibility paragraphs — same document, plenty of volumes — out of the
 * result.
 */
/** "7.4 or 14.8 mL", "2, 3.5 and 6.8 mL", "3.5 mL or 6.8 mL". */
const VOLUME_LIST =
	/((?:[\d.]+\s*(?:mL)?\s*,\s*)*[\d.]+\s*(?:mL)?\s*,?\s*(?:or|and)\s*[\d.]+)\s*mL\b/i;
/** "1 g or 2 g", "500 mg, 1 g and 2 g", "1 or 2 grams" — not "125 or 250 mg/mL". */
const MASS_LIST =
	/((?:\d+(?:\.\d+)?\s*(?:mcg|mg|gm|grams?|g)?\s*,\s*)*\d+(?:\.\d+)?\s*(?:mcg|mg|gm|grams?|g)?\s*,?\s*(?:or|and)\s*\d+(?:\.\d+)?)\s*(mcg|mg|gm|grams?|g)\b(?!\s*(?:\/|\s+per\s+)\s*mL)/gi;
const LIST_ITEM = /([\d.]+)\s*(mcg|mg|gm|grams?|g)?/gi;
const ROUTE_WORD = /\b(intravenous\w*|IV|intramuscular\w*|IM|subcutaneous\w*|SC|SQ)\b/gi;

/**
 * Paired lists resolved "respectively" become one instruction per vial.
 * Ampicillin: "Ampicillin for Injection, USP, 1 g or 2 g may also be given by
 * direct intravenous administration. Dissolve in 7.4 or 14.8 mL Sterile Water
 * for Injection, USP, …, respectively" is two steps, 1 g with 7.4 mL and 2 g
 * with 14.8 mL. The vials may be listed in the same sentence or the one before;
 * the route is the last one named ahead of the volumes. Lists of unequal
 * length are left alone.
 */
export function expandRespectively(list: string[]): string[] {
	const out: string[] = [];
	for (const [index, sentence] of list.entries()) {
		const volumes = /\brespectively\b/i.test(sentence) ? VOLUME_LIST.exec(sentence) : null;
		if (!volumes) {
			out.push(sentence);
			continue;
		}
		const volumeMl = [...volumes[1].matchAll(/[\d.]+/g)].map((m) => m[0]);
		const head = sentence.slice(0, volumes.index);
		const findMasses = (context: string) =>
			[...context.matchAll(MASS_LIST)]
				// "when the 250 mg or 500 mg vials are unavailable" is a condition,
				// not the vials the volumes are for.
				.filter(
					(found) =>
						!/^\s*(?:vials?|bottles?)?\s*(?:are|is)\s+(?:un|not\s+)available/i.test(
							context.slice(found.index + found[0].length)
						)
				)
				.map((found) => {
					const items = [...found[1].matchAll(LIST_ITEM)];
					return items.map((item) => [item[1], item[2] ?? found[2]] as const);
				})
				.findLast((items) => items.length === volumeMl.length) ?? null;
		const previous = index > 0 ? list[index - 1] : '';
		const masses = findMasses(head) ?? findMasses(previous);
		if (!masses) {
			out.push(sentence);
			continue;
		}
		const context = findMasses(head) ? head : `${previous} ${head}`;
		const route = [...context.matchAll(ROUTE_WORD)].pop()?.[1];
		const routeName = !route
			? null
			: /^(?:intravenous|IV)/i.test(route)
				? 'intravenous'
				: /^(?:intramuscular|IM)/i.test(route)
					? 'intramuscular'
					: 'subcutaneous';
		const rest = sentence
			.slice(volumes.index + volumes[0].length)
			.replace(/,?\s*\brespectively\b,?/i, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		for (const [i, [value, unit]] of masses.entries())
			out.push(
				`${routeName ? `For ${routeName} use, reconstitute` : 'Reconstitute'} the ${value} ${unit} vial with ${volumeMl[i]} mL ${rest}`
			);
	}
	return out;
}

/**
 * A sentence that only reports what the step before it makes: ampicillin's
 * "dissolve in 3.5 or 6.8 mL …, respectively. The resulting solution will
 * provide a concentration of 250 mg per mL." It names no volume to add, so it
 * is never an instruction itself; it completes the one just read.
 */
const RESULT_SENTENCE =
	/^(?:the|this|each|such)\s+(?:resulting|resultant|reconstituted|final)?\s*solutions?\b.*\b(?:provides?|yields?|gives?|contains?|has|results?\s+in|will\s+(?:provide|yield|give|contain|have|be))\b.*\d\s*(?:mcg|ug|mg|gm|grams?|g)\s*(?:\/|\s+per\s+)\s*mL\b/i;
/** "All reconstituted vials have a concentration of 250 mg per mL" (nafcillin). */
const ALL_VIALS_RESULT =
	/^all\s+(?:reconstituted\s+)?(?:vials?|solutions?)\b.*\b(?:have|contain|provide|yield)\b.*\d\s*(?:mcg|ug|mg|gm|grams?|g)\s*(?:\/|\s+per\s+)\s*mL\b/i;
/** A pair's own resulting volume: "for 8 mL resulting solution", "to make 4 mL". */
const OWN_FINAL_VOLUME =
	/\b(?:(?:for|to\s+(?:make|give|yield|obtain))\s+(?:approximately\s+)?([\d.]+)\s*mL\s+(?:of\s+)?(?:resulting|reconstituted|final|total)?\s*(?:solution|volume)\b|(?:to\s+provide|that\s+delivers|delivers|providing)\s+(?:approximately\s+)?([\d.]+)\s*mL\b)/i;
const DILUENT_ANYWHERE =
	/\b(?:with|add|dissolve\w*|reconstitut\w*)\b[^.]*?\b[\d.]+\s*mL\b(?!\s*(?:\/|of\s+solution))/i;

/**
 * Concentrations worded around the drug's name: "4 mg amphotericin B/mL",
 * "100 milligrams ampicillin activity per mL", "1 mg of glucagon per mL",
 * "each mL contains 10 mg of micafungin", "each 1 mL of solution contains
 * approximately 100 mg". Only after `CONCENTRATION` finds nothing.
 */
const NAMED_PER_ML =
	/(\d[\d,]*(?:\.\d+)?)\s*(mcg|ug|mg|gm|milligrams?|micrograms?|grams?|g)\s+(?:of\s+)?(?:[A-Za-z-]+\s*){1,3}?(?:\/|\bper\s+)\s*mL\b/gi;
const EACH_ML_CONTAINS =
	/\beach\s+(?:1\s*)?mL\b[^.;]{0,40}?\bcontains?\s+(?:approximately\s+|about\s+)?([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)\b/gi;
const unitOf = (unit: string) =>
	unit.replace(/^milligrams?$/i, 'mg').replace(/^micrograms?$/i, 'mcg');

// "50 mg/10 mL (5 mg/ mL)" states one value twice.
const statedIn = (sentence: string): StatedConcentration[] =>
	statedInRaw(sentence).filter(
		(c, i, all) => all.findIndex((o) => o.name === c.name && o.mgPerMl === c.mgPerMl) === i
	);
const statedInRaw = (sentence: string): StatedConcentration[] => {
	const plain = [...sentence.matchAll(CONCENTRATION)].flatMap((match) => {
		const mgPerMl = toMg(match[1], match[2]);
		return mgPerMl === null ? [] : [{ name: match[3] ? normalizeName(match[3]) : null, mgPerMl }];
	});
	if (plain.length) return plain;
	const named = [
		...sentence.matchAll(NAMED_PER_ML),
		...sentence.matchAll(EACH_ML_CONTAINS)
	].flatMap((match) => {
		const mgPerMl = toMg(match[1].replace(/,/g, ''), unitOf(match[2]));
		return mgPerMl === null ? [] : [{ name: null, mgPerMl }];
	});
	if (named.length) return named;
	// Bare "25 mg/mL as follows": what CONCENTRATION's lookahead turns away.
	return [...sentence.matchAll(STATED_CONCENTRATION)].flatMap((match) => {
		const mgPerMl = toMg(match[1].replace(/,/g, ''), match[2]);
		// "0.85 mg/5 mL" is per 5 mL.
		const perMl = match[3] ? Number(match[3]) : 1;
		return mgPerMl === null || !(perMl > 0)
			? []
			: [{ name: null, mgPerMl: Math.round((mgPerMl / perMl) * 1e6) / 1e6 }];
	});
};

/**
 * A sentence that reports what reconstitution made without naming a volume:
 * "Upon reconstitution, the final concentration … is 5 mg per mL", "Shake
 * well to yield a … solution with a … concentration of 5 mg/mL", "50 mg
 * vial: after reconstitution each mL contains 10 mg". Never a dilution.
 */
const LOOSE_RESULT =
	/\b(?:resulting|reconstituted|after reconstitution|upon reconstitution|to yield|yields?|will contain)\b/i;
/** "The volume of the resulting reconstituted solution is approximately 10.6 mL", "has a total volume of 10.5 mL", "(total volume of approximately 50.0 mL)". */
const RESULT_VOLUME =
	/\b(?:(?:reconstituted|resulting)\b[^.;]*?\bvolume|volume\s+of\s+the\s+(?:resulting\s+)?(?:reconstituted\s+)?solution|total\s+volume)\b[^.;]*?\b(?:is|of)\s+(?:approximately\s+|about\s+)?([\d.]+)\s*mL\b/i;
const VIAL_NAMED = /([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)\s+(?:single[- ]dose\s+)?vial\b/i;

export function parseReconstitutionProse(text: string): ProseReconstitution[] {
	const rows: ProseReconstitution[] = [];
	const seen = new Set<string>();
	// Route named by the nearest heading above ("Intramuscular Injection"),
	// until the next heading replaces or clears it.
	let headingRoutes: ReconstitutionRoute[] = [];
	// Rows from the instruction sentences just read, which a following
	// "The resulting solution will provide a concentration of 250 mg per mL"
	// completes. Any other sentence in between ends the run.
	let previous: ProseReconstitution[] = [];

	const rewritten = sentences(text.replace(/\s*•\s*/g, '\n')).map((sentence) =>
		sentence
			// Aztreonam: "The vial contents should be constituted with 6 mL to
			// 10 mL", "each gram of aztreonam should be initially constituted
			// with at least 3 mL", "with at least 3 mL of an appropriate diluent
			// per gram aztreonam". Constituting a dry fill is reconstituting it;
			// a minimum volume is the volume to add; a range gives one row per end;
			// "per gram" names a 1 g amount; "For Infusion:" is intravenous.
			.replace(/\b(?<!re)constitut(?=(?:e[ds]?|ing|ion)\b)/gi, 'reconstitut')
			.replace(/^For\s+Infusion\b/i, 'For intravenous infusion')
			.replace(/\bat\s+least\s+([\d.]+\s*mL)\b/gi, '$1')
			.replace(/\b([\d.]+)\s*mL\s+to\s+([\d.]+)\s*mL\b/gi, '$1 mL or $2 mL')
			.replace(
				/^(.*?)\beach\s+gram\s+of\s+[A-Za-z-]+\s+should\s+be\s+(?:initially\s+)?(reconstituted\s+with\s+[\d.]+\s*mL\b.*)$/i,
				'$1the 1 g vial should be $2'
			)
			.replace(
				/^(.*?)\bthe\s+vial\s+contents\s+should\s+be\s+(reconstituted\s+with\s+[\d.]+\s*mL\b[^.;]*?)\s+per\s+gram(?:\s+(?:of\s+)?[A-Za-z-]+)?\b(.*)$/i,
				'$1the 1 g vial should be $2$3'
			)
			.replace(
				/\bwithdraw\s+([\d.]+)\s*mL\s+of\s+([^.;]*?)\s+and\s+inject\s+(?:it\s+)?into\s+the\s+(vial\b[^.;]*)/i,
				'add $1 mL of $2 to the $3'
			)
			// Doxorubicin's bullets name the volume first: "5 mL 0.9% Sodium
			// Chloride Injection, USP to reconstitute 10 mg doxorubicin … vial".
			.replace(
				/^([\d.]+)\s*mL\s+(?:of\s+)?(.+?)\s+to\s+reconstitute\s+(?:the\s+|each\s+|a\s+)?([\d.]+\s*(?:mcg|mg|g))\b.*?\bvial\b(.*)$/i,
				'Reconstitute the $3 vial with $1 mL of $2$4'
			)
			// Melphalan: "Use 0.9% Sodium Chloride … (8.6 mL as directed) to
			// reconstitute Evomela and make a … (5 mg/mL) concentration".
			.replace(
				/\buse\s+([^()]+?)\s*\(\s*([\d.]+)\s*mL\b[^)]*\)\s+to\s+reconstitute\s+(.+?)(?:\s+and\s+(make|give|obtain)\b|$)/i,
				(_, diluent, ml, what, verb) =>
					`Reconstitute ${what} with ${ml} mL of ${diluent}${verb ? ` to ${verb}` : ''}`
			)
	);
	let prior = '';
	let pending: StatedConcentration[] = [];
	for (const sentence of expandRespectively(rewritten)) {
		const lastSentence = prior;
		prior = sentence;
		if (isHeading(sentence)) {
			headingRoutes = routesIn(sentence);
			previous = [];
			continue;
		}
		// Only what a sentence says before it turns to diluting counts as the
		// vial's: ceftobiprole's "The reconstituted solution contains 66.7 mg/mL
		// … and must be further diluted" states the vial, "dilute to a final
		// concentration of 1 mg/mL" states the bag.
		const undiluted = sentence.split(/\b(?:dilute[ds]?|diluting)\b/i)[0];
		// A lead-in that states the result for the list below it: doxorubicin's
		// "Reconstitute … to obtain a final concentration of 2 mg per mL as follows:".
		if (
			/\breconstitut/i.test(undiluted) &&
			/\bas follows:?$/i.test(sentence) &&
			![...sentence.matchAll(DILUENT)].length
		) {
			const stated = statedIn(undiluted);
			pending = stated.length === 1 ? stated : [];
			previous = [];
			continue;
		}
		const resultVolume = RESULT_VOLUME.exec(undiluted);
		if (
			resultVolume &&
			previous.length > 0 &&
			![...sentence.matchAll(DILUENT)].length &&
			!/\b(?:bags?|infusion|transfer\w*|syringe)\b/i.test(undiluted)
		) {
			const finalVolumeMl = finite(Number(resultVolume[1]));
			for (const row of previous) row.finalVolumeMl ??= finalVolumeMl;
			if (!statedIn(undiluted).length) continue;
		}
		const followOn =
			(RESULT_SENTENCE.test(sentence) ||
				ALL_VIALS_RESULT.test(sentence) ||
				(LOOSE_RESULT.test(undiluted) &&
					// Moving the solution on: what it makes there is the bag's.
					!/\b(?:bags?|infusion|transfer\w*|withdraw\w*|syringe)\b/i.test(undiluted) &&
					statedIn(undiluted).length > 0)) &&
			!DILUENT_ANYWHERE.test(sentence);
		if (followOn && !previous.length) {
			// Stated ahead of its steps: belimumab's "The reconstituted solution
			// will contain a concentration of 80 mg/mL" then "• Reconstitute the
			// 120-mg vial with 1.5 mL …". Held for the steps that follow at once.
			const stated = statedIn(undiluted);
			// One value, about reconstitution: bendamustine's "the solution is
			// 90 mg/mL and the reconstituted … powder is 5 mg/mL" compares products.
			pending = stated.length === 1 && /reconstitut/i.test(undiluted) ? stated : [];
			continue;
		}
		if (followOn) {
			const stated = statedIn(undiluted);
			// "Micafungin 50 mg vial: after reconstitution each mL contains 10 mg"
			// gives the vial-less step its vial; a second such sentence copies it.
			const vial = VIAL_NAMED.exec(sentence);
			const vialMg = vial ? toMg(vial[1], vial[2]) : null;
			if (vialMg !== null && previous.length === 1 && previous[0].concentrations.length === 0) {
				previous[0].vialMassMg = vialMg;
				previous[0].concentrations.push(...stated);
				continue; // a sibling vial may follow
			}
			if (
				vialMg !== null &&
				previous.length === 1 &&
				previous[0].vialMassMg !== null &&
				previous[0].vialMassMg !== vialMg
			) {
				const copy = { ...previous[0], vialMassMg: vialMg, concentrations: stated };
				rows.push(copy);
				continue;
			}
			for (const row of previous)
				if (!row.concentrations.length) row.concentrations.push(...stated);
			previous = [];
			continue;
		}
		// Shaking, inspecting or a note between the step and its result doesn't
		// end the run; another volume step, a dilution or a bag does.
		if (
			previous.length &&
			(!/\d\s*(?:mL|mg|mcg|g|grams?)\b/i.test(sentence) ||
				(![...sentence.matchAll(DILUENT)].length &&
					!/\b(?:dilut\w*|bags?|infusion)\b/i.test(sentence)))
		)
			continue;
		const before = rows.length;
		const carried = previous;
		previous = [];
		// One sentence can carry several instructions. Sandoz's bulk label
		// writes "the pharmacy bulk bottle of 13.5 grams with exactly 51 mL and
		// 40.5 grams with exactly 152 mL of a compatible reconstitution
		// diluent" — a single sentence covering both bottles, and stopping at
		// the first pair answers the 13.5 g vial while leaving the 40.5 g one,
		// which is the package actually being asked about, unresolved.
		const diluents = [...sentence.matchAll(DILUENT)];
		if (!diluents.length) continue;

		// The clause introducing the first "with N mL" is what says whether the
		// sentence is a reconstitution instruction at all. Testing the whole
		// sentence is too loose: "Dilute the reconstituted solution with 50 mL
		// of 0.9% sodium chloride" names reconstitution and a volume, and is an
		// instruction about the bag, not the vial. The verb governing the
		// volume is the one that matters, and it sits before it.
		//
		// Only the *nearest* such verb counts. A section heading can open the
		// sentence — "Reconstitution and Dilution 5 g Pharmacy Bulk Package Vial
		// ... reconstitute by adding 47 mL" — so a `dilut` anywhere in the head
		// is no veto; one after the last `reconstitut` is. Compounding verbs
		// count too: the oral-use recipe "Mix sucrose and sterile water ... (e.g.,
		// 10 g sucrose and 20 mL sterile water)" sits right after "the
		// reconstituted Vancomycin hydrochloride solution", and "the
		// reconstituted" is an adjective naming what gets mixed, not an
		// instruction to reconstitute.
		const head = sentence.slice(0, diluents[0].index);
		const verbs = [...head.matchAll(GOVERNING_VERB)];
		const governing = verbs[verbs.length - 1];
		// An action verb on the volume itself is judged only by where it sends
		// the liquid: "Following reconstitution, transfer 5 mL of the
		// reconstituted solution into transfusion bags" has a reconstitute verb
		// ahead of it and is still a bag step.
		if (/^(?:add|inject|introduce|transfer)\b/i.test(diluents[0][0])) {
			// Pharmacy bulk inserts write "This … bottle contains 10 grams" and
			// then a bare "Add 93 mL Sterile Water for Injection".
			const bareAdd =
				/^(?:[a-z]\)\s*)?add\s+[\d.]+\s*mL\b/i.test(sentence) &&
				/\b(?:pharmacy bulk|bulk package|vial|bottle|pharmacy)\b/i.test(lastSentence) &&
				// "Add 50 mL of solution, shake" is one aliquot of a split step.
				!/\b(?:bags?|infusion container|reconstituted|dilut\w*|further|additional|of solution)\b/i.test(
					sentence
				);
			if (!bareAdd && !ADD_TO_VIAL(sentence, head)) continue;
		} else if (!governing || !/^reconstitut/i.test(governing[1])) continue;

		// The shared tail: "to a concentration of 200 mg/mL of piperacillin and
		// 25 mg/mL of tazobactam" is stated once and governs every pair, since
		// the whole point of the sentence is that both bottles reconstitute to
		// the same concentration.
		const last = diluents[diluents.length - 1];
		const tail = YIELD.exec(sentence.slice(last.index + last[0].length))?.[0] ?? '';
		const concentrations: StatedConcentration[] = statedIn(tail);
		const ahead =
			/\breconstitut\w*\b[^]*?\bto\s+(?:achieve|obtain|make|give|get)\s+a\s+(?:final\s+)?concentration\s+of\s+[^]*$/i.exec(
				head
			);
		if (!concentrations.length && ahead && !/\bdilut/i.test(ahead[0]))
			concentrations.push(...statedIn(ahead[0]));

		// Collected before they are converted, because a trailing parenthetical
		// may omit its unit and borrow the one a sibling in the same sentence
		// wrote: "(for 13.5 g bottle) and 152 mL (for 40.5 bottle)".
		const pairs: {
			diluentMl: number;
			mass: [string, string | undefined] | null;
			routes: ReconstitutionRoute[];
			diluents: string[];
			finalVolumeMl?: number | null;
		}[] = [];
		let from = 0;
		for (const [index, match] of diluents.entries()) {
			const diluentMl = finite(Number(match[1]));
			const before = sentence.slice(from, match.index);
			const after = sentence.slice(match.index + match[0].length);
			from = match.index + match[0].length;
			if (diluentMl === null) continue;

			// This pair's own stretch runs to the next volume. The diluent is named
			// in it ("with 10 mL of Sterile Water for Injection or 0.9% Sodium
			// Chloride"), but only up to where the sentence moves on to what the
			// solution becomes or where it goes next: "then further dilute in
			// 100 mL of 0.9% Sodium Chloride" names the bag's diluent, not the vial's.
			const next = diluents[index + 1];
			const own = next ? sentence.slice(from, next.index) : after;
			const diluentClause = own.split(DILUENT_CLAUSE_END)[0];

			// A route stated before this volume and after the previous one is this
			// pair's; failing that, the last pair of a sentence may state it after
			// ("with 10 mL ... for intravenous use"). Anything still unset inherits
			// from its sibling or the heading, below.
			// The nearest administration phrase wins over routes named earlier:
			// a carton's "FOR IV OR IM USE" is the product's, and the "For IM
			// administration:" just before the volume is the instruction's.
			const routes = administrationRoutesIn(before) ?? routesIn(before);
			if (!routes.length && !next) routes.push(...routesIn(own));

			// The mass belonging to this pair is the last one stated before its
			// "with" clause and after the previous pair's — anchored on `of` or
			// `and` so "to a concentration of 200 mg" downstream can never be
			// read as one — or, failing that, the parenthetical right after it.
			let mass: [string, string | undefined] | null = null;
			// A vial named as this volume's destination is its own, even when an
			// earlier pair's destination sits in `before`: nafcillin's "add 3.4 mL
			// to the 1 g vial … and 6.6 mL to the 2 g vial" pairs 6.6 mL with 2 g.
			const ownDestination = DESTINATION_VIAL_MASS.exec(own);
			if (ownDestination) mass = [ownDestination[1], ownDestination[2]];
			// A parenthetical right after the previous volume is that volume's
			// vial, not this one's: in "51mL (for 13.5 g bottle) and 152 mL (for
			// 40.5 bottle)" the 13.5 g sits in the 152 mL pair's `before`.
			const ownBefore =
				index > 0 && TRAILING_VIAL_MASS.test(before) ? before.replace(/^\s*\([^)]*\)/, '') : before;
			if (!mass) for (const found of ownBefore.matchAll(VIAL_MASS)) mass = [found[1], found[2]];
			if (!mass) {
				// The last one before the volume: a carton panel states its own
				// vial ("equivalent to 2 grams per vial … Add 14.8 mL"), and a
				// shared label runs several panels together.
				const leading = [
					...ownBefore.matchAll(
						/([\d.]+)\s*-?\s*(mcg|ug|mg|gm|grams?|g)\s*(?:single[- ]dose\s+|per\s+)?(?:vial|bottle)/gi
					)
				].pop();
				if (leading) mass = [leading[1], leading[2]];
			}
			if (!mass) {
				const destination = DESTINATION_VIAL_MASS.exec(after);
				if (destination) mass = [destination[1], destination[2]];
			}
			if (!mass) {
				const trailing = TRAILING_VIAL_MASS.exec(after);
				if (trailing) mass = [trailing[1], trailing[2]];
			}
			const listed = DESTINATION_VIAL_LIST.exec(after);
			if (listed && !next) {
				const masses = [...listed[1].matchAll(LISTED_MASS)];
				const unit = masses.findLast((found) => found[2])?.[2];
				for (const found of masses)
					pairs.push({
						diluentMl,
						mass: [found[1], found[2] ?? unit],
						routes,
						diluents: diluentsIn(diluentClause)
					});
				continue;
			}
			// "6.6 mL to the 2 g vial for 8 mL resulting solution": this pair's own yield.
			const ownYield = OWN_FINAL_VOLUME.exec(own);
			pairs.push({
				diluentMl,
				mass,
				routes,
				diluents: diluentsIn(diluentClause),
				...(ownYield ? { finalVolumeMl: finite(Number(ownYield[1] ?? ownYield[2])) } : {})
			});
		}

		const statedUnit = pairs.find((pair) => pair.mass?.[1])?.mass?.[1];
		// Like the concentration tail, a diluent named once after the last volume
		// serves every pair: "the 500 mg vial with 2 mL and the 1 g vial with
		// 4 mL of Sterile Water for Injection".
		const sharedDiluents = pairs[pairs.length - 1]?.diluents ?? [];
		let inheritedRoutes = headingRoutes;
		for (const { diluentMl, mass, finalVolumeMl: ownFinal, ...pair } of pairs) {
			const unit = mass?.[1] ?? statedUnit;
			const vialMassMg = mass && unit ? toMg(mass[0], unit) : null;
			if (pair.routes.length) inheritedRoutes = pair.routes;
			const routes = routeList(inheritedRoutes);
			const diluents = diluentList(pair.diluents.length ? pair.diluents : sharedDiluents);

			const key = `${vialMassMg}|${diluentMl}|${concentrations.map((c) => `${c.name}:${c.mgPerMl}`).join('+')}|${routes}|${diluents}`;
			if (seen.has(key)) continue;
			seen.add(key);
			const finalVolume =
				pairs.length === 1
					? /(?:final|total|resulting|available) volume (?:of )?([\d.]+)\s*mL\b|yield(?:s|ing)?\s+(?:approximately\s+)?([\d.]+)\s*mL\b/i.exec(
							tail
						)
					: null;
			rows.push({
				vialMassMg,
				diluentMl,
				concentrations,
				...(finalVolume
					? { finalVolumeMl: finite(Number(finalVolume[1] ?? finalVolume[2])) }
					: ownFinal
						? { finalVolumeMl: ownFinal }
						: {}),
				...(routes ? { routes } : {}),
				...(diluents ? { diluents } : {})
			});
		}
		if (rows.length > before) {
			if (pending.length)
				for (const row of rows.slice(before))
					if (!row.concentrations.length) row.concentrations = [...pending];
			previous = [...carried, ...rows.slice(before)];
		} else {
			// A restatement of a step already read ("must be reconstituted with
			// 10 mL of 5% dextrose") keeps the run going.
			pending = [];
			previous = carried;
		}
	}

	return dedupeProseReconstitutions(rows);
}

// ── Concentrations the label states apart from its instructions ─────────────
// Vancomycin writes the instruction and its result in different sections:
// "Reconstitute the 500 mg vial with 10 mL" under Dosage and Administration,
// "When reconstituted with Sterile Water for Injection to a concentration of
// 50 mg/mL, the pH of the solution is between 2.5 and 4.5" under Description.
// Neither sentence resolves the vial alone; together they are exact.

/** A reconstituted concentration stated anywhere in a label. */
export interface LabelConcentration {
	mgPerMl: number;
	/** The vial it is stated for ("100 mg/mL for the 10 g bottle"), when it names one. */
	vialMassMg: number | null;
}

/**
 * "50 mg/mL", "50 mg per mL", "500 mg/10 mL", "50 mg of vancomycin/mL". Mass
 * units only: epoprostenol's "3,000 ng/mL" is an infusion, and units/mL is
 * not a mass.
 */
const STATED_CONCENTRATION =
	/(\d[\d,]*(?:\.\d+)?)\s*(mcg|ug|mg|gm|grams?|g)\s*(?:of\s+[A-Za-z-]+\s*)?(?:\/|\s+per\s+)\s*(?:([\d.]+)\s*)?mL\b/gi;

/** "Each 5 mL of reconstituted solution contains ... 250 mg". */
const EACH_CONTAINS =
	/\beach\s+([\d.]+)\s*mL\b[^;]{0,80}?\bcontains?\b[^;]{0,80}?\b([\d.]+)\s*(mcg|mg|gm|grams?|g)\b/gi;

/** A limit, not a result: "to no more than 5 mg/mL", "not to exceed 10 mg/mL". */
const LIMIT_BEFORE =
	/(?:no more than|not (?:to )?exceed|up to|less than|maximum(?: of)?|at least|final concentrations? of)\s*$/i;

const VIAL_AFTER = /^\s*(?:for|in)\s+(?:the|each|a)\s+([\d.]+)\s*(mcg|ug|mg|gm|grams?|g)\b/i;

/**
 * Reconstituted concentrations a label states, wherever it states them.
 *
 * A concentration counts only when reconstitution is what produced it: the
 * nearest governing verb before it is `reconstitut…`, never `dilut…` — the
 * same label goes on to "further dilute to a final concentration of no more
 * than 5 mg/mL", which is the bag. Limits are dropped for the same reason.
 */
export function statedReconstitutedConcentrations(text: string): LabelConcentration[] {
	const found: LabelConcentration[] = [];
	for (const sentence of sentences(text)) {
		if (!/reconstitut/i.test(sentence)) continue;
		for (const match of sentence.matchAll(STATED_CONCENTRATION)) {
			const before = sentence.slice(0, match.index);
			const verbs = [...before.matchAll(/\b(reconstitut\w*|dilut\w*|mix\w*|combin\w*)/gi)];
			if (!verbs.length || !/^reconstitut/i.test(verbs[verbs.length - 1][1])) continue;
			if (LIMIT_BEFORE.test(before)) continue;
			const mass = toMg(match[1].replace(/,/g, ''), match[2]);
			const per = match[3] ? finite(Number(match[3])) : 1;
			if (mass === null || per === null) continue;
			const vial = VIAL_AFTER.exec(sentence.slice(match.index + match[0].length));
			found.push({ mgPerMl: mass / per, vialMassMg: vial ? toMg(vial[1], vial[2]) : null });
		}
		if (/dilut/i.test(sentence)) continue;
		for (const match of sentence.matchAll(EACH_CONTAINS)) {
			const mass = toMg(match[2], match[3]);
			const per = finite(Number(match[1]));
			if (mass !== null && per !== null) found.push({ mgPerMl: mass / per, vialMassMg: null });
		}
	}
	const unique = new Map(found.map((c) => [`${c.mgPerMl}|${c.vialMassMg}`, c]));
	return [...unique.values()];
}

/**
 * Most diluent a gram of powder displaces. Labels run from almost none
 * (vancomycin: 10 mL onto 500 mg yields 10 mL) to cefepime's 1.2 mL/g with its
 * arginine; 1.5 leaves room for that and nothing like a wrong concentration.
 */
const MAX_DISPLACEMENT_ML_PER_G = 1.5;

/**
 * Give rows that state no result the one label concentration that fits them.
 *
 * A concentration fits a row when the volume it implies for the vial is what
 * adding that row's diluent could produce: at least the diluent, and no more
 * than the powder can displace on top of it. Pharmacy bulk labels state two
 * ("50 mg/mL for the 5 g bottle and 100 mg/mL for the 10 g bottle"); the vial
 * each names, or failing that the physics, picks one. A row that more than one
 * fits, or none, keeps no concentration — it stays unresolved rather than guessed.
 */
export function withLabelConcentrations(
	rows: readonly ProseReconstitution[],
	stated: readonly LabelConcentration[],
	vialMg: number | null
): ProseReconstitution[] {
	if (!stated.length) return [...rows];
	return rows.map((row) => {
		if (row.concentrations.length || row.finalVolumeMl != null) return row;
		const mass = row.vialMassMg ?? vialMg;
		if (!(mass && mass > 0)) return row;
		const fitting = new Set(
			stated
				.filter(
					(c) =>
						c.vialMassMg === null ||
						near(c.vialMassMg, mass) ||
						Math.abs(c.vialMassMg - mass) <= SALT_TOLERANCE * Math.max(c.vialMassMg, mass)
				)
				.filter((c) => {
					const yieldMl = mass / c.mgPerMl;
					return (
						yieldMl >= row.diluentMl * (1 - TOLERANCE) &&
						yieldMl - row.diluentMl <=
							(mass / 1000) * MAX_DISPLACEMENT_ML_PER_G + TOLERANCE * yieldMl
					);
				})
				.map((c) => c.mgPerMl)
		);
		if (fitting.size !== 1) return row;
		return { ...row, concentrations: [{ name: null, mgPerMl: [...fitting][0] }] };
	});
}

/**
 * Whether two rows could be the same instruction as far as route goes. A row
 * that names no route is compatible with any — the table and the prose often
 * state one instruction, and only one of them says what it is for — but IM
 * and IV rows with the same volume are two instructions, never one.
 */
const sameRoutes = (
	a: Pick<ProseReconstitution, 'routes'>,
	b: Pick<ProseReconstitution, 'routes'>
) => !a.routes?.length || !b.routes?.length || `${a.routes}` === `${b.routes}`;

const optionFields = (
	routes: ReconstitutionRoute[] | undefined,
	diluents: string[] | undefined
) => ({
	...(routes?.length ? { routes } : {}),
	...(diluents?.length ? { diluents } : {})
});

/** Collapse exact instructions and keep the version with the most evidence. */
export function dedupeProseReconstitutions(
	rows: readonly ProseReconstitution[]
): ProseReconstitution[] {
	const byInstruction = new Map<string, ProseReconstitution>();
	for (const row of rows) {
		const concentrations = [...row.concentrations].sort((a, b) =>
			`${a.name ?? ''}:${a.mgPerMl}`.localeCompare(`${b.name ?? ''}:${b.mgPerMl}`)
		);
		const baseKey = `${row.vialMassMg}|${row.diluentMl}`;
		const compatible = (previous: ProseReconstitution) =>
			(previous.finalVolumeMl == null ||
				row.finalVolumeMl == null ||
				previous.finalVolumeMl === row.finalVolumeMl) &&
			sameRoutes(previous, row) &&
			!previous.concentrations.some((a) =>
				concentrations.some((b) => a.name === b.name && a.mgPerMl !== b.mgPerMl)
			);
		const key =
			[...byInstruction.keys()].find(
				(key) => key.startsWith(`${baseKey}|`) && compatible(byInstruction.get(key)!)
			) ?? `${baseKey}|${byInstruction.size}`;
		const previous = byInstruction.get(key);
		if (!previous) {
			byInstruction.set(key, { ...row, concentrations });
			continue;
		}
		const merged = new Map<string, StatedConcentration>();
		for (const concentration of [...previous.concentrations, ...concentrations]) {
			merged.set(`${concentration.name ?? ''}:${concentration.mgPerMl}`, concentration);
		}
		byInstruction.set(key, {
			...(previous.bottle || row.bottle ? { bottle: true as const } : {}),
			vialMassMg: row.vialMassMg ?? previous.vialMassMg,
			diluentMl: row.diluentMl,
			concentrations: [...merged.values()],
			finalVolumeMl: previous.finalVolumeMl ?? row.finalVolumeMl,
			...((previous.finalVolumeMl != null ? previous.withdrawn : row.withdrawn)
				? { withdrawn: true as const }
				: {}),
			...optionFields(
				previous.routes ?? row.routes,
				diluentList([...(previous.diluents ?? []), ...(row.diluents ?? [])])
			)
		});
	}
	const deduped = [...byInstruction.values()];
	return deduped.filter((row) => {
		if (row.vialMassMg !== null) return true;
		return !deduped.some(
			(specific) =>
				specific !== row &&
				specific.vialMassMg !== null &&
				specific.diluentMl === row.diluentMl &&
				sameRoutes(specific, row) &&
				(row.concentrations.length === 0 ||
					specific.concentrations.some((candidate) =>
						row.concentrations.some(
							(existing) =>
								existing.name === candidate.name && existing.mgPerMl === candidate.mgPerMl
						)
					))
		);
	});
}

/**
 * Reconstitution rows from an SPL table, in the shape this module resolves.
 *
 * `reconstitutionFromLabel` (reconstitution.ts) mines the matrix tables, which
 * is where ceftriaxone and the rest of the tabulating labels keep the same
 * facts the piperacillin label writes as a sentence. A table row always names
 * its vial size, so it filters by mass exactly as a prose row does.
 */
export const fromReconstitutionRows = (
	rows: readonly {
		vialMassMg: number;
		diluentMl: number;
		concentrationMgPerMl: number | null;
		finalVolumeMl: number | null;
		withdrawn?: true;
		routes?: ReconstitutionRoute[];
		diluents?: string[];
	}[]
): ProseReconstitution[] =>
	rows.map((row) => ({
		vialMassMg: row.vialMassMg,
		diluentMl: row.diluentMl,
		concentrations:
			row.concentrationMgPerMl === null ? [] : [{ name: null, mgPerMl: row.concentrationMgPerMl }],
		finalVolumeMl: row.finalVolumeMl,
		...(row.withdrawn ? { withdrawn: true as const } : {}),
		...optionFields(row.routes, row.diluents)
	}));

/**
 * Bottle instructions stated in prose: vancomycin oral's "80 mL – Slowly add
 * 80 mL water and shake vigorously", or "For the 100 mL bottle, add 69 mL of
 * water". The water clause is required, which keeps "dilute in 1 oz of water"
 * and the dosing paragraphs out.
 */
const BOTTLE_PROSE =
	/\b([\d.]+)\s*mL(?:\s+bottle)?\s*(?:[–—:,-]|\s)\s*(?:slowly\s+)?add\s+([\d.]+)\s*mL\s+(?:of\s+)?(?:(?:purified|distilled|tap)\s+)?water\b/gi;

export function parseBottleProse(
	text: string
): { bottleMl: number; waterMl: number; concentrationMgPerMl: null; diluents: string[] }[] {
	const rows = new Map<
		string,
		{ bottleMl: number; waterMl: number; concentrationMgPerMl: null; diluents: string[] }
	>();
	for (const match of text.matchAll(BOTTLE_PROSE)) {
		const bottleMl = finite(Number(match[1]));
		const waterMl = finite(Number(match[2]));
		if (bottleMl === null || waterMl === null || waterMl > bottleMl * (1 + TOLERANCE)) continue;
		// The pattern requires water; distilled, purified or plain is one code.
		const diluents = diluentsIn(match[0]);
		rows.set(`${bottleMl}|${waterMl}`, {
			bottleMl,
			waterMl,
			concentrationMgPerMl: null,
			diluents: diluents.length ? diluents : ['distilled water']
		});
	}
	return [...rows.values()];
}

/**
 * Bottle rows in the shape this module resolves. A bottle names no mass — its
 * content is whatever its strength times its volume comes to — so the row is
 * about any bottle of that finished volume, which is what `finalVolumeMl` says.
 * A bottle is constituted to be swallowed: its route is oral.
 */
export const fromBottleRows = (
	rows: readonly {
		bottleMl: number;
		waterMl: number;
		concentrationMgPerMl: number | null;
		diluents?: string[];
	}[]
): ProseReconstitution[] =>
	rows.map((row) => ({
		vialMassMg: null,
		diluentMl: row.waterMl,
		concentrations:
			row.concentrationMgPerMl === null ? [] : [{ name: null, mgPerMl: row.concentrationMgPerMl }],
		finalVolumeMl: row.bottleMl,
		bottle: true,
		...optionFields(['PO'], row.diluents)
	}));

/**
 * Resolve a bottle whose strength is per volume ("400 mg/5mL") and whose
 * carton states a volume, from the label's bottle rows.
 *
 * `resolveDryFillVolume` needs a content mass to divide, and an oral powder
 * declares none: its strength is what the constituted suspension will be. The
 * evidence here is different and just as direct — the label lists this bottle
 * size and the water that makes it — so a row whose finished volume is the
 * labeled one, at this package's strength when the row states one, settles
 * the number as `final`. Rows that match but disagree on water resolve nothing.
 */
export function resolveBottleVolume(
	labeledMl: number | null,
	packageMgPerMl: number | null,
	rows: readonly ProseReconstitution[]
): ResolvedDryFillVolume {
	const unresolved: ResolvedDryFillVolume = {
		meaning: 'unknown',
		finalVolumeMl: null,
		diluentMl: null,
		concentrationMgPerMl: null
	};
	if (labeledMl === null) return unresolved;
	const matching = rows.filter(
		(row) =>
			row.bottle &&
			row.finalVolumeMl != null &&
			near(row.finalVolumeMl, labeledMl) &&
			(!row.concentrations.length ||
				(packageMgPerMl !== null &&
					row.concentrations.some((c) => near(c.mgPerMl, packageMgPerMl))))
	);
	if (!matching.length || new Set(matching.map((row) => row.diluentMl)).size !== 1)
		return unresolved;
	const row = matching[0];
	return {
		meaning: 'final',
		finalVolumeMl: labeledMl,
		diluentMl: row.diluentMl,
		concentrationMgPerMl: packageMgPerMl,
		...(row.id ? { rowId: row.id } : {})
	};
}

/**
 * A row's id: a hash of what it instructs, so it survives the reparse that
 * reorders rows (a positional key would then point an override at the wrong
 * instruction) and changes only when the instruction itself does — at which
 * point an override written against the old one should stop applying.
 */
export function reconstitutionRowId(row: ProseReconstitution): string {
	const content = [
		row.vialMassMg,
		row.diluentMl,
		row.finalVolumeMl ?? null,
		row.concentrations
			.map((c) => `${c.name ?? ''}:${c.mgPerMl}`)
			.sort()
			.join('+'),
		[...(row.routes ?? [])].sort().join('+'),
		[...(row.diluents ?? [])].sort().join('+')
	].join('|');
	// FNV-1a, 32-bit: short, dependency-free, and plenty for a dozen rows.
	let hash = 0x811c9dc5;
	for (let i = 0; i < content.length; i++) {
		hash ^= content.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return `r${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** The rows with ids assigned, suffixed on the off chance two rows hash alike. */
export function withRowIds(rows: readonly ProseReconstitution[]): ProseReconstitution[] {
	const used = new Map<string, number>();
	return rows.map((row) => {
		const base = reconstitutionRowId(row);
		const count = (used.get(base) ?? 0) + 1;
		used.set(base, count);
		return { ...row, id: count === 1 ? base : `${base}-${count}` };
	});
}

/**
 * The rows that apply to a vial of `totalMg`: those naming that mass, and
 * those naming none (which are about whatever vial the label was fetched for).
 * A shared label lists its sibling vial sizes too, and their volumes are wrong
 * for this one.
 */
export const rowsForVial = <T extends { vialMassMg: number | null }>(
	rows: readonly T[],
	totalMg: number
): T[] => {
	const labeled = rows.flatMap((row) => (row.vialMassMg === null ? [] : [row.vialMassMg]));
	// The package may state its salt while the label names the vial by its base:
	// Hikma's vancomycin bulk vial is "5.13 g" of the hydrochloride and "the 5
	// g vial" in the instructions. When no size matches outright, the closest
	// one within salt-conversion distance is this vial — never a sibling that
	// is merely nearer than the rest.
	const target = labeled.some((mg) => near(mg, totalMg))
		? totalMg
		: labeled
				.filter((mg) => Math.abs(mg - totalMg) <= SALT_TOLERANCE * Math.max(mg, totalMg))
				.sort((a, b) => Math.abs(a - totalMg) - Math.abs(b - totalMg))[0];
	return rows.filter(
		(row) => row.vialMassMg === null || (target !== undefined && near(row.vialMassMg, target))
	);
};

/** Widest salt-to-base mass ratio treated as the same vial (e.g. HCl salts). */
const SALT_TOLERANCE = 0.1;

// ── Resolving a package's labeled volume ────────────────────────────────────

/** What the label settled about one dry-fill package. */
export interface ResolvedDryFillVolume {
	/** Difference between resulting volume and added diluent, when both are known. */
	powderDisplacementMl?: number | null;
	/** What the packaging description's volume turned out to denote. */
	meaning: VolumeMeaning;
	/** Volume the reconstituted vial yields, in mL; null when unresolved. */
	finalVolumeMl: number | null;
	/** Diluent the label says to add, in mL; null when it never said. */
	diluentMl: number | null;
	/** Concentration used to derive `finalVolumeMl`, in mg/mL. */
	concentrationMgPerMl: number | null;
	/**
	 * The label's stated concentration and its withdrawal volume disagree
	 * about the vial's content, and the volume was taken (`resolveDryFillVolume`).
	 * Cefepime 1 g: "approximately 100 mg/mL", withdraw 10.5 mL — 1,050 mg.
	 * The row still shows the label's 100; this records why the resolved
	 * concentration is 95.2.
	 */
	concentrationConflict?: { statedMgPerMl: number; withdrawnMl: number };
	/**
	 * Id of the reconstitution row this was resolved from — the package's
	 * default instruction among possibly several (IM, IV, ...). Absent when the
	 * rows carry no ids or nothing resolved.
	 */
	rowId?: string;
}

/**
 * How close two volumes must be to count as the same number.
 *
 * Labels round: 12 g ÷ 200 mg/mL is exactly 60 mL, but a label declaring
 * "approximately 200 mg/mL" for a vial whose true yield is 61 mL is stating
 * the same instruction. 2% keeps that together while still separating Sagent's
 * 152 mL from the 180 mL it yields (an 18% gap) and Sandoz's 250 mL capacity
 * from both.
 */
const TOLERANCE = 0.02;

const near = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE * Math.max(a, b);

/** Ingredient masses sealed in one container, keyed by normalized name. */
export type ContentMasses = ReadonlyMap<string, number>;

/**
 * Total content mass, in mg, summed across ingredients.
 *
 * Summing is right for the *combination* concentration a label states for a
 * co-formulated product ("225 mg/mL" for piperacillin + tazobactam), and is
 * the fallback when a concentration names no ingredient to match against.
 */
export const totalContentMg = (masses: ContentMasses): number =>
	[...masses.values()].reduce((sum, mg) => sum + mg, 0);

/**
 * Volume one reconstitution row yields for a vial of these contents, or null.
 *
 * Matches each stated concentration to the ingredient it names, so
 * "200 mg/mL of piperacillin" divides the piperacillin mass rather than the
 * combined one. An unattributed concentration divides the total, which is what
 * a single-ingredient label means and what a combination label's "225 mg/mL"
 * means. When several concentrations resolve they must agree — a sentence
 * whose ingredient ratios contradict the package's is describing a different
 * product, and the safe answer there is nothing at all.
 *
 * Names match on containment either way round: a label writes "piperacillin"
 * where openFDA writes "PIPERACILLIN SODIUM", and both name the same
 * ingredient whose declared mass is the salt-corrected one.
 */
export function yieldedVolumeMl(
	row: ProseReconstitution,
	masses: ContentMasses
): { volumeMl: number; concentrationMgPerMl: number } | null {
	const total = totalContentMg(masses);
	if (!(total > 0)) return null;

	const volumes: { volumeMl: number; concentrationMgPerMl: number }[] = [];
	for (const { name, mgPerMl } of row.concentrations) {
		if (!(mgPerMl > 0)) continue;
		let mass: number | null = null;
		if (name === null) mass = total;
		else {
			for (const [ingredient, mg] of masses) {
				if (ingredient.includes(name) || name.includes(ingredient)) {
					mass = mg;
					break;
				}
			}
		}
		if (mass === null) continue;
		volumes.push({ volumeMl: mass / mgPerMl, concentrationMgPerMl: mgPerMl });
	}
	if (!volumes.length) return null;
	if (!volumes.every((v) => near(v.volumeMl, volumes[0].volumeMl))) return null;

	// The combined concentration is the one worth reporting back: it is what
	// the resulting solution is, and it divides the whole content.
	return { volumeMl: volumes[0].volumeMl, concentrationMgPerMl: total / volumes[0].volumeMl };
}

/**
 * Decide what a dry-fill package's labeled volume denotes, from the label's
 * own reconstitution instructions.
 *
 * `rows` may come from prose (`parseReconstitutionProse`) or from the SPL
 * tables (`reconstitutionFromLabel` in reconstitution.ts) — a table row carries
 * a vial mass and a diluent volume and belongs here too, converted by the
 * caller. Rows for other vial sizes on the same label are filtered out by
 * `vialMassMg` when they state one, which is how a shared piperacillin label
 * covering both the 13.5 g and 40.5 g bottle answers each of them correctly.
 *
 * Returns `unknown` — never a guess — when no row resolves a yield. A package
 * whose meaning is unknown must keep displaying the number the labeler wrote;
 * replacing it with a derived one nobody confirmed is the failure this whole
 * module exists to avoid.
 */
export function resolveDryFillVolume(
	labeledMl: number | null,
	masses: ContentMasses,
	rows: readonly ProseReconstitution[]
): ResolvedDryFillVolume {
	const total = totalContentMg(masses);
	const unresolved: ResolvedDryFillVolume = {
		meaning: 'unknown',
		finalVolumeMl: null,
		diluentMl: null,
		concentrationMgPerMl: null
	};
	if (!(total > 0)) return unresolved;

	// A row naming a vial mass is only about that vial. One naming none is
	// about whatever vial the label was fetched for, which is this one.
	const applicable = rowsForVial(
		rows.filter((row) => !row.bottle),
		total
	);
	if (!applicable.length) return unresolved;

	let resolved: ResolvedDryFillVolume | null = null;
	for (const row of applicable) {
		// A stated concentration is the label's own arithmetic; failing that, a
		// stated withdrawal volume is, and dividing by it is exact rather than
		// the diluent-based guess the concentration docs warn against.
		const stated = yieldedVolumeMl(row, masses);
		const byVolume = row.finalVolumeMl
			? { volumeMl: row.finalVolumeMl, concentrationMgPerMl: total / row.finalVolumeMl }
			: null;
		// When the two disagree, a withdrawal volume wins over an "approximate"
		// concentration: concentrations are rounded to round numbers, volumes
		// are given to 0.1 mL, and the rest of the same table reconciles through
		// its volumes (cefepime: 280 × 3.6 and 160 × 12.5 are the vials; 100 ×
		// 10.5 is not). An available volume does not, since it holds overfill.
		const conflict =
			stated && byVolume && row.withdrawn && !near(stated.volumeMl, byVolume.volumeMl);
		const yielded = conflict ? byVolume : (stated ?? byVolume);
		if (!yielded) continue;
		const candidate: ResolvedDryFillVolume = {
			meaning: 'unknown',
			finalVolumeMl: yielded.volumeMl,
			diluentMl: row.diluentMl,
			concentrationMgPerMl: yielded.concentrationMgPerMl,
			...(conflict
				? {
						concentrationConflict: {
							statedMgPerMl: stated.concentrationMgPerMl,
							withdrawnMl: byVolume.volumeMl
						}
					}
				: {}),
			...(row.id ? { rowId: row.id } : {})
		};
		// A row whose diluent or yield matches the labeled number explains that
		// number, and is preferred over one that merely yields a volume — a
		// label listing several dilutions offers several yields, and the one
		// the packaging description echoes is the one it was written from.
		if (
			labeledMl !== null &&
			(near(labeledMl, row.diluentMl) || near(labeledMl, yielded.volumeMl))
		) {
			resolved = candidate;
			break;
		}
		resolved ??= candidate;
	}
	if (!resolved) return unresolved;

	const { finalVolumeMl, diluentMl } = resolved;
	const meaning: VolumeMeaning =
		labeledMl === null
			? 'unknown'
			: near(labeledMl, finalVolumeMl!)
				? 'final'
				: diluentMl !== null && near(labeledMl, diluentMl)
					? 'diluent'
					: 'capacity';

	return { ...resolved, meaning };
}

/**
 * A counted unit that is a parenteral dose form rather than a solid: openFDA's
 * "1 INJECTION, POWDER, FOR SOLUTION in 1 VIAL" counts the powder, not a volume.
 */
export const DOSE_FORM_UNIT = /\b(?:INJECTION|INJECTABLE|POWDER)\b/i;

// ── When is a label fetch worth it? ─────────────────────────────────────────

/**
 * Whether a package's labeled volume is ambiguous enough to spend a label
 * lookup on.
 *
 * `needsLabelLookup` (ndc-packaging.ts) asks the same question for multi-dose
 * and answers *no* for every powder — "multi-dose" is not a meaningful property
 * of a dry-fill vial, so those were deliberately kept out of Pass 2. This is
 * the other reason to fetch the same document, and it applies to exactly the
 * packages that one excludes: a lyophilized vial whose packaging description
 * states a volume that may be diluent, yield or capacity.
 *
 * A dry-fill package with no volume at all ("1 INJECTION, POWDER, FOR SOLUTION
 * in 1 VIAL") is asked too, but for the opposite reason: there is no number to
 * disambiguate, and the content mass alone cannot place it in the presentation
 * tier, which buckets on volume. Left unresolved it lands in a bare "VIAL"
 * bucket beside the sized ones (WG Critical Care's 36 g pharmacy bulk vial,
 * next to the 180 mL vials it is identical to). The label's stated
 * concentration turns its content into the same yield everyone else wrote down.
 */
export const needsVolumeLookup = (
	isDryFill: boolean,
	size: { kind: string; unit: string | null } | null
): boolean =>
	isDryFill &&
	((size?.kind === 'volume' && /^mL$/i.test(size.unit ?? '')) ||
		(size?.kind === 'count' && DOSE_FORM_UNIT.test(size.unit ?? '')));

/**
 * The volume to compare a dry-fill package by: the yield the label states, when
 * it stated one, and otherwise the number the labeler wrote.
 *
 * This is the whole point of the module at the display tier. Piperacillin/
 * tazobactam 225 mg/mL splits into six presentations — 51, 60, 152, 180, 250 mL
 * and a bare VIAL — describing two vials. Substituting the resolved yield sends
 * 51 to 60 and 152 and 250 to 180, leaving the two buckets that exist.
 *
 * Falling back to the labeled volume rather than to nothing is deliberate: an
 * unresolved package keeps showing the number on its carton, which is wrong
 * only in the way it was already wrong, instead of vanishing into UNSPECIFIED.
 */
export const comparableVolumeMl = (
	labeledMl: number | null,
	resolved: ResolvedDryFillVolume | null
): number | null => resolved?.finalVolumeMl ?? labeledMl;

// ── What the prose says about the table it points at ────────────────────────

/** A sentence pointing at a table for its volumes: "… listed in the table below". */
const POINTS_AT_TABLE =
	/\b(?:(?:in|from|per)\s+the\s+(?:table|chart)\s+(?:below|that follows|following)|(?:the\s+)?following\s+table|table\s+below|(?:described|listed|shown)\s+in\s+table\s+\d+)\b/i;
const PREPARES = /\b(?:dissolv\w*|reconstitut\w*|add\w*|prepar\w*|dilut\w*)\b/i;

/** Route and diluents the prose assigns to the reconstitution table it introduces. */
export interface TableContext {
	routes: ReconstitutionRoute[] | null;
	diluents: string[] | null;
	/** The one concentration the prose says the table's steps make, if it says one. */
	concentrationMgPerMl?: number | null;
}

/**
 * openFDA hands tables over without their surroundings, and ampicillin's
 * "For Intramuscular Use – Dissolve contents of a vial with the amount of
 * Sterile Water for Injection, USP, or Bacteriostatic Water for Injection,
 * USP, listed in the table below" is the only place its table's route and
 * diluents are written. Each is taken only when every such sentence agrees:
 * a label introducing an IM table and an IV table leaves both unset.
 */
export function tableContextFromProse(text: string): TableContext {
	const routeSets = new Map<string, ReconstitutionRoute[]>();
	const diluentSets = new Map<string, string[]>();
	const concentrations = new Set<number>();
	for (const sentence of sentences(text)) {
		const pointer = POINTS_AT_TABLE.exec(sentence);
		if (!pointer || !PREPARES.test(sentence)) continue;
		// Only what leads up to "the table below" introduces it. openFDA often
		// inlines the table's text after it, so the same "sentence" runs on into
		// the next paragraph — ampicillin's "… primarily for intravenous use"
		// would otherwise make its IM table IV.
		const intro = sentence.slice(0, pointer.index + pointer[0].length);
		// Every route the introducing sentence names: cefazolin's "For I.M.
		// injection, I.V. direct (bolus) injection or I.V. infusion, reconstitute
		// … according to the following table" is one table for both.
		const routes = routesIn(intro);
		if (routes.length) routeSets.set(`${routes}`, routes);
		const diluents = diluentList(diluentsIn(intro));
		if (diluents) diluentSets.set(`${diluents}`, diluents);
		// "reconstitute … to a concentration of 50 mg of vancomycin/mL (see
		// following table for volume of diluent)": the table's rows' result.
		// The pointer may sit just after the concentration, so read to the
		// parenthetical's end.
		if (/\breconstitut/i.test(intro) && !/\bdilut/i.test(intro)) {
			const around = sentence.slice(0, pointer.index + pointer[0].length + 80);
			for (const { mgPerMl } of statedIn(around)) concentrations.add(mgPerMl);
		}
	}
	return {
		routes: routeSets.size === 1 ? [...routeSets.values()][0] : null,
		diluents: diluentSets.size === 1 ? [...diluentSets.values()][0] : null,
		...(concentrations.size === 1 ? { concentrationMgPerMl: [...concentrations][0] } : {})
	};
}

/** Table rows that leave route or diluent unnamed take what the prose gives the table. */
export const withTableContext = (
	rows: readonly ProseReconstitution[],
	{ routes, diluents, concentrationMgPerMl = null }: TableContext
): ProseReconstitution[] =>
	rows.map((row) =>
		row.bottle
			? row
			: {
					...row,
					...(!row.concentrations.length && concentrationMgPerMl !== null
						? { concentrations: [{ name: null, mgPerMl: concentrationMgPerMl }] }
						: {}),
					...(!row.routes?.length && routes ? { routes: [...routes] } : {}),
					...(!row.diluents?.length && diluents ? { diluents: [...diluents] } : {})
				}
	);

/**
 * openFDA repeats each table's text inline in the section prose, keeping what
 * the `_table` array loses: the heading above it and the sentence after it.
 * Ceftriaxone's IV table is followed by "After reconstitution, each 1 mL of
 * solution contains approximately 100 mg" and sits under "Intravenous
 * Administration". A table row that states neither takes them from where its
 * own "1 g 9.6 mL" appears in the prose. Only text between the row and the
 * next step-like sentence is read for the result.
 */
export function withInlineTableContext(
	rows: readonly ProseReconstitution[],
	text: string
): ProseReconstitution[] {
	const flat = text.replace(/\s+/g, ' ');
	const number = (value: number) => `${value}`.replace('.', '\\.');
	return rows.map((row) => {
		if (row.bottle || row.vialMassMg === null) return row;
		const needsConcentration = !row.concentrations.length;
		const needsRoutes = !row.routes?.length;
		if (!needsConcentration && !needsRoutes) return row;
		const mass =
			row.vialMassMg >= 1000
				? `(?:${number(row.vialMassMg / 1000)}\\s*(?:g|gm|grams?)|${number(row.vialMassMg)}\\s*mg)`
				: `${number(row.vialMassMg)}\\s*mg`;
		const at = new RegExp(
			`(?<![\\d.])${mass}\\b[^.;]{0,40}?(?<![\\d.])${number(row.diluentMl)}(?:\\s*mL)?(?![\\d.])`,
			'i'
		).exec(flat);
		if (!at) return row;
		const out = { ...row };
		if (needsRoutes) {
			const routes = administrationRoutesIn(flat.slice(Math.max(0, at.index - 1500), at.index));
			if (routes) out.routes = [...routes];
		}
		if (needsConcentration) {
			// The rest of the table, then its first sentence.
			const after = flat.slice(at.index + at[0].length, at.index + at[0].length + 400);
			const tableTail = /^(?:\s*[–-]?\s*(?:[\d.]+\s*(?:mL|mg|g|gm|grams?)?\b\s*))*/i.exec(
				after
			)![0];
			const sentence = after.slice(tableTail.length).split(/(?<=[.;])\s/)[0];
			if (LOOSE_RESULT.test(sentence) && !/\bdilut/i.test(sentence)) {
				const stated = statedIn(sentence);
				if (stated.length) out.concentrations = stated;
			}
		}
		return out;
	});
}
