import {breadcrumb} from '#lib/breadcrumb.ts';
import {dextroseName} from '#lib/medication/dextrose-name.ts';
import {error, fail, redirect} from '@sveltejs/kit';
import {prisma} from '#lib/server/infrastructure/database.ts';
import {trackJob} from '#lib/server/infrastructure/jobs.ts';
import {
    applyItemMasks,
    defaultScope,
    loadedItems,
    localNamesOf,
    removeFromFormulary
} from '#lib/server/formulary/membership.ts';
import {maskInputOfRow, masksFor, parseImportMask} from '#lib/formulary/import-masks.ts';
import {updateSettings} from '#lib/server/settings/store.ts';
import {formularyRows} from '#lib/server/formulary/read.ts';
import {addBrandTag, itemBrands, removeBrandTag, restoreBrandTag} from '#lib/server/formulary/brand-tag-store.ts';
import {itemPackages, relatedItems} from '#lib/formulary/item.ts';
import {parseBrandName} from '#lib/medication/brand-tags.ts';
import {parseReleaseAbbreviation} from '#lib/medication/time-release.ts';
import {parseNameOverride} from '#lib/formulary/item-name.ts';
import {ingredientOrderKey, nameIngredients, parseIngredientOrder} from '#lib/medication/ingredient-order.ts';
import {parseItemStrengthStyle} from '#lib/medication/strength-style.ts';
import {parseSettings} from '#lib/formulary/settings.ts';
import {projectRows} from '#lib/formulary/hierarchy.ts';
import {summarizeItem} from '#lib/formulary/item-summary.ts';
import {loadPackageSnapshots} from '../../../../lib/server/catalog/snapshot-store';
import {loadStagedNode, rebuildProductForms} from '#lib/server/catalog/sync.ts';
import {cmsBilling} from '#lib/server/providers/cms-billing.ts';
import {withPharmClassRules} from '#lib/server/curation/pharm-class-view.ts';
import {withLocalConcepts} from '#lib/server/curation/local-concept-view.ts';
import {hasAppearance, isSolidDoseForm, type PillAppearance} from '#lib/labels/spl-characteristics.ts';
import {refineAppearances} from '#lib/labels/spl-appearance-text.ts';
import type {PillImageLayout, PillPhotoRef} from '#lib/imprints/pill-image-layout.ts';
import {storedPillPhotos} from '#lib/server/media/pill-photo.ts';
import {localPillPhotos} from '#lib/server/media/local-pill-photos.ts';
import {dev} from '$app/env';
import {
    labelPhoto,
    loadPillImageLayouts,
    pillImageTarget,
    type PillImageTarget,
    queuePillImages,
    unmeasured
} from '#lib/server/media/pill-image-store.ts';
import {vialPrepVariants} from '#lib/compounds/vial-prep-consensus.ts';
import {resolveFormularyItem} from '#lib/server/readable-keys.ts';
import type {Actions, PageServerLoad} from './$types';

/** The item a URL key (slug, or a legacy UUID) names, if it is live on the default formulary. */
async function itemInScope(key: string) {
	const scope = await defaultScope(prisma);
	const resolved = await resolveFormularyItem(prisma, scope.id, key);
	const all = await loadedItems(prisma, scope.id);
	const item = resolved
		? all.find((candidate) => candidate.formularyItemId === resolved.id)
		: undefined;
	return { scope, item, slug: resolved?.slug ?? null, localNames: localNamesOf(all) };
}

