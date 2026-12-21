<!--
@component
Settings editor for import masks: rules that keep matching packages out when a product is loaded.

Lists each mask with its conditions in words, an on/off switch, Edit and remove. “Add mask”
opens a builder where each condition picks a package property (dose form, container, packaging
text, labeler, container volume or mass, units per container, containers per package,
multi-dose), an operator and a value; a mask matches only when all its conditions hold. Text
fields suggest the formulary's own dose forms. Posts JSON to `?/saveMask`, and to
`?/toggleMask` and `?/deleteMask`.

Usage:
```svelte
<ImportMaskRules masks={data.settings.importMasks} doseForms={['Injection, Solution']} />
```
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button } from '#lib/components/ui/index.ts';
	import {
		describeMask,
		MASK_FIELDS,
		NUMBER_OPS,
		TEXT_OPS,
		type ImportMask,
		type MaskField
	} from '#lib/formulary/import-masks.ts';

	type Draft = { field: MaskField; op: string; value: string };

	interface Props {
		/** The saved masks, in order. */
		masks: ImportMask[];
		/** Dose forms across the formulary, offered as suggestions for the dose form field. */
		doseForms: string[];
		/** An error from the last save, toggle or delete. @default null */
		message?: string | null;
	}
	let { masks, doseForms, message = null }: Props = $props();

	const typeOf = (field: MaskField) => MASK_FIELDS.find((entry) => entry.field === field)!.type;
	const defaultOp = (field: MaskField) =>
		typeOf(field) === 'number' ? 'gt' : typeOf(field) === 'boolean' ? 'is' : 'contains';
	const blank = (): Draft => ({ field: 'doseForm', op: 'contains', value: '' });

	let formOpen = $state(false);
	let editingId = $state<string | null>(null);
	let name = $state('');
	let conditions = $state<Draft[]>([blank()]);
	let saving = $state(false);

	function edit(mask: ImportMask) {
		editingId = mask.id;
		name = mask.name;
		conditions = mask.conditions.map((condition) => ({
			field: condition.field,
			op: condition.op,
			value: String(condition.value)
		}));
		formOpen = true;
	}
	function reset() {
		editingId = null;
		name = '';
		conditions = [blank()];
		formOpen = false;
	}
	function setField(draft: Draft, field: MaskField) {
		draft.field = field;
		draft.op = defaultOp(field);
		draft.value = typeOf(field) === 'boolean' ? 'true' : '';
	}

	const payload = $derived(
		JSON.stringify({
			id: editingId ?? crypto.randomUUID(),
			name,
			enabled: masks.find((mask) => mask.id === editingId)?.enabled ?? true,
			conditions
		})
	);
	const complete = $derived(
		name.trim() !== '' && conditions.length > 0 && conditions.every((draft) => draft.value.trim() !== '')
	);
</script>

{#if masks.length}
	<ul class="masks">
		{#each masks as mask (mask.id)}
			<li class:off={!mask.enabled}>
				<div class="text">
					<span class="name">{mask.name}</span>
					<span class="rule">{describeMask(mask)}</span>
				</div>
				<form method="POST" action="?/toggleMask" use:enhance>
					<input type="hidden" name="id" value={mask.id} />
					<input type="hidden" name="enabled" value={String(!mask.enabled)} />
					<button class="link" title={mask.enabled ? 'Stop applying this mask' : 'Apply this mask again'}>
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

		<fieldset>
			<legend class="field-label">Skip a package when all of these hold</legend>
			{#each conditions as draft, index (index)}
				{@const type = typeOf(draft.field)}
				<div class="condition">
					<select
						aria-label="Property"
						value={draft.field}
						onchange={(event) => setField(draft, event.currentTarget.value as MaskField)}
					>
						{#each MASK_FIELDS as option (option.field)}
							<option value={option.field}>{option.label}</option>
						{/each}
					</select>
					{#if type === 'boolean'}
						<select aria-label="Value" bind:value={draft.value}>
							<option value="true">is yes</option>
							<option value="false">is no</option>
						</select>
					{:else}
						<select aria-label="Operator" bind:value={draft.op}>
							{#each type === 'number' ? NUMBER_OPS : TEXT_OPS as option (option.op)}
								<option value={option.op}>{option.label}</option>
							{/each}
						</select>
						{#if type === 'number'}
							<input aria-label="Value" type="number" min="0" step="any" bind:value={draft.value} />
							<span class="unit">{MASK_FIELDS.find((entry) => entry.field === draft.field)?.unit ?? ''}</span>
						{:else}
							<input
								aria-label="Value"
								bind:value={draft.value}
								list={draft.field === 'doseForm' ? 'mask-dose-forms' : undefined}
								placeholder={draft.field === 'container' ? 'BAG' : draft.field === 'packaging' ? 'PHARMACY BULK' : ''}
							/>
						{/if}
					{/if}
					<button
						class="icon"
						type="button"
						aria-label="Remove condition"
						disabled={conditions.length === 1}
						onclick={() => conditions.splice(index, 1)}>×</button
					>
				</div>
			{/each}
			<button class="link" type="button" onclick={() => conditions.push(blank())}>+ Add condition</button>
		</fieldset>
		<datalist id="mask-dose-forms">
			{#each doseForms as form (form)}<option value={form}></option>{/each}
		</datalist>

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
	.empty,
	.unit {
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
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}
	.condition {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.condition input[type='number'] {
		width: 7rem;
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
