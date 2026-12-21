/**
 * Previewing and applying a "Reload & reinterpret" of one package.
 *
 * @module
 */
import { randomUUID } from 'node:crypto';
import {
	gsrsMoieties,
	gsrsMoietyFactor,
	gsrsSalt,
	substanceTable
} from '../medication/substance-store';
import * as env from '$app/env/private';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { REVIEW_FIELDS, type ReviewRequest } from '#lib/curation/reinterpret.ts';
import { reviewPackage } from '../../catalog/review-package';
import {
	applyPackageReview,
	packageReviewPatch,
	providerBaseline,
	type PackageOverrides,
	type PackageReview
} from '../../catalog/package-state';
import { mergePackage } from '../../catalog/effective-package';
import { enrichPackages, type SplPreference } from '../catalog/enrich-packages';
import type { ExternalPackage, SourcePayload } from '../../catalog/types';
import {
	assertPackageRevision,
	loadPackageStates,
	stateSnapshot
} from '../catalog/package-state-store';
import { commitPackageChanges } from './package-corrections';
import { refreshPackageEligibility } from '../catalog/entity-store';
import { seal, unseal } from './preview-seal';

const PREVIEW_TTL_MS = 30 * 60 * 1000;

/** What the browser holds (sealed) between preview and apply. */
type SealedPreview = {
	ndc: string;
	sourceRevision: number;
	baseline: ExternalPackage;
	overrides: PackageOverrides;
	review: PackageReview;
	evidence: SourcePayload[];
};

export async function previewReinterpret(
	ndc: string,
	request: ReviewRequest,
	expectedRevision: number
) {
	const state = (await loadPackageStates(prisma, [ndc])).get(ndc);
	if (!state) throw new Error('No provider baseline is stored for this NDC.');
	assertPackageRevision(state, expectedRevision);
	const current = stateSnapshot(state).item;
	const splDoubted = ['splSource', 'splDetail', 'label'].some(
		(key) => request.marks[key] === 'incorrect'
	);
	const preference: SplPreference = {
		prefer: request.preferredSetId.trim() || null,
		avoid: splDoubted && current.splSetId ? [current.splSetId] : []
	};
	const [fresh] = await enrichPackages([ndc], env.OPENFDA_API_KEY, new Map([[ndc, preference]]), {
		moietiesOf: gsrsMoieties(substanceTable()),
		moietyFactorOf: gsrsMoietyFactor(substanceTable()),
		saltOf: gsrsSalt(substanceTable())
	});
	if (!fresh) throw new Error('The sources returned nothing for this NDC.');
	const { item: merged, rows } = reviewPackage(current, fresh, request);
	const baseline = providerBaseline(mergePackage(state.baseline, providerBaseline(fresh)));
	// Compute the review overlay without baking retained field overrides into it.
	const rawReview = reviewPackage(
		applyPackageReview(state.baseline, state.review),
		fresh,
		request
	).item;
	const review = packageReviewPatch(baseline, rawReview);
	const evidence: SourcePayload[] = [
		...fresh.evidence,
		{
			source: 'user-review',
			nativeId: `${ndc}:${randomUUID()}`,
			url: `urn:rxdb:review:ndc:${ndc}`,
			payload: {
				...request,
				unlocked: REVIEW_FIELDS.filter(
					(field) => (request.marks[field.key] ?? 'locked') !== 'locked'
				).map((field) => field.key)
			}
		}
	];
	const token = seal(
		{
			ndc,
			sourceRevision: state.revision,
			baseline,
			overrides: merged.propertyOverrides ?? {},
			review,
			evidence
		} satisfies SealedPreview,
		PREVIEW_TTL_MS
	);
	return {
		token,
		rows,
		splSetId: { before: current.splSetId, after: merged.splSetId },
		providerErrors: fresh.providerErrors ?? []
	};
}

/**
 * Commits a preview the browser held. The sealed token proves the server made it
 * and that it has not expired; the revision check makes it single-use, since
 * committing it bumps the package revision.
 */
export async function applyReinterpret(ndc: string, token: string) {
	const preview = unseal<SealedPreview>(token);
	if (!preview || preview.ndc !== ndc) return false;
	const changed = await commitPackageChanges(prisma, [
		{
			ndc,
			expectedRevision: preview.sourceRevision,
			baseline: preview.baseline,
			overrides: preview.overrides,
			review: preview.review,
			evidence: preview.evidence
		}
	]);
	await refreshPackageEligibility(prisma, changed);
	return true;
}
