/**
 * Formulary membership and origins: loading a staged node into the catalog and the
 * formulary, which nodes are loaded, and removing or unlinking them.
 *
 * @module
 */
import { quantifiedScdName } from '#lib/medication/quantified-scd.ts';
import {
	dosableStrengthStyle,
	effectiveStrengthStyle,
	itemName,
	itemStrengthStyle
} from '#lib/formulary/item-name.ts';
import type { ItemStrengthStyle } from '#lib/medication/strength-style.ts';
import { DOSABLE_STRENGTH_STYLES, scopeStrengthStyles } from './strength-styles';
import { releasePeriod } from '#lib/medication/time-release.ts';
import type { PrismaClient } from '../../../generated/client';
import type { LocalConceptView } from '../../curation/local-concept-view';
import type { ExternalPackage, RxConcept } from '../../catalog/types';
import { exclusionReason } from '../../catalog/package-facts';
import {
	type ImportMask,
	maskInputOf,
	maskInputOfRow,
	maskReason,
	masksFor,
	matchingMask
} from '../../formulary/import-masks';
import { formularyRows } from './read';
import { persistCollection } from '../catalog/entity-store';
import { seedBrands } from './brand-tag-store';
import { localConceptsByRxcui } from '../curation/local-concept-view';
import { localConceptsByProduct } from '../curation/local-concept-store';
import { productKeyOf } from '../../catalog/unmapped-products';
import { type LoadTarget, targetValue } from '#lib/catalog/load-target.ts';

export const DEFAULT_FORMULARY = 'Default formulary';
const ORIGIN = 'formulary_origin';

export { targetValue, type LoadTarget };
export type LoadResult = {
	formularyItemId: string;
	displayName: string;
	created: boolean;
	packagesLinked: number;
	packagesSkipped: { ndc: string; reason: string }[];
};

export const originKey = (scopeId: string, target: LoadTarget) =>
	`${scopeId}:${target.kind === 'concept' ? 'rxcui' : target.kind === 'package' ? 'ndc' : 'set'}:${targetValue(target)}`;

/** Any root formulary scope; the default one may have been renamed in Settings. */
/** NDCs currently linked to the item a target's origin names; empty when it has none. */
export async function heldNdcs(db: PrismaClient, scopeId: string, target: LoadTarget) {
	const links = await db.formularyItemPackage.findMany({
		where: {
			validTo: null,
			formularyItem: {
				entity: {
					externalIdentifiers: {
						some: { namespace: ORIGIN, validTo: null, normalizedValue: originKey(scopeId, target) }
					}
				}
			}
		},
		select: {
			package: {
				select: {
					entity: {
						select: {
							externalIdentifiers: {
								where: { namespace: 'ndc11', validTo: null },
								select: { value: true }
							}
						}
					}
				}
			}
		}
	});
	return new Set(
		links.flatMap((link) => link.package.entity.externalIdentifiers.map((id) => id.value))
	);
}

export const findDefaultScope = (db: PrismaClient) =>
	db.scope.findFirst({
		where: { kind: 'formulary', parentId: null },
		orderBy: { id: 'asc' }
	});

export async function defaultScope(db: PrismaClient) {
	const existing =
		(await db.scope.findFirst({
			where: { kind: 'formulary', name: DEFAULT_FORMULARY },
			orderBy: { id: 'asc' }
		})) ?? (await findDefaultScope(db));
	return existing ?? db.scope.create({ data: { kind: 'formulary', name: DEFAULT_FORMULARY } });
}

/** Which staged nodes already have a formulary item in the scope: origin key → item id. */
export async function loadedOrigins(
	db: PrismaClient,
	scopeId: string,
	targets: LoadTarget[]
): Promise<Map<string, string>> {
	if (!targets.length) return new Map();
	const rows = await db.externalIdentifier.findMany({
		where: {
			namespace: ORIGIN,
			normalizedValue: { in: targets.map((target) => originKey(scopeId, target)) },
			validTo: null,
			entity: { retiredAt: null }
		},
		select: { normalizedValue: true, entityId: true }
	});
	return new Map(rows.map((row) => [row.normalizedValue, row.entityId]));
}

