/** Which outline the container diagram draws for a package. */
export type ContainerKind = 'vial' | 'bottle' | 'bag' | 'syringe';

/**
 * The container to draw, from the innermost package noun openFDA gives
 * ("SYRINGE", "BAG", "VIAL") and, when that says nothing, the dose form:
 * injectables in a vial, everything else in a bottle.
 */
export function containerKind(
	container: string | null | undefined,
	doseForm: string | null | undefined
): ContainerKind {
	const noun = container ?? '';
	if (/SYRINGE|CARTRIDGE|AUTO-?INJECTOR|\bPEN\b/i.test(noun)) return 'syringe';
	if (/\bBAG\b|\bBAGS\b|FLEXIBLE CONTAINER/i.test(noun)) return 'bag';
	if (/VIAL|AMPU?LE?|AMPOULE/i.test(noun)) return 'vial';
	if (/BOTTLE/i.test(noun)) return /INJECT|INFUS/i.test(doseForm ?? '') ? 'vial' : 'bottle';
	return /INJECT|INFUS/i.test(doseForm ?? '') ? 'vial' : 'bottle';
}
