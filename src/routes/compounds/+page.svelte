<!--
@component
`/compounds`: the formulary's compounds.

Lists the compounds as shared `RowList` / `ListRow` rows, each linked by its slug, and
creates new ones (`?/create`).
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import {enhance} from '$app/forms';
      import PageHeader from '#lib/components/PageHeader.svelte';
      import {Badge, Button} from '#lib/components/ui/index.ts';
      import {ListRow, RowList} from '#lib/components/list/index.ts';
      import {resolve} from '$app/paths';
      import {INJECTION_ROUTES} from '#lib/labels/reconstitution-terms.ts';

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
		<Button variant="primary">+ Compound</Button>
		<span class="hint">
			Named automatically from its components — rules in <a href={resolve('/settings/naming')}
				>Settings</a
			>.
		</span>
	</form>
	{#if form?.message}<p class="notice" role="alert">{form.message}</p>{/if}

	{#if data.compounds.length}
		<RowList aria-label="Compounds">
			{#each data.compounds as compound (compound.id)}
				<ListRow
					href={resolve('/compounds/[id]', { id: compound.slug })}
					title={compound.name}
					meta={plural(compound.components, 'component')}
				>
					{#snippet trailing()}
						{#if compound.status === 'draft'}<Badge tone="neutral">Draft</Badge>{:else}<Badge
								tone="success">Finalized</Badge
							>{/if}
					{/snippet}
				</ListRow>
			{/each}
		</RowList>
	{:else}
		<p class="empty">
			No compounds yet. Start one above, then add components from
			<a href={resolve('/formulary')}>the formulary</a>.
		</p>
	{/if}
</main>

<style>
	main {
		--page-width: var(--page-form);
	}
	.new {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		margin: var(--space-6) 0 var(--space-2);
	}
	.route {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	.route select {
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		font: inherit;
	}
	.hint {
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	.notice {
		color: var(--color-danger-ink);
	}
	.empty {
		margin-top: var(--space-6);
		color: var(--color-ink-muted);
	}
</style>
