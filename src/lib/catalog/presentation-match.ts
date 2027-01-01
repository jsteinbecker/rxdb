/**
 * Matching packages to a formulary item's presentation qualifier: an item keyed
 * `1659149:presentation:vial` refreshes from RxCUI 1659149 but links only its vials.
 */

type PresentationPackage = {
	ndc?: string;
	description: string | null;
	doseForm: string | null;
	size: { container?: string | null } | null;
};

/** The presentation suffix of a qualified RxCUI (`1659149:presentation:bag-50` → `bag-50`), or null. */
export const presentationSuffix = (rxcui: string) =>
	rxcui.match(/:presentation:([^:]+)$/)?.[1] ?? null;

/** The innermost container word of a package ("VIAL, SINGLE-USE" → "VIAL"). */
function containerKind(pkg: PresentationPackage): string | null {
	const container = pkg.size?.container ?? null;
	if (container) return container.split(',')[0].trim().toUpperCase();
	// Fall back to the last "in 1 X" of the packaging description.
	const inner = [...(pkg.description ?? '').matchAll(/in 1 ([A-Z][A-Z -]*?)(?:,|\s*\(|\s*$|\s*\/)/g)];
	return inner.length ? inner[inner.length - 1][1].trim().toUpperCase() : null;
}

/** mL filled in the innermost bag or container ("50 mL in 1 BAG" → 50). */
function bagFillMl(description: string | null): number | null {
	const fills = [...(description ?? '').matchAll(/([\d.]+)\s*mL in 1 (?:BAG|CONTAINER)\b/gi)];
	return fills.length ? Number(fills[fills.length - 1][1]) : null;
}

const isPowder = (pkg: PresentationPackage) =>
	/POWDER/i.test(pkg.doseForm ?? '') || /POWDER/i.test(pkg.description ?? '');

/**
 * A predicate for packages that fit `suffix`, or null when no filter applies:
 * no suffix, or a suffix this does not know. `unspecified` is the catch-all: it keeps only
 * the NDCs the item already holds (`held`), and applies no filter when those are not given.
 */
export function presentationMatcher(
	suffix: string | null,
	held?: ReadonlySet<string>
): ((pkg: PresentationPackage) => boolean) | null {
	if (!suffix) return null;
	if (suffix === 'unspecified') return held ? (pkg) => !!pkg.ndc && held.has(pkg.ndc) : null;
	const simple: Record<string, string> = { vial: 'VIAL', ampule: 'AMPULE', bottle: 'BOTTLE' };
	if (simple[suffix]) return (pkg) => containerKind(pkg) === simple[suffix];
	if (suffix === 'powderBag') return (pkg) => containerKind(pkg) === 'BAG' && isPowder(pkg);
	const bag = suffix.match(/^bag-(\d+(?:\.\d+)?)$/);
	if (bag) {
		const ml = Number(bag[1]);
		return (pkg) => {
			const kind = containerKind(pkg);
			return (kind === 'BAG' || kind === 'CONTAINER') && bagFillMl(pkg.description) === ml;
		};
	}
	return null;
}
