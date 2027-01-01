<!--
@component
`/formulary/labeler/[code]`: one labeler.

Shows the labeler's names and a table of its products, with a link to openFDA.
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import {resolve} from '$app/paths';
      import {formatNdc} from '#lib/catalog/ndc.ts';
      import {DetailHeader} from '#lib/components/detail/index.ts';
      import FormularyIcon from '#lib/components/FormularyIcon.svelte';
      import {doseFormAbbreviation, packageDescriptionCase, productNameCase} from '#lib/catalog/package-text.ts';
      import {applyStrengthStyles} from '#lib/medication/strength-style.ts';
      import {strengthRules, styledName} from '#lib/client/strength-display.svelte.ts';

      let { data }: PageProps = $props();

	const titleCase = (value: string) =>
		value
			.toLowerCase()
			.replace(/(^|[\s,/(-])([a-z])/g, (_, lead, char) => lead + char.toUpperCase());
	const counts = $derived({
		products: new Set(data.packages.map((p) => p.ndc.slice(5, 9))).size,
		onFormulary: data.packages.filter((p) => p.onFormulary).length
	});

	type Pkg = (typeof data.packages)[number];
	const GROUPINGS = {
		none: { label: 'None', key: () => '' },
		drug: {
			label: 'Drug',
			key: (p: Pkg) => (p.genericName ?? p.brandName ?? 'Unknown drug').toUpperCase()
		},
		product: {
			label: 'NDC product',
			key: (p: Pkg) =>
				`${data.code}-${p.ndc.slice(5, 9)} · ${p.brandName ?? p.genericName ?? 'Unknown product'}`
		},
		brand: { label: 'Brand', key: (p: Pkg) => p.brandName ?? 'No brand name' },
		doseForm: { label: 'Dose form', key: (p: Pkg) => p.doseForm ?? 'Unknown dose form' },
		formulary: {
			label: 'Formulary',
			key: (p: Pkg) => (p.onFormulary ? 'On formulary' : 'Not on formulary')
		}
	};
	let grouping = $state<keyof typeof GROUPINGS>('drug');

	// Keep the chosen grouping when returning from a package's page.
	export const snapshot = {
		capture: () => grouping,
		restore: (value: keyof typeof GROUPINGS) => {
			if (value in GROUPINGS) grouping = value;
		}
	};
	const groups = $derived.by(() => {
		const byKey = new Map<string, Pkg[]>();
		for (const p of data.packages) {
			const key = GROUPINGS[grouping].key(p);
			byKey.set(key, [...(byKey.get(key) ?? []), p]);
		}
		return [...byKey].sort(([a], [b]) => a.localeCompare(b));
	});

	const SEGMENT_FORMAT = { first: '4-4-2', second: '5-3-2', third: '5-4-1' } as const;
	/** The labeled 10-digit form: drop the leading zero of the padded segment. */
	const tenDigit = (ndc: string, segment: Pkg['zeroSegment']) => {
		const parts = [ndc.slice(0, 5), ndc.slice(5, 9), ndc.slice(9)];
		const index = segment === 'first' ? 0 : segment === 'second' ? 1 : segment === 'third' ? 2 : -1;
		if (index < 0) return null;
		parts[index] = parts[index].slice(1);
		return parts.join('-');
	};
	const zeroSummary = $derived(
		data.zero.segment === 'mixed'
			? 'Mixed'
			: data.zero.segment
				? SEGMENT_FORMAT[data.zero.segment]
				: 'Undetermined'
	);
</script>

<svelte:head>
	<title>{data.names[0] ?? `Labeler ${data.code}`} · RxDB</title>
</svelte:head>

<main>
	<DetailHeader eyebrow="Labeler" code={data.code} title={data.names[0] ?? `Labeler ${data.code}`}>
		{#snippet meta()}
			{#if data.names.length > 1}<span>Also labeled as {data.names.slice(1).join(', ')}</span>{/if}
			<a
				href="https://api.fda.gov/drug/ndc.json?search=product_ndc:{data.code}-*&limit=100"
				target="_blank"
				rel="noreferrer">openFDA NDC products ↗</a
			>
		{/snippet}
	</DetailHeader>

	<dl class="stat-strip">
		<div>
			<dt>Packages</dt>
			<dd>{data.packages.length}</dd>
		</div>
		<div>
			<dt>Products</dt>
			<dd>{counts.products}</dd>
		</div>
		<div>
			<dt>On formulary</dt>
			<dd>{counts.onFormulary}</dd>
		</div>
		<div
			title="Labeled formats — 4-4-2: {data.zero.counts['4-4-2']}, 5-3-2: {data.zero.counts[
				'5-3-2'
			]}, 5-4-1: {data.zero.counts['5-4-1']}, undetermined: {data.zero.counts.unknown}"
		>
			<dt>NDC10 format</dt>
			<dd>
				{zeroSummary}
				{#if data.zero.segment}<span class="basis">{data.zero.basis}</span>{/if}
			</dd>
		</div>
	</dl>

	<label class="grouping">
		Group by
		<select bind:value={grouping}>
			{#each Object.entries(GROUPINGS) as [value, { label }] (value)}
				<option {value}>{label}</option>
			{/each}
		</select>
	</label>

	{#if data.packages.length}
		<table class="data-table">
			<thead>
				<tr><th>NDC</th><th>Package</th><th>Dose form</th></tr>
			</thead>
			{#each groups as [key, packages] (key)}
				<tbody>
					{#if grouping !== 'none'}
						<tr class="group"
							><th colspan="3">{key} <span class="muted">· {packages.length}</span></th></tr
						>
					{/if}
					{#each packages as pkg (pkg.ndc)}
						<tr>
							<td class="mono ndc">
								<FormularyIcon status={pkg.formularyStatus} />
								<a
									href={resolve('/formulary/ndc/[ndc]', { ndc: pkg.ndc })}
									data-nav-title={styledName(pkg.title)}
									title="NDC11 {formatNdc(pkg.ndc)}"
									>{tenDigit(pkg.ndc, pkg.zeroSegment) ?? formatNdc(pkg.ndc)}</a
								>
								{#if pkg.zeroBasis && pkg.zeroBasis !== 'labeled'}<span
										class="basis"
										title={pkg.zeroBasis === 'labeler'
											? 'From the labeler’s other NDCs'
											: 'Only one segment has a zero to drop'}>{pkg.zeroBasis}</span
									>{:else if !pkg.zeroSegment}<span
										class="basis"
										title="The labeled 10-digit form is undetermined; showing the 11-digit NDC"
										>NDC11</span
									>{/if}
							</td>
							<td>
								<div class="product-name">
									{productNameCase(pkg.brandName ?? pkg.genericName ?? 'Unknown product')}
									{#if pkg.strength}<span class="strength"
											>{applyStrengthStyles(pkg.strength, strengthRules(), pkg.strengthForm)}</span
										>{/if}
								</div>
								<div class="package-detail">
									{pkg.description
										? packageDescriptionCase(pkg.description)
										: 'Package details unavailable'}
								</div>
							</td>
							<td>
								{#if pkg.doseForm}<abbr class="dose-form" title={titleCase(pkg.doseForm)}
										>{doseFormAbbreviation(pkg.doseForm)}</abbr
									>{:else}—{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			{/each}
		</table>
	{:else}
		<p class="muted">
			No cached package carries this labeler code yet. Packages appear here once they are synced.
		</p>
	{/if}
</main>

<style>
	a {
		color: var(--color-accent-ink);
	}
	.muted {
		color: var(--color-ink-muted);
	}
	.product-name {
		font-weight: var(--weight-medium);
	}
	.strength {
		margin-left: var(--space-1);
		font-weight: var(--weight-regular);
		color: var(--color-ink-muted);
	}
	.package-detail {
		margin-top: 0.15rem;
		color: var(--color-ink-muted);
	}
	.basis {
		margin-left: var(--space-1);
		color: var(--color-warning-ink);
		font-family: inherit;
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
	}
	.grouping {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-3);
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	.ndc a {
		margin-left: var(--space-1);
	}
	.dose-form {
		font-size: var(--text-xs);
		font-weight: var(--weight-bold);
		letter-spacing: 0.03em;
		color: var(--color-ink-muted);
		text-decoration: none;
		white-space: nowrap;
		cursor: help;
	}
</style>
