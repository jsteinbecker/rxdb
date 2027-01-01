<!--
@component
An item's import masks: rules that keep some of its packages off it, built from the packages it has.

Lists the masks acting on the item, its own (with any sibling items they also cover) and ones
for every item, each with an on/off switch; the item's own can be edited or removed. “Add
mask” opens a builder that offers the item's own dose forms, sizes (“40.5 g vial”), containers,
pack counts and ADD-Vantage packages as one-click conditions, each with how many packages it
matches, beside the full `MaskConditionsEditor`. While drafting it previews which linked
packages the mask would remove, and offers the item's related items (`related`) to apply it
to as well, such as the 2 g sibling of a 1 g vial. Posts to `?/saveMask`, `?/toggleMask` and
`?/deleteMask` on the item page, which unlink matching packages at once.

Usage:
```svelte
<ItemImportMasks itemId={id} masks={data.masks} packages={data.maskInputs} related={items} />
```
-->
<script lang="ts">
      import {enhance} from '$app/forms';
      import {Button} from '#lib/components/ui/index.ts';
      import {formatNdc} from '#lib/catalog/ndc.ts';
      import {
            describeMask,
            type ImportMask,
            type MaskInput,
            type MaskItem,
            maskSuggestions,
            matchingMask,
            parseImportMask
      } from '#lib/formulary/import-masks.ts';
      import MaskConditionsEditor, {
            addDraft,
            blankDraft,
            type MaskDraft,
            toDraft
      } from '#lib/components/settings/MaskConditionsEditor.svelte';

      interface Props {
		/** The item's formulary id. */
		itemId: string;
		/** Masks acting on this item: its own and every-item ones. */
		masks: ImportMask[];
		/** The item's linked packages, as masks read them. */
		packages: { ndc: string; input: MaskInput }[];
		/** Sibling items the mask can also apply to. @default [] */
		related?: MaskItem[];
		/** The result of the last mask action, or an error. @default null */
		result?: { message?: string; saved?: { name: string; unlinked: number } } | null;
	}
	let { itemId, masks, packages, related = [], result = null }: Props = $props();

	let open = $state(false);
	let editingId = $state<string | null>(null);
	let name = $state('');
	let conditions = $state<MaskDraft[]>([blankDraft()]);
	let alsoItems = $state<string[]>([]);
	let saving = $state(false);

	const suggestions = $derived(maskSuggestions(packages.map((pkg) => pkg.input)));
	const doseForms = $derived([...new Set(packages.flatMap((pkg) => pkg.input.doseForm ?? []))]);
	const own = (mask: ImportMask) => mask.items.some((item) => item.id === itemId);

	const draftItems = $derived(related.filter((item) => alsoItems.includes(item.id)));
	const draft = $derived(
		parseImportMask({
			id: editingId ?? 'draft',
			name: name || 'draft',
			conditions,
			items: draftItems
		})
	);
	const caught = $derived(
		draft && conditions.every((row) => row.value.trim() !== '')
			? packages.filter((pkg) => matchingMask(pkg.input, [draft]))
			: []
	);
	const payload = $derived(
		JSON.stringify({
			id: editingId ?? crypto.randomUUID(),
			name,
			enabled: masks.find((mask) => mask.id === editingId)?.enabled ?? true,
			conditions,
			items: draftItems
		})
	);
	const complete = $derived(
		name.trim() !== '' && conditions.every((row) => row.value.trim() !== '')
	);

	function start() {
		editingId = null;
		name = '';
		conditions = [blankDraft()];
		alsoItems = [];
		open = true;
	}
	function edit(mask: ImportMask) {
		editingId = mask.id;
		name = mask.name;
		conditions = mask.conditions.map(toDraft);
		alsoItems = mask.items.map((item) => item.id).filter((id) => id !== itemId);
		open = true;
	}
	function pick(suggestion: (typeof suggestions)[number]) {
		conditions = addDraft(conditions, suggestion.condition);
		if (!name.trim()) name = `No ${suggestion.label}`;
	}
</script>

