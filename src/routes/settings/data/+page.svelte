<!--
@component
`/settings/data`: the database's size and clearing the formulary.

Shows `DatabaseSize` (live) and a danger zone that clears every loaded item, catalog data,
history and setting after the formulary's name is typed. Posts to `?/clear`.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { Button, Card } from '#lib/components/ui/index.ts';
	import DatabaseSize from '#lib/components/DatabaseSize.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

	let { data, form }: PageProps = $props();

	let clearOpen = $state(false);
	let confirmName = $state('');
	let clearing = $state(false);
	let clearError = $state<string | null>(null);

	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
</script>

<SettingsSection slug="data">
	<DatabaseSize />

		<Card title="Danger zone" tone="danger">
			<div class="row between">
				<div>
					<strong>Clear formulary</strong>
					<p class="hint">
						Deletes everything saved — all {plural(data.itemCount, 'loaded item')}, catalog data, history,
						and settings. This cannot be undone.
					</p>
				</div>
				{#if !clearOpen}
					<Button
						type="button"
						variant="danger"
						onclick={() => (clearOpen = true)}>Clear formulary…</Button
					>
				{/if}
			</div>

			{#if form && 'cleared' in form && form.cleared}
				<p class="notice" role="status">
					Formulary cleared · {plural(form.cleared.itemsRemoved, 'item')} removed, {plural(
						form.cleared.packagesUnlinked,
						'package'
					)} unlinked.
				</p>
			{/if}

			{#if clearOpen}
				<form
					class="confirm"
					method="POST"
					action="?/clear"
					use:enhance={() => {
						clearing = true;
						clearError = null;
						return async ({ result, update }) => {
							await update();
							clearing = false;
							if (result.type === 'error')
								clearError = 'The formulary could not be cleared. Try again.';
							if (result.type === 'success') {
								clearOpen = false;
								confirmName = '';
							}
						};
					}}
				>
					<label class="field">
						<span class="field-label">
							This cannot be undone from here. Type <strong>{data.scope.name}</strong> to confirm.
						</span>
						<input name="confirmName" bind:value={confirmName} autocomplete="off" />
					</label>
					{#if clearError || (form && 'message' in form && form.message)}
						<p class="notice error" role="alert">{clearError ?? (form && 'message' in form ? form.message : '')}</p>
					{/if}
					<div class="row">
						<Button
							variant="danger-solid"
							disabled={clearing || confirmName.trim() !== data.scope.name}
							>{clearing ? 'Clearing…' : 'Clear formulary'}</Button
						>
						<Button
							type="button"
							variant="ghost"
							onclick={() => {
								clearOpen = false;
								confirmName = '';
							}}>Cancel</Button
						>
					</div>
				</form>
			{/if}
		</Card>
</SettingsSection>

<style>
	.row {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		flex-wrap: wrap;
	}
	.row.between {
		justify-content: space-between;
		flex-wrap: nowrap;
		gap: var(--space-4);
	}
	.row.between .hint {
		margin: var(--space-1) 0 0;
	}
	.confirm {
		display: grid;
		gap: var(--space-3);
		margin-top: var(--space-4);
		border-top: 1px solid var(--color-danger-border);
		padding-top: var(--space-4);
	}
	.notice {
		margin-top: var(--space-3);
	}
	@media (max-width: 640px) {
		.row.between {
			flex-wrap: wrap;
		}
	}
</style>
