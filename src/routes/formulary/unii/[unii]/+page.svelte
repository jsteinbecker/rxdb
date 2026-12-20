<!--
@component
`/formulary/unii/[unii]`: one ingredient, by UNII.

Shows the ingredient's names, counts of products and packages using it (as active,
excipient or moiety), and those products, with a link to FDA GSRS. Products are grouped by
role; the group heading names the role, so each row's last column shows only what it adds
(strength, a differing labeled name, the parent active), and package text drops the repeated NDC.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import { isIonName } from "#lib/medication/ions.ts";
	import {formatNdc, productCode} from "#lib/catalog/ndc.ts";
	import {productTitle} from "#lib/catalog/package-title.ts";
	import {DetailHeader, StatStrip} from '#lib/components/detail/index.ts';
	import {resolve} from '$app/paths';
	import {styledName, styledStrength} from "#lib/client/strength-display.svelte.ts";

let { data }: PageProps = $props();
	type Usage = (typeof data.usages)[number];

	/** An active ingredient's strength as the display rules show it; other roles stay as stored. */
	const roleStrength = (
		role: {kind: string; name: string; strength: string | null},
		usage: {strengthForm: string; actives: string[]}
	) =>
		(role.kind === 'active'
			? styledStrength(role, usage.strengthForm, usage.actives.filter((name) => name !== role.name))
			: null) ?? role.strength;


	/** The labeled name, only when it differs from the name this page goes by. */
	const labeledAs = (name: string) =>
		name.toUpperCase() === (data.names[0] ?? '').toUpperCase() ? null : `as “${name}”`;

	/**
	 * What a role adds beyond its group heading, which already names the kind (active, excipient,
	 * moiety…): the strength, the labeled name when it differs, or the parent active.
	 */
	function roleSummary(role: Usage['roles'][number], usage: Usage): {label: string | null; detail: string | null} {
		switch (role.kind) {
			case 'active':
			case 'ionic':
				return {label: role.strength ? roleStrength(role, usage) : null, detail: labeledAs(role.name)};
			case 'inactive':
				return {label: null, detail: labeledAs(role.name)};
			case 'moiety':
				return {label: `of ${role.of}`, detail: null};
			case 'openfda':
				return {label: null, detail: 'Not on the label'};
		}
	}

	/** openFDA package text ends with the NDC in parentheses, which the link beside it already shows. */
	const packaging = (description: string) => description.replace(/\s*\([\d-]+\)\s*$/, '');

const counts = $derived({
      active: data.usages.filter((u) => u.roles.some((r) => r.kind === 'active')).length,
      inactive: data.usages.filter((u) => u.roles.some((r) => r.kind === 'inactive')).length,
      moiety: data.usages.filter((u) => u.roles.some((r) => r.kind === 'moiety')).length
});

	type RoleKind = Usage['roles'][number]['kind'];
	const groupOrder: {kind: RoleKind; label: string}[] = [
		{kind: 'active', label: 'Active ingredient'},
		{kind: 'ionic', label: 'Ion constituent (label total)'},
		{kind: 'moiety', label: 'Moiety'},
		{kind: 'inactive', label: 'Excipient'},
		{kind: 'openfda', label: 'openFDA UNII'}
	];

	/**
	 * One row per product (labeler + product code) under each way the UNII appears; its packages
	 * differ only in NDC and packaging. A product with several kinds sits in each group, showing
	 * only that kind's roles.
	 */
	const groups = $derived(
		groupOrder
			.map(({kind, label}) => {
				const products = new Map<string, {code: string; title: string; first: Usage; packages: Usage[]}>();
				for (const usage of data.usages) {
					if (!usage.roles.some((r) => r.kind === kind)) continue;
					const code = productCode(usage.ndc) ?? usage.ndc;
					const product = products.get(code);
					if (product) product.packages.push(usage);
					else products.set(code, {code, title: productTitle(usage.title), first: usage, packages: [usage]});
				}
				const rows = [...products.values()].map((product) => ({
					...product,
					roles: product.first.roles.filter((r) => r.kind === kind)
				}));
				return {kind, label, rows, packageCount: rows.reduce((n, row) => n + row.packages.length, 0)};
			})
			.filter((group) => group.rows.length)
	);
	const productCount = $derived(new Set(data.usages.map((u) => productCode(u.ndc) ?? u.ndc)).size);