/**
 * Promote a staged node into the canonical catalog and the formulary. Only here
 * are clinical-drug, product, package, ingredient and labeler entities written.
 */
export async function loadToFormulary(
	db: PrismaClient,
	scopeId: string,
	target: LoadTarget,
	concept: RxConcept | null,
	packages: ExternalPackage[],
	setName?: string,
	masks: ImportMask[] = []
): Promise<LoadResult> {
	const skipped: { ndc: string; reason: string }[] = [];
	const eligible = packages.filter((item) => {
		const reason = exclusionReason(item);
		if (reason) skipped.push({ ndc: item.ndc, reason });
		return !reason;
	});
	await persistCollection(db, concept ? [concept] : [], eligible);

	const displayName =
		target.kind === 'concept'
			? (concept?.name ?? `RxCUI ${target.rxcui}`)
			: target.kind === 'set'
				? (setName ?? target.key)
				: [
						eligible[0]?.genericName ?? eligible[0]?.brandName ?? packages[0]?.description,
						`NDC ${target.ndc}`
					]
						.filter(Boolean)
						.join(' · ');
	const key = originKey(scopeId, target);

	return db.$transaction(
		async (tx) => {
			await tx.$queryRaw`SELECT pg_advisory_xact_lock(731924, 1)::text`;
			await tx.identifierNamespace.upsert({
				where: { code: ORIGIN },
				create: { code: ORIGIN, appliesTo: ['formulary_item'] },
				update: {}
			});
			const origin = await tx.externalIdentifier.findFirst({
				where: {
					namespace: ORIGIN,
					normalizedValue: key,
					validTo: null,
					entity: { retiredAt: null }
				}
			});
			let formularyItemId = origin?.entityId;
			if (!formularyItemId) {
				const entity = await tx.entity.create({ data: { type: 'formulary_item' } });
				await tx.formularyItem.create({
					data: {
						id: entity.id,
						scopeId,
						kind:
							target.kind === 'concept'
								? 'clinical_drug'
								: target.kind === 'set'
									? 'product_set'
									: 'package',
						displayName
					}
				});
				await tx.externalIdentifier.create({
					data: {
						entityId: entity.id,
						namespace: ORIGIN,
						value: key,
						normalizedValue: key,
						isPrimary: true
					}
				});
				formularyItemId = entity.id;
			}
			// Masks are matched once the item is known, since most name the items they act on.
			const itemMasks = masksFor(masks, formularyItemId);
			const maskedNdcs = new Set<string>();
			for (const item of eligible) {
				const mask = matchingMask(maskInputOf(item), itemMasks);
				if (mask) {
					maskedNdcs.add(item.ndc);
					skipped.push({ ndc: item.ndc, reason: maskReason(mask) });
				}
			}
			const linkable = eligible.filter((item) => !maskedNdcs.has(item.ndc));
			const packageIds = linkable.length
				? await tx.externalIdentifier.findMany({
						where: {
							namespace: 'ndc11',
							normalizedValue: { in: linkable.map((item) => item.ndc) },
							validTo: null
						},
						select: { entityId: true, normalizedValue: true }
					})
				: [];
			// A refresh drops links a mask now matches.
			if (maskedNdcs.size)
				await tx.formularyItemPackage.updateMany({
					where: {
						formularyItemId,
						validTo: null,
						package: {
							entity: {
								externalIdentifiers: {
									some: {
										namespace: 'ndc11',
										normalizedValue: { in: [...maskedNdcs] },
										validTo: null
									}
								}
							}
						}
					},
					data: { validTo: new Date() }
				});
			const linked = await tx.formularyItemPackage.findMany({
				where: { formularyItemId, validTo: null },
				select: { packageId: true, preferenceRank: true }
			});
			const known = new Set(linked.map((row) => row.packageId));
			let rank = Math.max(0, ...linked.map((row) => row.preferenceRank));
			const order = new Map(eligible.map((item, index) => [item.ndc, index]));
			const fresh = packageIds
				.filter((row) => !known.has(row.entityId))
				.sort((a, b) => order.get(a.normalizedValue)! - order.get(b.normalizedValue)!);
			if (fresh.length)
				await tx.formularyItemPackage.createMany({
					data: fresh.map((row) => ({
						formularyItemId: formularyItemId!,
						packageId: row.entityId,
						preferenceRank: ++rank
					}))
				});
			await seedBrands(
				tx,
				formularyItemId,
				target.kind === 'concept'
					? (concept?.details?.brands ?? []).map(({ name, rxcui }) => ({ name, rxcui }))
					: target.kind === 'set'
						? []
						: [eligible[0]?.brandName].flatMap((name) => (name ? [{ name }] : []))
			);
			for (const item of linkable) {
				if (!packageIds.some((row) => row.normalizedValue === item.ndc))
					skipped.push({ ndc: item.ndc, reason: 'no-provider-evidence' });
			}
			return {
				formularyItemId,
				displayName,
				created: !origin,
				packagesLinked: linked.length + fresh.length,
				packagesSkipped: skipped
			};
		},
		{ timeout: 60_000 }
	);
}

