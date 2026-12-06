/**
 * Products RxNorm doesn't know: NDC-directory listings that openFDA can't map to
 * an RxCUI, such as compounding kits (FIRST-Lansoprazole), so RxNav discovery
 * never reaches them. Pure: builds the openFDA search and picks the packages
 * worth staging beside RxNav's concepts.
 *
 * @module
 */
import type { ParsedQuery } from './search-relevance.ts';
import { toNdc11 } from './ndc.ts';

/** Enough to show a handful of products, a few packages each, without slowing search. */
export const MAX_UNMAPPED_PACKAGES = 6;
const MAX_TERMS = 4;

/** The openFDA NDC-directory fields this module reads. */
export type UnmappedCandidate = {
	product_ndc?: string;
	brand_name?: string;
	generic_name?: string;
	labeler_name?: string;
	dosage_form?: string;
	finished?: boolean;
	marketing_end_date?: string;
	openfda?: Record<string, unknown>;
	packaging?: { package_ndc?: string; marketing_end_date?: string }[];
};

/** Dose-form and packaging words the query parser keeps as names; openFDA matches them on thousands of listings. */
const FORM_NOISE = new Set(
	'liquid oral solution suspension tablet tablets capsule capsules kit injection injectable cream ointment powder syrup elixir drops spray compounding'.split(
		' '
	)
);

const clean = (word: string) => word.toLocaleLowerCase().replace(/[^a-z0-9-]/g, '');

/**
 * Name words to look for in openFDA: the query's own (≥4 letters, so `first`
 * from `FIRST-Lansoprazole` counts), RxNav's spelling suggestion, and the
 * ingredients of the concepts RxNav matched, which carry the right spelling
 * when the query was misspelled (`lansoprosole` → `lansoprazole`).
 */
export function unmappedSearchTerms(
	parsed: Pick<ParsedQuery, 'words'>,
	suggestion: string | null,
	ingredientNames: string[]
): string[] {
	const words = [
		...ingredientNames.map((name) => name.trim().toLocaleLowerCase()),
		...(suggestion ?? '').split(/\s+/),
		...parsed.words.flatMap((word) => word.split('-'))
	]
		.map(clean)
		.filter((word) => word.length >= 4 && !/^\d/.test(word) && !FORM_NOISE.has(word));
	return [...new Set(words)].slice(0, MAX_TERMS);
}

/** openFDA search for listings named by any term that openFDA could not map to an RxCUI. */
export function unmappedSearch(terms: string[]): string | null {
	if (!terms.length) return null;
	const names = terms.flatMap((term) => [`generic_name:"${term}"`, `brand_name:"${term}"`]);
	return `(${names.join(' OR ')}) AND _missing_:openfda.rxcui`;
}

const ended = (date: string | undefined, today: string) =>
	Boolean(date && /^\d{8}$/.test(date) && date < today);

/**
 * Package NDCs (NDC-11) to stage, best products first. Bulk substances (an
 * unfinished listing that isn't a kit, like a 25 kg drum of API) are left
 * out; a compounding kit is unfinished too, but it is what a pharmacy stocks.
 */
export function pickUnmappedPackages(
	products: UnmappedCandidate[],
	terms: string[],
	queryWords: string[],
	now = new Date(),
	/** When given (RxNav's ingredient names), a product must match one of them. */
	required: string[] = []
): string[] {
	const must = required.map(clean).filter(Boolean);
	const today = now.toISOString().slice(0, 10).replaceAll('-', '');
	const wanted = queryWords
		.flatMap((word) => word.split('-'))
		.map(clean)
		.filter(Boolean);
	const scored = products
		.filter((product) => {
			const rxcuis = product.openfda?.rxcui;
			if (Array.isArray(rxcuis) && rxcuis.length) return false;
			if (ended(product.marketing_end_date, today)) return false;
			return product.finished !== false || product.dosage_form?.toUpperCase() === 'KIT';
		})
		.map((product) => {
			const name =
				`${product.brand_name ?? ''} ${product.generic_name ?? ''} ${product.labeler_name ?? ''}`.toLocaleLowerCase();
			if (must.length && !must.some((term) => name.includes(term))) return { product, score: 0 };
			const termHits = terms.filter((term) => name.includes(term)).length;
			const wordHits = wanted.filter((word) => name.includes(word)).length;
			return { product, score: wordHits * 2 + termHits };
		})
		.filter(({ score }) => score > 0)
		.sort(
			(a, b) =>
				b.score - a.score ||
				(a.product.product_ndc ?? '').localeCompare(b.product.product_ndc ?? '')
		);
	const ndcs: string[] = [];
	for (const { product } of scored) {
		for (const pack of product.packaging ?? []) {
			const ndc = pack.package_ndc ? toNdc11(pack.package_ndc) : null;
			if (!ndc || ended(pack.marketing_end_date, today) || ndcs.includes(ndc)) continue;
			ndcs.push(ndc);
			if (ndcs.length >= MAX_UNMAPPED_PACKAGES) return ndcs;
		}
	}
	return ndcs;
}

/** NDC-11's labeler and product segments: packages of one product share it. */
export const productKeyOf = (ndc11: string) => ndc11.replace(/\D/g, '').slice(0, 9);
