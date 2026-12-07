<!--
@component
`/compounds`: the formulary's compounds.

Lists the compounds, each linked by its slug, and creates new ones (`?/create`).
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { Badge } from '#lib/components/ui/index.ts';
	import { resolve } from '$app/paths';
	import { INJECTION_ROUTES } from '#lib/labels/reconstitution-terms.ts';

	let { data, form }: PageProps = $props();
	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
</script>

<svelte:head>
	<title>Compounds · RxDB</title>
</svelte:head>

<main>
	<PageHeader title="Compounds">
		<p>{data.scope.name}</p>
	</PageHeader>

	<form method="POST" action="?/create" class="new" use:enhance>
		<label class="route">
			Route
			<select name="route" required value={data.defaultRoute ?? ''}>
				<option value="" disabled>Choose…</option>
				{#each INJECTION_ROUTES as route (route)}<option value={route}>{route}</option>{/each}
			</select>
		</label>
		<button>+ Compound</button>
		<span class="hint">
			Named automatically from its components — rules in <a href={resolve('/settings')}>Settings</a
			>.
		</span>
	</form>
	{#if form?.message}<p class="notice" role="alert">{form.message}</p>{/if}

	{#if data.compounds.length}
		<ul class="list">
			{#each data.compounds as compound (compound.id)}
				<li>
					<a href={resolve('/compounds/[id]', { id: compound.slug })}>{compound.name}</a>
					<span class="count">{plural(compound.components, 'component')}</span>
					{#if compound.status !== 'draft'}<Badge tone="success" style="margin-left: auto">Finalized</Badge>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">
			No compounds yet. Start one above, then add components from
			<a href={resolve('/formulary')}>the formulary</a>.
		</p>
	{/if}
</main>

<style>
	main {
		--page-width: 760px;
	}
	.new {
		display: flex;
		gap: 0.5rem;
		margin: 1.5rem 0 0.5rem;
	}
	.new {
		align-items: center;
	}
	.route {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: #5c6777;
		font-size: 0.9rem;
	}
	.route select {
		padding: 0.45rem 0.5rem;
		border: 1px solid #c9d1dc;
		border-radius: 8px;
		font: inherit;
	}
	.hint {
		color: #5c6777;
		font-size: 0.85rem;
	}
	.new button {
		padding: 0.55rem 0.9rem;
		border: 0;
		border-radius: 8px;
		background: #3464a5;
		color: #fff;
		font: inherit;
		font-weight: 650;
		cursor: pointer;
	}
	.notice {
		color: #a3282a;
	}
	.list {
		margin: 1.25rem 0 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid #e3e7ee;
	}
	.list li {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
		padding: 0.7rem 0;
		border-bottom: 1px solid #e3e7ee;
	}
	.list a {
		font-weight: 650;
	}
	.count {
		color: #5c6777;
		font-size: 0.85rem;
	}
	.empty {
		margin-top: 1.5rem;
		color: #5c6777;
	}
</style>
