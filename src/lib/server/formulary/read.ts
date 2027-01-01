/**
 * Effective formulary rows: every package linked into a scope, flattened with the
 * facts the hierarchy groups by, and each NDC's on/excluded status.
 *
 * @module
 */
import {effectiveStrengthStyle, itemName} from '#lib/formulary/item-name.ts';
import type {PrismaClient} from '../../../generated/client';
import {type FormularyRow, resolveRacemates} from '../../formulary/hierarchy';
import {loadConceptSnapshots, loadPackageSnapshots} from '../catalog/snapshot-store';
import {packageView} from '../../catalog/package-view';
import {PACKAGE_PSEUDO_SCD} from '../catalog/pseudo-scd-store';
import {fillFromConcept} from '../../medication/concept-fill';
import {DOSABLE_STRENGTH_STYLES, scopeStrengthStyles} from './strength-styles';
import {grossIngredients} from '../../medication/gross-strength';

/**
 * Every package currently linked into a formulary scope, flattened with the
 * facts the hierarchy groups by. Catalog tables supply identity and the linked
 * product; the latest enrichment snapshot supplies routes and label facts the
 * catalog does not model yet.
 */
export async function formularyRows(
	db: PrismaClient,
	scopeId: string,
	/**
	 * formularyItemId -> local concept name; the user's nameOverride still wins.
	 * A promise is awaited only after the rows are read, so callers can load both at once.
	 */
	localNames: Map<string, string> | Promise<Map<string, string>> = new Map(),
	options: {
		/**
		 * Only this item's packages, plus any package of the same product (NDC
		 * labeler + product code), which dose-type resolution may borrow from.
		 * Skips loading snapshots for the rest of the formulary.
		 */
		forItem?: string;
	} = {}
): Promise<FormularyRow[]> {
	const styles = await scopeStrengthStyles(db, scopeId);
	let links = await db.formularyItemPackage.findMany({
		where: {
			validTo: null,
			formularyItem: { scopeId, entity: { retiredAt: null } },
			// Catalog-excluded packages never appear in a hierarchy.
			package: { entity: { status: { not: 'catalog-excluded' } } }
		},
		select: {
			preferenceRank: true,
			formularyItem: {
				select: {
					id: true,
					slug: true,
					displayName: true,
					nameOverride: true,
					strengthStyle: true,
					ingredientOrder: true,
					dosableComponents: DOSABLE_STRENGTH_STYLES
				}
			},
			package: {
				select: {
					id: true,
					description: true,
					entity: {
						select: {
							status: true,
							// A bulk dry fill sits under its content pseudo-SCD, not RxNorm's concentration.
							relationshipsFrom: {
								where: { relationshipType: PACKAGE_PSEUDO_SCD, validTo: null },
								take: 1,
								select: { toEntity: { select: { clinicalDrug: { select: { name: true } } } } }
							},
							externalIdentifiers: {
								where: { namespace: 'ndc11', validTo: null },
								select: { normalizedValue: true },
								take: 1
							}
						}
					},
					containerSpecs: { select: { doseType: true } },
					components: {
						where: { validTo: null, childProductId: { not: null } },
						take: 1,
						select: {
							childProduct: {
								select: {
									proprietaryName: true,
									doseForm: true,
									labeler: { select: { name: true } }
								}
							}
						}
					}
				}
			}
		}
	});
	const ndcOf = (link: (typeof links)[number]) =>
		link.package.entity.externalIdentifiers[0]?.normalizedValue;
	if (options.forItem) {
		const products = new Set(
			links.flatMap((link) =>
				link.formularyItem.id === options.forItem ? (ndcOf(link)?.slice(0, 9) ?? []) : []
			)
		);
		links = links.filter((link) => products.has(ndcOf(link)?.slice(0, 9) ?? ''));
	}
	const ndcs = links.flatMap((link) => ndcOf(link) ?? []);
	const snapshots = await loadPackageSnapshots(db, ndcs, { withoutLabel: true });
	// Prefer the loaded generic concept over a package's branded RxCUI.
	const conceptId = (link: (typeof links)[number]) =>
		link.formularyItem.slug.match(/^rxcui-(\d+)$/)?.[1] ??
		snapshots.get(ndcOf(link) ?? '')?.item.details?.rxnav?.rxcui;
	const ids = [...new Set(links.flatMap((link) => conceptId(link) ?? []))];
	const [directory, concepts] = await Promise.all([
		productDirectory(db, ndcs),
		loadConceptSnapshots(db, ids)
	]);
	const psns = new Map<string, string>();
	for (const [id, concept] of concepts) {
		const details = concept.details;
		// Earlier snapshots kept the PSN only in the raw properties.
		const name =
			details?.prescribableName ??
			details?.properties
				?.find((p) => p.name === 'Prescribable Synonym' || p.name === 'PSN')
				?.value.trim();
		if (name && name !== concept.name) psns.set(id, name);
	}
	const names = await localNames;

	// Packages never enriched are placed by their concept rather than left "Not specified";
	// a racemate beside its own enantiomer then reads as the two enantiomers.
	return fillFromConcept(
		links.flatMap((link) => {
			const ndc = link.package.entity.externalIdentifiers[0]?.normalizedValue;
			if (!ndc) return [];
			const item = snapshots.get(ndc)?.item;
			// A package whose linked product is missing or a placeholder is still named by its
			// product NDC, or at least its labeler code.
			const linked = link.package.components[0]?.childProduct;
			const listed = directory.products.get(ndc.slice(0, 9));
			const doseType = link.package.containerSpecs[0]?.doseType;
			const pseudo = link.package.entity.relationshipsFrom[0]?.toEntity.clinicalDrug;
			const view = packageView(item, {
				description: link.package.description,
				linkedProduct: linked
					? {
							doseForm: linked.doseForm,
							brandName: linked.proprietaryName,
							labelerName: linked.labeler.name
						}
					: null,
				directoryProduct: listed
					? {
							doseForm: listed.doseForm,
							brandName: listed.proprietaryName,
							labelerName: listed.labeler.name
						}
					: null,
				directoryLabeler: directory.labelers.get(ndc.slice(0, 5)),
				doseType
			});
			const { facts } = view;
			return [
				{
					packageId: link.package.id,
					ndc,
					formularyItemId: link.formularyItem.id,
					prescribableName: psns.get(conceptId(link) ?? '') ?? null,
					formularyItem: itemName(
						names.get(link.formularyItem.id) ?? pseudo?.name ?? link.formularyItem.displayName,
						{ ...link.formularyItem, strengthStyle: effectiveStrengthStyle(link.formularyItem) },
						styles
					),
					strengthStyle: effectiveStrengthStyle(link.formularyItem),
					ingredientOrder: link.formularyItem.ingredientOrder,
					description: facts.description,
					displayTitle: view.displayTitle,
					routes: item?.details?.product?.routes ?? [],
					doseForm: facts.doseForm,
					ingredients: view.ingredients,
					brandName: facts.brandName,
					genericName: facts.genericName,
					labeler: facts.labelerName,
					size: facts.size,
					isMultiDose: facts.isMultiDose,
					kit: item?.kit ?? null,
					preferenceRank: link.preferenceRank,
					status: link.package.entity.status,
					enriched: Boolean(item)
				}
			];
		})
	).map((row) => {
		// A package row states what the container holds: a concentration is
		// multiplied out by the package's volume, or flagged when none is known.
		const item = snapshots.get(row.ndc)?.item;
		const ingredients = resolveRacemates(row.ingredients);
		const gross = grossIngredients(ingredients, {
			size: row.size,
			isDryFill: item?.isDryFill,
			resolvedVolume: item?.resolvedVolume,
			itemName: row.formularyItem,
			doseForm: row.doseForm
		});
		// `ingredients` keeps the source concentration for dosing math (compounds).
		return {
			...row,
			ingredients,
			contents: gross.ingredients,
			concentrationOnly: gross.concentrationOnly
		};
	});
}

