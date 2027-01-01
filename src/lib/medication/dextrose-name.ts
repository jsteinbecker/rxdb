/**
 * Injectable glucose is shown as Dextrose. RxNorm names the substance "glucose"
 * in every SCD and package name ("glucose 2500 MG/50ML Injection"), while US
 * labels, FDA ingredient names and clinicians say dextrose for the IV forms.
 * Oral glucose (tablets, gels) keeps its name.
 *
 * @module
 */

/** A dose form or route that is given by injection or infusion. */
const INJECTABLE =
	/\binject|\binfus|intravenous|intramuscular|subcutaneous|parenteral|\bIV\b|\bIM\b|\bSC\b/i;

const GLUCOSE = /\bglucose\b/gi;

/** `word` in the casing `source` was written in: all caps, title case or lower. */
const inCasing = (source: string, word: string) =>
	source === source.toUpperCase()
		? word.toUpperCase()
		: /^[A-Z]/.test(source)
			? word[0].toUpperCase() + word.slice(1)
			: word;

/**
 * `name` with "glucose" read as "dextrose" when the name is an injectable form,
 * in the casing it was written in. Any other name comes back unchanged.
 */
export function dextroseName(name: string): string {
	if (!INJECTABLE.test(name) || !/glucose/i.test(name)) return name;
	return name.replace(GLUCOSE, (word) => inCasing(word, 'dextrose'));
}
