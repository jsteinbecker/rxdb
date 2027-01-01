<!--
@component
`/settings/display`: how the formulary tree opens and expands.

Chooses how deep the tree starts expanded and whether only one node per level can be open.
Posts to `?/save`.
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import {enhance} from '$app/forms';
      import {untrack} from 'svelte';
      import {Button, Card} from '#lib/components/ui/index.ts';
      import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
      import type {ExpandDepth} from '#lib/formulary/settings.ts';

      let { data, form }: PageProps = $props();

	const initial = untrack(() => data);
	let expandDepth = $state<ExpandDepth>(initial.settings.expandDepth);
	let singleExpand = $state(initial.settings.singleExpand);
	$effect(() => {
		if (data === initial) return;
		expandDepth = data.settings.expandDepth;
		singleExpand = data.settings.singleExpand;
	});
	const dirty = $derived(
		expandDepth !== data.settings.expandDepth || singleExpand !== data.settings.singleExpand
	);
	let saving = $state(false);
	let saveError = $state<string | null>(null);

	const DEPTHS: [ExpandDepth, string, string][] = [
		['none', 'Everything collapsed', 'Only the top level shows.'],
		['first', 'First level expanded', 'The top level opens to show its children.'],
		['all', 'Everything expanded', 'Every branch is open, down to the packages.']
	];
</script>

<form
	method="POST"
	action="?/save"
	use:enhance={() => {
		saving = true;
		saveError = null;
		return async ({ result, update }) => {
			await update({ reset: false });
			saving = false;
			if (result.type === 'error') saveError = 'Settings could not be saved. Try again.';
		};
	}}
>
	<SettingsSection slug="display">
		<Card title="When the formulary opens">
			<fieldset>
				<legend class="visually-hidden">When the formulary opens</legend>
				{#each DEPTHS as [value, label, help] (value)}
					<label class="option">
						<input type="radio" name="expandDepth" {value} bind:group={expandDepth} />
						<span class="option-text">
							<span class="field-label">{label}</span>
							<span class="field-help">{help}</span>
						</span>
					</label>
				{/each}
			</fieldset>
		</Card>

		<Card title="Expanding">
			<label class="option">
				<input type="checkbox" name="singleExpand" bind:checked={singleExpand} />
				<span class="option-text">
					<span class="field-label">One open node per level</span>
					<span class="field-help">
						Opening a node closes the others beside it, and they fade slightly so the open branch
						stands out.
					</span>
				</span>
			</label>
		</Card>

		{#snippet footer()}
			{#if saveError}
				<p class="notice error" role="alert">{saveError}</p>
			{:else if form?.saved && !dirty}
				<p class="notice" role="status">Saved.</p>
			{/if}
			<Button variant="primary" disabled={saving || !dirty}
				>{saving ? 'Saving…' : 'Save changes'}</Button
			>
		{/snippet}
	</SettingsSection>
</form>

<style>
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
