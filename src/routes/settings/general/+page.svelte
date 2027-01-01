<!--
@component
`/settings/general`: the formulary's name and everyday preferences.

Edits the formulary name, whether removing a loaded item asks first, and whether imprint
strings on a pill face share one text size. Posts to `?/save`.
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import {enhance} from '$app/forms';
      import {untrack} from 'svelte';
      import {Button, Card} from '#lib/components/ui/index.ts';
      import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

      let { data, form }: PageProps = $props();

	// Editable copies, re-synced from the server after each save.
	const initial = untrack(() => data);
	let name = $state(initial.scope.name);
	let confirmRemove = $state(initial.settings.confirmRemove);
	let uniformImprintSize = $state(initial.settings.uniformImprintSize);
	$effect(() => {
		if (data === initial) return;
		name = data.scope.name;
		confirmRemove = data.settings.confirmRemove;
		uniformImprintSize = data.settings.uniformImprintSize;
	});
	const dirty = $derived(
		name.trim() !== data.scope.name ||
			confirmRemove !== data.settings.confirmRemove ||
			uniformImprintSize !== data.settings.uniformImprintSize
	);

	let saving = $state(false);
	let saveError = $state<string | null>(null);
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
	<SettingsSection slug="general">
		<Card title="Formulary">
			<label class="field">
				<span class="field-label">Formulary name</span>
				<input name="name" bind:value={name} maxlength="120" required />
				<span class="field-help">Shown in the page headers and asked for before clearing data.</span
				>
			</label>
		</Card>

		<Card title="Behaviour">
			<label class="option">
				<input type="checkbox" name="confirmRemove" bind:checked={confirmRemove} />
				<span class="option-text">
					<span class="field-label">Ask before removing a loaded item</span>
					<span class="field-help">On the Loaded items page.</span>
				</span>
			</label>
			<label class="option">
				<input type="checkbox" name="uniformImprintSize" bind:checked={uniformImprintSize} />
				<span class="option-text">
					<span class="field-label">One text size per pill face</span>
					<span class="field-help">
						Imprint strings on a face share the smallest size any of them fits. Strings the ILN
						marks small, large or fill keep their own size.
					</span>
				</span>
			</label>
		</Card>

		{#snippet footer()}
			{#if saveError}
				<p class="notice error" role="alert">{saveError}</p>
			{:else if form?.message}
				<p class="notice error" role="alert">{form.message}</p>
			{:else if form?.saved && !dirty}
				<p class="notice" role="status">Saved.</p>
			{/if}
			<Button variant="primary" disabled={saving || !dirty}
				>{saving ? 'Saving…' : 'Save changes'}</Button
			>
		{/snippet}
	</SettingsSection>
</form>
