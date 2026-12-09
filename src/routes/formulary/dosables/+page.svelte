<!--
@component
`/formulary/dosables`: the dosable components list.

Lists each drug + route the formulary's items can be given by; compound lines are chosen
from these. Each links to its page by slug (`/formulary/dosables/Ampicillin-IV`). Rows use the
shared `RowList` / `ListRow` pattern; the filter bar narrows by name, route and retired.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { Badge } from '#lib/components/ui/index.ts';
	import { RowList, ListRow } from '#lib/components/list/index.ts';
	import { resolve } from '$app/paths';

	let { data }: PageProps = $props();
	let query = $state('');
	let route = $state('');
	let showRetired = $state(false);

	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
	const routes = $derived([...new Set(data.dosables.map((d) => d.route))].sort());
	const shown = $derived.by(() => {
		const words = query.toLowerCase().split(/\s+/).filter(Boolean);
		return data.dosables.filter(
			(d) =>
				(showRetired || !d.retired) &&
				(!route || d.route === route) &&
				words.every((word) => d.label.toLowerCase().includes(word))
		);
	});
	const meta = (d: { items: number; compounds: number }) =>
		[plural(d.items, 'formulary item'), d.compounds ? plural(d.compounds, 'compound') : '']
			.filter(Boolean)
			.join(' · ');
	const retiredCount = $derived(data.dosables.filter((d) => d.retired).length);
</script>

<svelte:head>
	<title>Dosable components · RxDB</title>
</svelte:head>

<main>
	<PageHeader title="Dosable components">
		<p>
			{data.scope.name} · each drug and route the formulary's items can be given by. Compound lines are
			chosen from these.
		</p>
	</PageHeader>

	<div class="filters">
		<input
			type="search"
			placeholder="Filter by drug…"
			aria-label="Filter by drug"
			bind:value={query}
		/>
		<select bind:value={route} aria-label="Route">
			<option value="">All routes</option>
			{#each routes as r (r)}<option value={r}>{r}</option>{/each}
		</select>
		{#if retiredCount}
			<label class="toggle"
				><input type="checkbox" bind:checked={showRetired} /> Show {retiredCount} retired</label
			>
		{/if}
	</div>

	{#if shown.length}
		<p class="tally">{plural(shown.length, 'component')}</p>
		<RowList aria-label="Dosable components">
			{#each shown as dosable (dosable.id)}
				<ListRow
					href={resolve('/formulary/dosables/[id]', { id: dosable.slug })}
					title={dosable.label}
					meta={meta(dosable)}
					muted={dosable.retired}
				>
					{#snippet trailing()}
						{#if dosable.source === 'manual'}<Badge>Manual</Badge>{/if}
						{#if dosable.retired}<Badge tone="neutral">Retired</Badge>{/if}
					{/snippet}
				</ListRow>
			{/each}
		</RowList>
	{:else if data.dosables.length}
		<p class="empty">Nothing matches those filters.</p>
	{:else}
		<p class="empty">
			No dosable components yet. They're built from the formulary's product forms when the formulary
			is loaded.
		</p>
	{/if}
</main>

<style>
	main {
		--page-width: var(--page-form);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin: var(--space-6) 0 var(--space-2);
	}
	.filters input[type='search'],
	.filters select {
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
	}
	.filters input[type='search']:focus,
	.filters select:focus {
		outline: 2px solid var(--color-accent-soft);
		border-color: var(--color-accent);
	}
	.filters input[type='search'] {
		flex: 1;
		min-width: 12rem;
	}
	.toggle {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	.tally {
		margin: var(--space-4) 0 0;
		color: var(--color-ink-faint);
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.tally + :global(.row-list) {
		margin-top: var(--space-2);
	}
	.empty {
		margin-top: var(--space-6);
		color: var(--color-ink-muted);
	}
</style>