export type LoadedItem = {
	formularyItemId: string;
	/** Readable URL key ("rxcui-308182"); link to `/formulary/items/{slug}`. */
	slug: string;
	displayName: string;
	/** Release period of a timed item ("12 HR"), or null. */
	releasePeriod: string | null;
	releaseAbbreviation: string | null;
	/** The name as sourced (RxNorm or the label), before the user's naming. */
	sourceName: string;
	nameOverride: string | null;
	/** The item's own strength style override; null follows its dosable, then the formulary's rules. */
	strengthStyle: ItemStrengthStyle | null;
	/** The style its dosable component sets, used when the item has none of its own. */
	dosableStrengthStyle: ItemStrengthStyle | null;
	/** Ingredient keys a combination's name lists first; empty keeps the sourced order. */
	ingredientOrder: string[];
	target: LoadTarget;
	/** The local concept superseding this concept load's RxCUI in the scope, when one does. */
	localConcept: {
		code: string;
		name: string;
		/** null for a package load whose product RxNorm lacks (matched by evidence NDC). */
		supersedes: { rxcui: string; name: string | null } | null;
	} | null;
	/** RxNorm term type of a concept load (SCD, SBD, GPCK…), when the catalog knows it. */
	tty: string | null;
	/** Packages the formulary shows for the item: the same set its hierarchy and item page list. */
	packages: number;
	/** Packages the load linked that the catalog excludes (veterinary, ineligible), so never shown. */
	excludedPackages: number;
	loadedAt: Date;
};

function parseOrigin(scopeId: string, key: string): LoadTarget | null {
	const match = key.slice(scopeId.length + 1).match(/^(rxcui|ndc|set):(.+)$/);
	if (!key.startsWith(`${scopeId}:`) || !match) return null;
	return match[1] === 'rxcui'
		? { kind: 'concept', rxcui: match[2] }
		: match[1] === 'ndc'
			? { kind: 'package', ndc: match[2] }
			: { kind: 'set', key: match[2] };
}