/** The NDCs `formularyRows` would list, without loading anything else about them. */
export async function formularyNdcs(db: PrismaClient, scopeId: string): Promise<Set<string>> {
	const links = await db.formularyItemPackage.findMany({
		where: {
			validTo: null,
			formularyItem: { scopeId, entity: { retiredAt: null } },
			package: { entity: { status: { not: 'catalog-excluded' } } }
		},
		select: {
			package: {
				select: {
					entity: {
						select: {
							externalIdentifiers: {
								where: { namespace: 'ndc11', validTo: null },
								select: { normalizedValue: true },
								take: 1
							}
						}
					}
				}
			}
		}
	});
	return new Set(
		links.flatMap((link) => link.package.entity.externalIdentifiers[0]?.normalizedValue ?? [])
	);
}

/**
 * Every NDC linked into the scope, with whether the link counts: `on` for an
 * eligible package, `excluded` for one the catalog keeps off the formulary.
 */
export async function formularyNdcStatuses(
	db: PrismaClient,
	scopeId: string
): Promise<Map<string, 'on' | 'excluded'>> {
	const links = await db.formularyItemPackage.findMany({
		where: { validTo: null, formularyItem: { scopeId, entity: { retiredAt: null } } },
		select: {
			package: {
				select: {
					entity: {
						select: {
							status: true,
							externalIdentifiers: {
								where: { namespace: 'ndc11', validTo: null },
								select: { normalizedValue: true },
								take: 1
							}
						}
					}
				}
			}
		}
	});
	const statuses = new Map<string, 'on' | 'excluded'>();
	for (const {
		package: { entity }
	} of links) {
		const ndc = entity.externalIdentifiers[0]?.normalizedValue;
		if (!ndc) continue;
		// Any eligible link puts the package on, whatever its other links say.
		if (entity.status !== 'catalog-excluded') statuses.set(ndc, 'on');
		else if (!statuses.has(ndc)) statuses.set(ndc, 'excluded');
	}
	return statuses;
}