{#if result?.saved}
	<p class="notice" role="status">
		Saved “{result.saved.name}”.
		{result.saved.unlinked
			? `${result.saved.unlinked} package${result.saved.unlinked === 1 ? '' : 's'} removed.`
			: 'No linked packages matched.'}
	</p>
{:else if result?.message}
	<p class="notice error" role="alert">{result.message}</p>
{/if}

{#if masks.length}
	<ul class="masks">
		{#each masks as mask (mask.id)}
			<li class:off={!mask.enabled}>
				<div class="text">
					<span class="name">{mask.name}</span>
					<span class="rule">{describeMask(mask)}</span>
					<span class="rule">
						{#if !own(mask)}
							Every item · <a href="/settings/masks">edit in Settings</a>
						{:else if mask.items.length > 1}
							Also on {mask.items
								.filter((item) => item.id !== itemId)
								.map((item) => item.name)
								.join(', ')}
						{/if}
					</span>
				</div>
				<form
					method="POST"
					action="?/toggleMask"
					use:enhance={() =>
						async ({ update }) =>
							update({ reset: false })}
				>
					<input type="hidden" name="id" value={mask.id} />
					<input type="hidden" name="enabled" value={String(!mask.enabled)} />
					<button
						class="link"
						title={mask.enabled ? 'Stop applying this mask' : 'Apply this mask again'}
					>
						{mask.enabled ? 'On' : 'Off'}
					</button>
				</form>
				{#if own(mask)}
					<button class="link" type="button" onclick={() => edit(mask)}>Edit</button>
					<form method="POST" action="?/deleteMask" use:enhance>
						<input type="hidden" name="id" value={mask.id} />
						<button
							class="icon"
							aria-label="Remove mask {mask.name}"
							title="Remove mask. Its packages come back on the next refresh.">×</button
						>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
{:else if !open}
	<p class="empty">Every eligible package of this item is linked. Add a mask to keep some out.</p>
{/if}

{#if !open}
	<Button type="button" size="sm" onclick={start}>Add mask</Button>
{:else}
	<form
		class="builder"
		method="POST"
		action="?/saveMask"
		use:enhance={() => {
			saving = true;
			return async ({ result: outcome, update }) => {
				saving = false;
				await update({ reset: false });
				if (outcome.type === 'success') open = false;
			};
		}}
	>
		<input type="hidden" name="mask" value={payload} />

		{#if suggestions.length}
			<div class="suggest">
				<span class="field-label">From this item’s packages</span>
				<div class="chips">
					{#each suggestions as suggestion (JSON.stringify(suggestion.condition))}
						<button type="button" class="chip" onclick={() => pick(suggestion)}>
							{suggestion.label} <span class="n">{suggestion.count}</span>
						</button>
					{/each}
				</div>
			</div>
		{/if}

		<MaskConditionsEditor bind:conditions {doseForms} />

		<label class="field">
			<span class="field-label">Name</span>
			<input bind:value={name} maxlength="80" placeholder="No 40.5 g bulk vials" required />
		</label>

		{#if related.length}
			<fieldset class="also">
				<legend class="field-label">Also apply to</legend>
				{#each related as item (item.id)}
					<label><input type="checkbox" value={item.id} bind:group={alsoItems} /> {item.name}</label
					>
				{/each}
			</fieldset>
		{/if}

		<div class="preview" aria-live="polite">
			{#if caught.length}
				Removes {caught.length} of {packages.length} linked package{packages.length === 1
					? ''
					: 's'}:
				{caught.map((pkg) => formatNdc(pkg.ndc)).join(', ')}
			{:else if complete}
				Matches none of this item’s linked packages; it will keep future ones out.
			{/if}
		</div>

		<div class="actions">
			<button class="link" type="button" onclick={() => (open = false)}>Cancel</button>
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
	.empty,
	.preview {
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
	.suggest {
		display: grid;
		gap: var(--space-2);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.chip {
		border: 1px solid var(--color-border);
		border-radius: 999px;
		background: none;
		padding: 2px var(--space-3);
		cursor: pointer;
		font-size: var(--text-sm);
	}
	.chip .n {
		color: var(--color-ink-faint);
	}
	.also {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-1);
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
