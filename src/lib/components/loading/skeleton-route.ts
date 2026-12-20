/**
 * Which page skeleton stands in for a destination route while its load runs;
 * unlisted routes just dim.
 *
 * @module
 */
import type { SkeletonKind } from './PageSkeleton.svelte';

/** Which skeleton stands in for a destination route while its load runs; unlisted routes just dim. */
const BY_ROUTE: Record<string, SkeletonKind> = {
	'/formulary': 'formulary',
	'/formulary/items': 'items',
	'/formulary/items/[id]': 'item',
	'/formulary/ndc/[ndc]': 'package',
	'/formulary/unii/[unii]': 'usage',
	'/formulary/labeler/[code]': 'usage',
	'/compounds': 'compounds',
	'/compounds/[id]': 'compound',
	'/settings': 'settings',
	'/settings/general': 'settings',
	'/settings/display': 'settings',
	'/settings/views': 'settings',
	'/settings/equivalence': 'settings',
	'/settings/strength': 'settings',
	'/settings/naming': 'settings',
	'/settings/data': 'settings',
	'/formulary/dosables': 'dosables',
	'/formulary/dosables/[id]': 'dosable',
	'/formulary/pharm-classes': 'pharm-classes',
	'/formulary/local-concepts': 'local-concepts',
	'/formulary/quarantine': 'quarantine'
};

export const skeletonFor = (routeId: string | null | undefined): SkeletonKind | null =>
	(routeId && BY_ROUTE[routeId]) || null;
