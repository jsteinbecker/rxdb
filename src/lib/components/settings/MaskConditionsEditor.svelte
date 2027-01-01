<!--
@component
The condition rows of an import mask being drafted: property, operator and value per row.

Each row picks a package property from `MASK_FIELDS`; text properties take an operator and
text (dose forms suggested from `doseForms`), number properties a comparison and an amount in
the unit shown, and yes/no properties a choice. Rows can be added and removed, never below one.
Used by `ImportMaskRules` (settings) and `ItemImportMasks` (an item's page).

Usage:
```svelte
<MaskConditionsEditor bind:conditions {doseForms} />
```
-->
<script lang="ts" module>
      import type {MaskCondition, MaskField} from '#lib/formulary/import-masks.ts';

      /** A condition as typed: every value is text until it is parsed on save. */
	export type MaskDraft = { field: MaskField; op: string; value: string };

	export const blankDraft = (): MaskDraft => ({ field: 'doseForm', op: 'contains', value: '' });
	export const toDraft = (condition: MaskCondition): MaskDraft => ({
		field: condition.field,
		op: condition.op,
		value: String(condition.value)
	});
	/** A blank first row is replaced rather than kept beside the new one. */
	export const addDraft = (drafts: MaskDraft[], condition: MaskCondition): MaskDraft[] =>
		drafts.length === 1 && drafts[0].value.trim() === ''
			? [toDraft(condition)]
			: [...drafts, toDraft(condition)];
</script>

<script lang="ts">
	import { MASK_FIELDS, NUMBER_OPS, TEXT_OPS } from '#lib/formulary/import-masks.ts';

	interface Props {
		/** The rows being edited. Bindable. */
		conditions: MaskDraft[];
		/** Dose forms offered as suggestions for the dose form property. @default [] */
		doseForms?: string[];
		/** Heading over the rows. @default 'Skip a package when all of these hold' */
		legend?: string;
	}
	let {
		conditions = $bindable(),
		doseForms = [],
		legend = 'Skip a package when all of these hold'
	}: Props = $props();

	const listId = `mask-forms-${Math.random().toString(36).slice(2, 8)}`;
	const typeOf = (field: MaskField) => MASK_FIELDS.find((entry) => entry.field === field)!.type;

	function setField(draft: MaskDraft, field: MaskField) {
		draft.field = field;
		const type = typeOf(field);
		draft.op = type === 'number' ? 'gt' : type === 'boolean' ? 'is' : 'contains';
		draft.value = type === 'boolean' ? 'true' : '';
	}
</script>

<fieldset>
	<legend class="field-label">{legend}</legend>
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
					<span class="unit"
						>{MASK_FIELDS.find((entry) => entry.field === draft.field)?.unit ?? ''}</span
					>
				{:else}
					<input
						aria-label="Value"
						bind:value={draft.value}
						list={draft.field === 'doseForm' ? listId : undefined}
						placeholder={draft.field === 'container'
							? 'BAG'
							: draft.field === 'packaging'
								? 'PHARMACY BULK'
								: ''}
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
	<button class="link" type="button" onclick={() => conditions.push(blankDraft())}
		>+ Add condition</button
	>
	<datalist id={listId}>
		{#each doseForms as form (form)}<option value={form}></option>{/each}
	</datalist>
</fieldset>

<style>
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
	.unit {
		color: var(--color-ink-faint);
		font-size: var(--text-sm);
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