/** Every live formulary item in the scope, at the level it was loaded. */
export async function loadedItems(db: PrismaClient, scopeId: string): Promise<LoadedItem[]> {
	const origins = await db.externalIdentifier.findMany({
		where: {
			namespace: ORIGIN,
			normalizedValue: { startsWith: `${scopeId}:` },
			validTo: null,
			entity: { retiredAt: null, formularyItem: { scopeId } }
		},
		select: {
			normalizedValue: true,
			entity: {
				select: {
					createdAt: true,
					formularyItem: {
						select: {
							id: true,
							slug: true,
							displayName: true,
							releaseAbbreviation: true,
							nameOverride: true,
							strengthStyle: true,
							ingredientOrder: true,
							dosableComponents: DOSABLE_STRENGTH_STYLES,
							_count: {
								select: {
									formularyItemPackages: {
										where: {
											validTo: null,
											package: { entity: { status: { not: 'catalog-excluded' } } }
										}
									}
								}
							}
						}
					}
				}
			}
		}
	});
	const items = origins.flatMap((row) => {
		const target = parseOrigin(scopeId, row.normalizedValue);
		const item = row.entity.formularyItem;
		return target && item ? [{ target, item, loadedAt: row.entity.createdAt }] : [];
	});
	const rxcuis = items.flatMap(({ target }) => (target.kind === 'concept' ? [target.rxcui] : []));
	const concepts = rxcuis.length
		? await db.externalIdentifier.findMany({
				where: { namespace: 'rxnorm_rxcui', normalizedValue: { in: rxcuis }, validTo: null },
				select: {
					normalizedValue: true,
					entity: { select: { clinicalDrug: { select: { tty: true } } } }
				}
			})
		: [];
	// One lookup for every concept target; a failure leaves RxNorm's names showing.
	const locals = rxcuis.length
		? await localConceptsByRxcui(db, scopeId, rxcuis).catch((cause) => {
				console.error('local concept lookup failed; showing RxNorm names', cause);
				return new Map<string, LocalConceptView>();
			})
		: new Map<string, LocalConceptView>();
	// A package load's own product may have a local concept RxNorm has nothing to map to.
	const productKeys = items.flatMap(({ target }) =>
		target.kind === 'package' ? [productKeyOf(target.ndc)] : []
	);
	const productLocals = productKeys.length
		? await localConceptsByProduct(db, productKeys).catch((cause) => {
				console.error('local concept lookup by product failed', cause);
				return new Map<string, LocalConceptView>();
			})
		: new Map<string, LocalConceptView>();
	const tty = new Map(concepts.map((row) => [row.normalizedValue, row.entity.clinicalDrug?.tty]));
	const excluded = await db.formularyItemPackage.groupBy({
		by: ['formularyItemId'],
		where: {
			validTo: null,
			formularyItem: { scopeId },
			package: { entity: { status: 'catalog-excluded' } }
		},
		_count: true
	});
	const excludedBy = new Map(excluded.map((row) => [row.formularyItemId, row._count]));
	const styles = await scopeStrengthStyles(db, scopeId);
	return items.map(({ target, item, loadedAt }) => {
		const local =
			target.kind === 'concept'
				? locals.get(target.rxcui)
				: target.kind === 'package'
					? productLocals.get(productKeyOf(target.ndc))
					: undefined;
		// The local name replaces RxNorm's; the user's nameOverride still wins (itemName).
		const baseName = local?.name ?? item.displayName;
		return {
			formularyItemId: item.id,
			slug: item.slug,
			displayName: itemName(
				baseName,
				{ ...item, strengthStyle: effectiveStrengthStyle(item) },
				styles
			),
			sourceName: quantifiedScdName(baseName),
			nameOverride: item.nameOverride,
			strengthStyle: itemStrengthStyle(item),
			dosableStrengthStyle: dosableStrengthStyle(item.dosableComponents),
			ingredientOrder: item.ingredientOrder,
			releasePeriod: releasePeriod(baseName),
			releaseAbbreviation: item.releaseAbbreviation,
			target,
			localConcept: local
				? { code: local.code, name: local.name, supersedes: local.supersedes }
				: null,
			tty: target.kind === 'concept' ? (tty.get(target.rxcui) ?? null) : null,
			packages: item._count.formularyItemPackages,
			excludedPackages: excludedBy.get(item.id) ?? 0,
			loadedAt
		};
	});
}

/** formularyItemId -> local concept name (before any nameOverride), for `formularyRows`. */
export function localNamesOf(items: LoadedItem[]): Map<string, string> {
	return new Map(
		items.flatMap((item) =>
			item.localConcept ? [[item.formularyItemId, item.localConcept.name] as const] : []
		)
	);
}

