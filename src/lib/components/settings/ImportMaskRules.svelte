<!--
@component
Settings editor for import masks: rules that keep matching packages out when a product is loaded.

Lists each mask with its conditions in words, an on/off switch, Edit and remove. “Add mask”
opens a builder (`MaskConditionsEditor`) where each condition picks a package property, an
operator and a value; a mask matches only when all its conditions hold. Each mask shows the
items it is limited to, linked, or “Every item”. Masks added here apply to every item; ones
limited to items are made on those items' pages, and editing one here keeps its items. Posts JSON to `?/saveMask`, and to
`?/toggleMask` and `?/deleteMask`.

Usage:
```svelte
<ImportMaskRules masks={data.settings.importMasks} doseForms={['Injection, Solution']} />
```
-->
<script lang="ts">
      import {enhance} from '$app/forms';
      import {Button} from '#lib/components/ui/index.ts';
      import {describeMask, type ImportMask} from '#lib/formulary/import-masks.ts';
      import MaskConditionsEditor, {blankDraft, type MaskDraft, toDraft} from './MaskConditionsEditor.svelte';

      interface Props {
		/** The saved masks, in order. */
		masks: ImportMask[];
		/** Dose forms across the formulary, offered as suggestions for the dose form field. */
		doseForms: string[];
		/** An error from the last save, toggle or delete. @default null */
		message?: string | null;
	}
	let { masks, doseForms, message = null }: Props = $props();

	let formOpen = $state(false);
	let editingId = $state<string | null>(null);
	let name = $state('');
	let conditions = $state<MaskDraft[]>([blankDraft()]);
	let saving = $state(false);
	/** Items the mask being edited applies to, kept as they are on save. */
	let editingItems = $state<ImportMask['items']>([]);

	function edit(mask: ImportMask) {
		editingId = mask.id;
		name = mask.name;
		conditions = mask.conditions.map(toDraft);
		editingItems = mask.items;
		formOpen = true;
	}
	function reset() {
		editingId = null;
		name = '';
		conditions = [blankDraft()];
		editingItems = [];
		formOpen = false;
	}

	const payload = $derived(
		JSON.stringify({
			id: editingId ?? crypto.randomUUID(),
			name,
			enabled: masks.find((mask) => mask.id === editingId)?.enabled ?? true,
			conditions,
			items: editingItems
		})
	);
	const complete = $derived(
		name.trim() !== '' &&
			conditions.length > 0 &&
			conditions.every((draft) => draft.value.trim() !== '')
	);
</script>

{#if masks.length}
	<ul class="masks">
		{#each masks as mask (mask.id)}
			<li class:off={!mask.enabled}>
				<div class="text">
					<span class="name">{mask.name}</span>
					<span class="rule">{describeMask(mask)}</span>
					<span class="rule">
						{#if mask.items.length}
							Only on
							{#each mask.items as item, index (item.id)}{index ? ', ' : ''}<a
									href="/formulary/items/{item.id}">{item.name}</a
								>{/each}
						{:else}
							Every item
						{/if}
					</span>
				</div>
				<form method="POST" action="?/toggleMask" use:enhance>
					<input type="hidden" name="id" value={mask.id} />
					<input type="hidden" name="enabled" value={String(!mask.enabled)} />
					<button
						class="link"
						title={mask.enabled ? 'Stop applying this mask' : 'Apply this mask again'}
					>
						{mask.enabled ? 'On' : 'Off'}
					</button>
				</form>
				<button class="link" type="button" onclick={() => edit(mask)}>Edit</button>
				<form
					method="POST"
					action="?/deleteMask"
					use:enhance={() =>
						async ({ update }) => {
							if (editingId === mask.id) reset();
							await update();
						}}
				>
					<input type="hidden" name="id" value={mask.id} />
					<button class="icon" aria-label="Remove mask {mask.name}" title="Remove mask">×</button>
				</form>
			</li>
		{/each}
	</ul>
{:else}
	<p class="empty">No masks yet. Every eligible package of a product is linked when it is added.</p>
{/if}

{#if message}<p class="notice error" role="alert">{message}</p>{/if}

{#if !formOpen}
	<Button type="button" onclick={() => (formOpen = true)}>Add mask</Button>
{:else}
	<form
		class="builder"
		method="POST"
		action="?/saveMask"
		use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				saving = false;
				await update({ reset: false });
				if (result.type === 'success') reset();
			};
		}}
	>
		<input type="hidden" name="mask" value={payload} />
		<label class="field">
			<span class="field-label">Name</span>
			<input bind:value={name} maxlength="80" placeholder="Large-volume bags" required />
			<span class="field-help">Shown as the reason a package was skipped.</span>
		</label>

		<MaskConditionsEditor bind:conditions {doseForms} />

		<div class="actions">
			<button class="link" type="button" onclick={reset}>Cancel</button>
			<Button variant="primary" disabled={saving || !complete}>
				{saving ? 'Saving…' : editingId ? 'Save mask' : 'Add mask'}
			</Button>
		</div>
	</form>
{/if}

<style>
	.masks {
		list-style: none;
		margin: 0 0 var(--space-3);
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}
	.masks li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md, 6px);
	}
	.masks li.off .text {
		opacity: 0.5;
	}
	.text {
		flex: 1;
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.name {
		font-weight: var(--weight-bold);
	}
	.rule,
	.empty {
		color: var(--color-ink-faint);
		font-size: var(--text-sm);
	}
	.builder {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md, 6px);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-3);
	}
	button.link {
		background: none;
		border: 0;
		padding: 0;
		color: var(--color-accent, inherit);
		cursor: pointer;
	}
	button.icon {
		background: none;
		border: 0;
		font-size: 1.1rem;
		cursor: pointer;
		color: var(--color-ink-faint);
	}
</style>