export const load: PageServerLoad = async ({ params }) => {
	const { scope, item, slug, localNames } = await itemInScope(params.id);
	if (!item) error(404, 'That item is not on this formulary.');
	// Old UUID links land on the readable URL.
	if (slug && params.id !== slug) redirect(308, `/formulary/items/${encodeURIComponent(slug)}`);
	const settings = parseSettings(scope.settings);
	// Projected once over the whole formulary, as the tree reads them, so every view agrees.
	// Only this item's product family: the whole formulary is thousands of rows
	// and loading their snapshots took seconds. Related items need every row,
	// so they stream in after the page renders.
	const rows = projectRows(
		await formularyRows(prisma, scope.id, localNames, { forItem: item.formularyItemId }),
		settings.equivalenceGroups
	);
	const related = formularyRows(prisma, scope.id, localNames).then((all) =>
		relatedItems(all, item.formularyItemId)
	);
	const packages = itemPackages(rows, item.formularyItemId);
	const snapshots = await loadPackageSnapshots(
		prisma,
		packages.map((row) => row.ndc)
	);
	// Pill mockups by NDC, only for solid forms: a vial's label never states an
	// appearance, and a stray one on a non-solid must not be drawn as a pill.
	// Photos are the label's own, or ones an NDC page view already looked up;
	// this page never goes looking itself, since it can list dozens of NDCs.
	const appearances: Record<
		string,
		{ doseForm: string | null; list: PillAppearance[]; photos: (PillPhotoRef | null)[] }
	> = {};
	const ndcs = packages.map((row) => row.ndc);
	const stored = storedPillPhotos(ndcs);
	// Photos saved by hand in development win over everything else.
	const saved = dev ? await localPillPhotos(ndcs) : new Map<string, Map<number, PillPhotoRef>>();
	const targets: PillImageTarget[] = [];
	for (const row of packages) {
		const snapshot = snapshots.get(row.ndc)?.item;
		const doseForm = row.doseForm ?? snapshot?.doseForm ?? null;
		// Indexed before filtering: a stored photo is keyed by the appearance's
		// position in the package, which is its part.
		// The label's prose in How Supplied or DF&S wins over the coded observations.
		const refined = refineAppearances(
			snapshot?.details?.spl?.appearances ?? [],
			snapshot?.details?.label?.sections,
			{
				ndc: row.ndc,
				strengths: snapshot?.ingredients.map((ingredient) => ingredient.strength) ?? [],
				doseForm
			}
		);
		const all = refined.map((appearance, index) => ({
			appearance,
			photo:
				saved.get(row.ndc)?.get(index + 1) ??
				labelPhoto(snapshot?.splSetId, appearance) ??
				stored.get(row.ndc)?.get(index + 1) ??
				null
		}));
		const shown = all.filter(({ appearance }) => hasAppearance(appearance));
		if (!shown.length || !isSolidDoseForm(doseForm)) continue;
		appearances[row.ndc] = {
			doseForm,
			list: shown.map(({ appearance }) => appearance),
			photos: shown.map(({ photo }) => photo)
		};
		for (const { appearance, photo } of shown) {
			const target = pillImageTarget(photo, appearance, doseForm);
			if (target) targets.push(target);
		}
	}
	// Photos nobody has measured are measured after this response, for next time.
	const layouts: Record<string, PillImageLayout> = Object.fromEntries(
		loadPillImageLayouts(targets)
	);
	queuePillImages(unmeasured(targets));
	// Display-time pharm-class rules; the snapshots themselves stay as sourced.
	const snapshotNdcs = [...snapshots.keys()];
	const resolved = await withLocalConcepts(
		prisma,
		scope.id,
		await withPharmClassRules(
			prisma,
			scope.id,
			snapshotNdcs.map((ndc) => snapshots.get(ndc)!.item)
		)
	);
	const summaryItems = new Map(snapshotNdcs.map((ndc, index) => [ndc, resolved[index]]));
	// A page load never waits on the CMS download; billing appears once it is in memory.
	const billing = await cmsBilling(
		packages.map((row) => ({
			ndc: row.ndc,
			doseForm: row.doseForm ?? snapshots.get(row.ndc)?.item.doseForm ?? null
		})),
		{ wait: false }
	);
	// Every vial preparation the packages' labels state, and where they differ.
	const vialPrep = vialPrepVariants(
		packages.map((row) => {
			const snapshot = snapshots.get(row.ndc)?.item;
			return {
				packageId: row.packageId,
				ndc: row.ndc,
				title: row.ndc,
				isDryFill: snapshot ? snapshot.isDryFill : null,
				reconstitution: snapshot?.reconstitution ?? [],
				routes: snapshot?.details?.product?.routes ?? []
			};
		})
	);
	return {
		appearances,
		vialPrep,
		layouts,
		cmsBilling: Object.fromEntries(billing),
		scope: { id: scope.id, name: scope.name },
		// The formulary's rules, so the name editor previews what saving would show.
		strengthStyles: settings.strengthStyles,
		breadcrumb: breadcrumb(item.displayName),
		item,
		brands: await itemBrands(prisma, item.formularyItemId),
		// Compounds that name this item, so Remove can warn before it leaves them pointing at a retired item.
		usedBy: {
			formulas: await prisma.compoundFormula.count({
				where: { formularyItemId: item.formularyItemId }
			}),
			slots: await prisma.formulaSlot.count({ where: { formularyItemId: item.formularyItemId } })
		},
		packages,
		// Masks acting on this item (its own and every-item ones), and its packages as masks read them.
		masks: masksFor(settings.importMasks, item.formularyItemId),
		maskInputs: packages.map((row) => ({ ndc: row.ndc, input: maskInputOfRow(row) })),
		// The unstyled name: its strengths are parsed, and a display rule's "1:4,000" is not one.
		summary: summarizeItem(
			packages,
			summaryItems,
			item.nameOverride ?? dextroseName(item.sourceName)
		),
		related
	};
};

