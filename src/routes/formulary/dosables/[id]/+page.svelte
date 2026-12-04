<script lang="ts">
	import {DetailHeader} from '#lib/components/detail/index.ts';
	import { Badge } from '#lib/components/ui/index.ts';
	import BrandedName from '#lib/components/BrandedName.svelte';
	import { resolve } from '$app/paths';
	import { formatNdc } from '#lib/catalog/ndc.ts';

	let { data } = $props();
	const dosable = $derived(data.dosable);
	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
	const ndcCount = $derived(
		dosable.formularyItems.reduce((sum, item) => sum + item.packages.length, 0)
	);
	const pinText = (line: {
		pinnedItem: string | null;
		ndcSubset: number | null;
		reason: string | null;
	}) =>
		!line.pinnedItem
			? 'any item'
			: line.ndcSubset
				? `${line.pinnedItem}, ${plural(line.ndcSubset, 'NDC')}${line.reason ? ` (${line.reason})` : ''}`
				: `only ${line.pinnedItem}`;
	const conc = (value: number | null) =>
		value === null ? '—' : `${Number(value.toPrecision(4))} mg/mL`;
	const ITEM_STATUS: Record<string, string> = {
		agreed: 'All labels agree',
		majority: 'Most labels',
		standardized: 'Set to the standard',
		differs: 'Differs from the standard',
		review: 'Needs review'
	};
	const CROSS_VERDICT: Record<string, string> = {
		consistent: 'One concentration across sizes',
		proportional: 'Same concentration, value not stated',
		'size-dependent': 'Differs by vial size',
		conflict: 'Labels contradict each other',
		insufficient: 'Not enough to compare'
	};
	const itemName = (id: string) =>
		dosable.formularyItems.find((item) => item.id === id)?.name ?? id;
	const needsRecon = $derived(
		dosable.formularyItems.some(
			(item) => item.concentration && item.concentration.status !== 'not-needed'
		)
	);
</script>

<svelte:head>
	<title>{dosable.label} · Dosable components · RxDB</title>
</svelte:head>