/**
 * Take a formulary item off the formulary at the level it was loaded: the
 * whole concept (every package it pooled) or the single package. History is
 * kept: package links and the origin are end-dated and the item retired, so a
 * later load of the same node starts a fresh item.
 */
export async function removeFromFormulary(
	db: PrismaClient,
	scopeId: string,
	formularyItemId: string
): Promise<{ displayName: string; packagesUnlinked: number }> {
	return db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT pg_advisory_xact_lock(731924, 1)::text`;
		const item = await tx.formularyItem.findFirst({
			where: { id: formularyItemId, scopeId, entity: { retiredAt: null } },
			select: { displayName: true }
		});
		if (!item) throw new Error('That item is not on this formulary.');
		const now = new Date();
		const { count } = await tx.formularyItemPackage.updateMany({
			where: { formularyItemId, validTo: null },
			data: { validTo: now }
		});
		await tx.externalIdentifier.updateMany({
			where: { entityId: formularyItemId, namespace: ORIGIN, validTo: null },
			data: { validTo: now }
		});
		await tx.entity.update({
			where: { id: formularyItemId },
			data: { status: 'retired', retiredAt: now }
		});
		return { displayName: item.displayName, packagesUnlinked: count };
	});
}

/**
 * Unlink an item's current packages that its masks match, as a newly saved mask
 * asks. Returns the NDCs unlinked.
 */
export async function applyItemMasks(
	db: PrismaClient,
	scopeId: string,
	formularyItemId: string,
	masks: ImportMask[],
	localNames: Map<string, string> = new Map()
): Promise<string[]> {
	const itemMasks = masksFor(masks, formularyItemId);
	if (!itemMasks.some((mask) => mask.enabled)) return [];
	const rows = (await formularyRows(db, scopeId, localNames, { forItem: formularyItemId })).filter(
		(row) => row.formularyItemId === formularyItemId
	);
	const masked = rows.filter((row) => matchingMask(maskInputOfRow(row), itemMasks));
	if (!masked.length) return [];
	await db.formularyItemPackage.updateMany({
		where: {
			formularyItemId,
			validTo: null,
			packageId: { in: masked.map((row) => row.packageId) }
		},
		data: { validTo: new Date() }
	});
	return masked.map((row) => row.ndc);
}

/** End-dates every current formulary link of one package, leaving its items in place. */
export async function unlinkPackage(db: PrismaClient, ndc: string): Promise<number> {
	const { count } = await db.formularyItemPackage.updateMany({
		where: {
			validTo: null,
			package: {
				entity: {
					externalIdentifiers: { some: { namespace: 'ndc11', normalizedValue: ndc, validTo: null } }
				}
			}
		},
		data: { validTo: new Date() }
	});
	return count;
}

/**
 * Blank-slate reset: wipes every table (formulary, catalog, history,
 * settings — everything but the migration log). Reference rows and the
 * default scope are recreated on demand by the next load.
 */
export async function clearFormulary(
	db: PrismaClient,
	scopeId: string
): Promise<{ itemsRemoved: number; packagesUnlinked: number }> {
	return db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT pg_advisory_xact_lock(731924, 1)::text`;
		const itemsRemoved = await tx.formularyItem.count({
			where: { scopeId, entity: { retiredAt: null } }
		});
		const packagesUnlinked = await tx.formularyItemPackage.count({
			where: { formularyItem: { scopeId }, validTo: null }
		});
		const tables = await tx.$queryRaw<{ name: string }[]>`
			SELECT quote_ident(tablename) AS name FROM pg_tables
			WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
		if (tables.length)
			await tx.$executeRawUnsafe(
				`TRUNCATE ${tables.map((t) => t.name).join(', ')} RESTART IDENTITY CASCADE`
			);
		return { itemsRemoved, packagesUnlinked };
	});
}