export const actions: Actions = {
	/**
	 * Add or save one of this item's import masks (JSON in `mask`), always applying
	 * to this item, then unlink the packages it matches now.
	 */
	saveMask: async ({ params, request }) => {
		const { scope, item, localNames } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		let raw: unknown;
		try {
			raw = JSON.parse(String((await request.formData()).get('mask') ?? ''));
		} catch {
			raw = null;
		}
		const parsed = parseImportMask(raw);
		if (!parsed)
			return fail(400, {
				maskMessage: 'Name the mask and give it at least one complete condition.'
			});
		const self = { id: item.formularyItemId, name: item.displayName };
		const mask = {
			...parsed,
			items: [self, ...parsed.items.filter((other) => other.id !== self.id)]
		};
		let masks: (typeof mask)[] = [];
		await updateSettings((settings) => {
			const importMasks = settings.importMasks.some((other) => other.id === mask.id)
				? settings.importMasks.map((other) => (other.id === mask.id ? mask : other))
				: [...settings.importMasks, mask];
			masks = importMasks;
			return { ...settings, importMasks };
		}, null);
		let unlinked = 0;
		for (const target of mask.enabled ? mask.items : [])
			unlinked += (await applyItemMasks(prisma, scope.id, target.id, masks, localNames)).length;
		if (unlinked) await rebuildProductForms();
		return { maskSaved: { name: mask.name, unlinked } };
	},
	/** Switch a mask off or on; switching on unlinks what it matches again. */
	toggleMask: async ({ params, request }) => {
		const { scope, item, localNames } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const enabled = form.get('enabled') === 'true';
		let masks = parseSettings(scope.settings).importMasks;
		await updateSettings((settings) => {
			masks = settings.importMasks.map((mask) => (mask.id === id ? { ...mask, enabled } : mask));
			return { ...settings, importMasks: masks };
		}, null);
		const unlinked = enabled
			? (await applyItemMasks(prisma, scope.id, item.formularyItemId, masks, localNames)).length
			: 0;
		if (unlinked) await rebuildProductForms();
		return { maskSaved: { name: masks.find((mask) => mask.id === id)?.name ?? '', unlinked } };
	},
	/** Delete a mask. Packages it kept out come back on the item's next refresh. */
	deleteMask: async ({ request }) => {
		const id = String((await request.formData()).get('id') ?? '');
		await updateSettings(
			(settings) => ({
				...settings,
				importMasks: settings.importMasks.filter((mask) => mask.id !== id)
			}),
			null
		);
		return { maskDeleted: true };
	},
	remove: async ({ params }) => {
		const { scope, item } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		let removed;
		try {
			removed = await removeFromFormulary(prisma, scope.id, item.formularyItemId);
			await rebuildProductForms();
		} catch (e) {
			return fail(422, {
				removeMessage: e instanceof Error ? e.message : 'The item could not be removed.'
			});
		}
		redirect(
			303,
			`/formulary/items?removed=${encodeURIComponent(removed.displayName)}&unlinked=${removed.packagesUnlinked}`
		);
	},
	refresh: async ({ params }) => {
		const { scope, item } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		try {
			const result = await trackJob(`Refreshing ${item.displayName}`, () =>
				loadStagedNode(item.target, scope.id, { force: true })
			);
			return { refreshed: { packagesLinked: result.packagesLinked } };
		} catch (e) {
			return fail(422, {
				refreshMessage: e instanceof Error ? e.message : 'The item could not be refreshed.'
			});
		}
	},
	setName: async ({ params, request }) => {
		const form = await request.formData();
		const parsed = parseNameOverride(form.get('name'));
		if ('error' in parsed) return fail(400, { nameMessage: parsed.error });
		const { item } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		const nameOverride = parsed.name === item.sourceName ? null : parsed.name;
		const order = parseIngredientOrder(form.getAll('ingredientOrder'));
		const sourced = nameIngredients(nameOverride ?? item.sourceName).map(ingredientOrderKey);
		await prisma.formularyItem.update({
			where: { id: item.formularyItemId },
			data: {
				// Saving the sourced name unchanged keeps the item following its source.
				nameOverride,
				strengthStyle: parseItemStrengthStyle(form.get('strengthStyle')),
				// The sourced order saved unchanged is stored as no order, so the item keeps following its source.
				ingredientOrder: order.join('\n') === sourced.join('\n') ? [] : order
			}
		});
	},
	setReleaseAbbreviation: async ({ params, request }) => {
		const parsed = parseReleaseAbbreviation((await request.formData()).get('abbreviation'));
		if ('error' in parsed) return fail(400, { releaseMessage: parsed.error });
		const { item } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		if (!item.releasePeriod)
			return fail(400, { releaseMessage: 'This item has no release period.' });
		await prisma.formularyItem.update({
			where: { id: item.formularyItemId },
			data: { releaseAbbreviation: parsed.abbreviation }
		});
	},
	addBrand: async ({ params, request }) => {
		const parsed = parseBrandName((await request.formData()).get('name'));
		if ('error' in parsed) return fail(400, { brandMessage: parsed.error });
		const { item } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		await addBrandTag(prisma, item.formularyItemId, parsed.name);
	},
	removeBrand: async ({ params, request }) => {
		const key = (await request.formData()).get('key');
		if (typeof key !== 'string' || !key)
			return fail(400, { brandMessage: 'Choose a brand to remove.' });
		const { item } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		await removeBrandTag(prisma, item.formularyItemId, key);
	},
	restoreBrand: async ({ params, request }) => {
		const key = (await request.formData()).get('key');
		if (typeof key !== 'string' || !key)
			return fail(400, { brandMessage: 'Choose a brand to restore.' });
		const { item } = await itemInScope(params.id);
		if (!item) error(404, 'That item is not on this formulary.');
		await restoreBrandTag(prisma, item.formularyItemId, key);
	}
};