</script>

<svelte:head>
	<title>UNII {data.unii} · RxDB</title>
</svelte:head>

<main>
	<DetailHeader eyebrow="Ingredient · UNII" code={data.unii} title={data.names[0] ?? `UNII ${data.unii}`}>
		{#snippet meta()}
			{#if data.names.length > 1}<span>Also labeled as {data.names.slice(1).join(', ')}</span>{/if}
			<a href="https://precision.fda.gov/uniisearch/srs/unii/{data.unii}" target="_blank" rel="noreferrer">FDA GSRS record ↗</a>
		{/snippet}
	</DetailHeader>

	<StatStrip
		stats={[
			{label: 'Products', value: productCount},
			{label: 'Packages', value: data.usages.length},
			{label: 'As active', value: counts.active},
			{label: 'As excipient', value: counts.inactive},
			{label: 'As moiety', value: counts.moiety}
		]}
	/>

	{#if data.usages.length}
		<table class="data-table">
			<thead><tr><th>Product</th><th>Packages</th><th>Labeler</th><th>Strength / label</th></tr></thead>
			{#each groups as group (group.kind)}
			<tbody>
				<tr class="group"><th colspan="4">{group.label} <span class="muted">· {group.rows.length} products · {group.packageCount} packages</span></th></tr>
				{#each group.rows as {code, title, first, packages, roles} (code)}
                        <tr>
                              <td>
                                    <div class="product-name">{styledName(title)}</div>
                                    {#if first.brandName && first.brandName.toUpperCase() !== first.genericName?.toUpperCase() && !title.toUpperCase().includes(first.brandName.toUpperCase())}
                                          <div class="package-detail">Brand: {first.brandName}</div>
                                    {/if}
                              </td>
                              <td>
                              {#each packages as usage (usage.ndc)}
                                    <div class="package">
                                          <a class="mono" href={resolve('/formulary/ndc/[ndc]', { ndc: usage.ndc })} data-nav-title={styledName(usage.title)}>{formatNdc(usage.ndc)}</a>
                                          {#if usage.description}<div class="package-detail">{packaging(usage.description)}</div>{/if}
                                    </div>
                              {/each}
                              </td>
                              <td>
                              {#if first.labelerName}
                              <a href={resolve('/formulary/labeler/[code]', { code: first.ndc.slice(0, 5) })}>
                                    {first.labelerName}
                              </a>{:else}—{/if}
                              </td>
                              <td>
                              {#each roles as role, i (i)}
                                    {@const summary = roleSummary(role, first)}
                                    <div class="appears">
                                          {#if summary.label}<span class="role {role.kind}">{summary.label}</span>{/if}
                                          {#if summary.detail}<div class="role-detail">{summary.detail}</div>{/if}
                                          {#if !summary.label && !summary.detail}<span class="muted">—</span>{/if}
                                    </div>
                              {/each}
                              </td>
                        </tr>
				{/each}
			</tbody>
			{/each}
		</table>
	{:else}
		<p class="muted">
			No cached package references this UNII yet. Packages appear here once they are synced.
		</p>
	{/if}
</main>

<style>
	a {color: var(--color-accent-ink);}
	.muted {color: var(--color-ink-muted);}
	.product-name {font-weight: var(--weight-medium);}
	.package + .package {margin-top: var(--space-1);}
	.appears + .appears {margin-top: var(--space-1);}
	.package-detail, .role-detail {margin-top: 0.15rem;color: var(--color-ink-muted);font-size: var(--text-xs);}
	.role {display: inline-block;margin: 0 var(--space-1) 0.15rem 0;border-radius: var(--radius-pill);padding: 0.05rem var(--space-2);font-size: var(--text-xs);background: var(--color-neutral-bg);color: var(--color-neutral-ink);}
	.role.active {background: var(--color-info-bg);color: var(--color-info-ink);}
	.role.inactive {background: var(--color-warning-bg);color: var(--color-warning-ink);}
	.role.moiety, .role.ionic {background: var(--color-success-bg);color: var(--color-success-ink);}
</style>