/** The catalog's stand-in for a product whose labeler was never known. */
const PLACEHOLDER_LABELER = /^unknown labeler$/i;

type DirectoryProduct = {
	proprietaryName: string | null;
	doseForm: string | null;
	labeler: { name: string };
};

/**
 * Every catalog product by its 9-digit product NDC, and a labeler name for each
 * 5-digit labeler code: one local query that names packages no product was linked to.
 */
async function productDirectory(db: PrismaClient, ndcs: string[]) {
	if (!ndcs.length)
		return { products: new Map<string, DirectoryProduct>(), labelers: new Map<string, string>() };
	const labelerCodes = [...new Set(ndcs.map((ndc) => ndc.slice(0, 5)))];
	const rows = await db.externalIdentifier.findMany({
		where: {
			namespace: 'openfda_product_ndc',
			validTo: null,
			OR: labelerCodes.map((code) => ({ normalizedValue: { startsWith: code } }))
		},
		select: {
			normalizedValue: true,
			entity: {
				select: {
					product: {
						select: { proprietaryName: true, doseForm: true, labeler: { select: { name: true } } }
					}
				}
			}
		}
	});
	const products = new Map<string, DirectoryProduct>();
	const labelers = new Map<string, string>();
	for (const row of rows) {
		const product = row.entity.product;
		if (!product) continue;
		products.set(row.normalizedValue, product);
		if (PLACEHOLDER_LABELER.test(product.labeler.name)) continue;
		if (!labelers.has(row.normalizedValue.slice(0, 5)))
			labelers.set(row.normalizedValue.slice(0, 5), product.labeler.name);
	}
	return { products, labelers };
}