<main>
	<DetailHeader eyebrow="Dosable component" title={dosable.label}>
		{#snippet meta()}
			<span>{dosable.ingredients.join(' / ')}</span>
			<span>Route {dosable.route}</span>
			{#if dosable.source === 'manual'}<span>Added by hand</span>{/if}
			{#if dosable.retired}<span><strong>Retired</strong>: no current formulary package carries it</span>{/if}
		{/snippet}
	</DetailHeader>

	{#if needsRecon}
		<section aria-labelledby="conc-heading" class="detail-section conc">
			<h2 id="conc-heading">Standard reconstituted concentration</h2>
			<p class="conc-value">
				<strong>{conc(dosable.concentration.mgPerMl)}</strong>
				{#if dosable.concentration.status === 'agreed'}<Badge tone="success">All labels agree</Badge>
				{:else if dosable.concentration.status === 'majority'}<Badge>Most common</Badge>
				{:else}<Badge tone="warning">Needs review</Badge>{/if}
			</p>
			<p class="hint">
				The value most of this drug's vials are made up to, from their labels. Each item takes it
				when any of its labels states it.
			</p>
			{#if dosable.crossCheck}
				{@const cc = dosable.crossCheck}
				<div class="crosscheck">
					<h3>Cross-check across vial sizes</h3>
					<p>
						<Badge
							tone={cc.verdict === 'consistent'
								? 'success'
								: cc.verdict === 'size-dependent' || cc.verdict === 'conflict'
									? 'warning'
									: 'info'}>{CROSS_VERDICT[cc.verdict]}</Badge
						>
						{#if cc.mgPerMl !== null}<strong>{conc(cc.mgPerMl)}</strong>{/if}
					</p>
					<ul class="notes">
						{#each cc.notes as note, i (i)}<li>{note}</li>{/each}
					</ul>
					{#if cc.items.length}
						<table>
							<thead
								><tr><th>Item</th><th>Diluent per gram</th><th>Displacement</th><th>Result</th></tr
								></thead
							>
							<tbody>
								{#each cc.items as item (item.itemId)}
									<tr>
										<td>{itemName(item.itemId)}</td>
										<td>{item.ratios.map((r) => `${r.mlPerG} mL/g (${r.ndcs.length} NDC)`).join(', ')}</td>
										<td>{item.displacements.length ? `${item.displacements.join(', ')} mL/g` : 'not stated'}</td>
										<td
											>{item.predictedMgPerMl !== null
												? conc(item.predictedMgPerMl)
												: `under ${conc(item.upperBoundMgPerMl)}`}</td
										>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	<section aria-labelledby="items-heading" class="detail-section">
		<h2 id="items-heading">
			Formulary items <span class="count"
				>{plural(dosable.formularyItems.length, 'item')} · {plural(ndcCount, 'NDC')}</span
			>
		</h2>
		{#if dosable.formularyItems.length}
			<ul class="items">
				{#each dosable.formularyItems as item (item.id)}
					<li class:retired={item.retired}>
						<div class="item-head">
							<a href={resolve('/formulary/items/[id]', { id: item.id })}
								><BrandedName text={item.name} /></a
							>
							{#if item.source === 'manual'}<Badge>Manual</Badge>{/if}
							{#if item.retired}<Badge tone="neutral">Unlinked</Badge>{/if}
						</div>
						{#if item.concentration && item.concentration.status !== 'not-needed'}
							<div class="item-conc">
								Reconstituted: <strong>{conc(item.concentration.mgPerMl)}</strong>
								<Badge tone={item.concentration.status === 'review' ? 'warning' : 'info'}
									>{ITEM_STATUS[item.concentration.status]}</Badge
								>
								{#if item.concentration.options.length > 1}
									<span class="hint"
										>labels state {item.concentration.options
											.map(
												(o) =>
													`${conc(o.mgPerMl)} (${plural(o.ndcs.length, 'NDC')}${o.computed ? ', computed' : ''})`
											)
											.join(', ')}</span
									>
								{/if}
								{#if item.concentration.notes.length}
									<ul class="notes">
										{#each item.concentration.notes as note, i (i)}<li>{note}</li>{/each}
									</ul>
								{/if}
							</div>
						{/if}
						{#if item.packages.length}
							<ul class="packages">
								{#each item.packages as pkg (pkg.packageId)}
									<li>
										<a class="mono" href={resolve('/formulary/ndc/[ndc]', { ndc: pkg.ndc })}
											>{formatNdc(pkg.ndc)}</a
										>
										<span><BrandedName text={pkg.title} /></span>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="hint">No current packages.</p>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="hint">No formulary items are linked.</p>
		{/if}
	</section>

	<section aria-labelledby="compounds-heading" class="detail-section">
		<h2 id="compounds-heading">
			Used in compounds <span class="count">{dosable.compoundList.length}</span>
		</h2>
		{#if dosable.compoundList.length}
			<ul class="compounds">
				{#each dosable.compoundList as compound (compound.id)}
					<li>
						<a href={resolve('/compounds/[id]', { id: compound.id })}>{compound.name}</a>
						{#if compound.status !== 'draft'}<Badge tone="success">Finalized</Badge>{/if}
						<span class="hint">
							{#each compound.lines as line, index}{index ? '; ' : ''}{line.role}: {pinText(
									line
								)}{/each}
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="hint">No compound uses this yet.</p>
		{/if}
	</section>
</main>

<style>
	main {
		--page-width: 860px;
	}
	section + section {
		margin-top: var(--space-4);
	}
	h2 {
		font-size: var(--text-sm);
		margin: 0 0 var(--space-3);
	}
	.count {
		color: #5c6777;
		font-weight: 400;
		font-size: 0.85rem;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.items > li:first-child {
		border-top: 0;
	}
	.items > li {
		padding: 0.7rem 0;
		border-top: 1px solid #e3e7ee;
	}
	.items > li.retired {
		opacity: 0.65;
	}
	.item-head {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		font-weight: 650;
	}
	.packages {
		margin: 0.35rem 0 0 1rem;
		display: grid;
		gap: 0.2rem;
		font-size: 0.88rem;
	}
	.packages li {
		display: flex;
		gap: 0.6rem;
	}
	.mono {
		font-family: ui-monospace, monospace;
		white-space: nowrap;
	}
	.compounds li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem;
		padding: 0.6rem 0;
		border-top: 1px solid #e3e7ee;
	}
	.compounds a {
		font-weight: 650;
	}
	.hint {
		color: #5c6777;
		font-size: 0.85rem;
	}
	.crosscheck {
		margin-top: 1rem;
	}
	.crosscheck h3 {
		font-size: 1rem;
		margin: 0 0 0.25rem;
	}
	.crosscheck table {
		border-collapse: collapse;
		font-size: 0.875rem;
	}
	.crosscheck th,
	.crosscheck td {
		text-align: left;
		padding: 0.2rem 0.75rem 0.2rem 0;
	}
	.conc-value {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		margin: 0;
		font-size: 1.15rem;
	}
	.item-conc {
		margin: 0.3rem 0 0 1rem;
		font-size: 0.88rem;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.4rem;
	}
	.notes {
		flex-basis: 100%;
		color: #8a5300;
		font-size: 0.8rem;
		list-style: disc;
		padding-left: 1.1rem;
	}
</style>
