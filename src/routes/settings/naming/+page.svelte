<!--
@component
`/settings/naming`: the rules compounds are named by as their components are added.

Edits the name template, each active and diluent's pattern, the joiner, letter case and the
untitled name, with a live preview of sample compounds. Saving renames every draft compound.
Posts to `?/saveNaming` (with `reset=true` to restore the defaults).
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { Button, Card } from '#lib/components/ui/index.ts';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { buildCompoundName, NAME_CASES, type CompoundNaming } from '#lib/compounds/compound-naming.ts';

	let { data, form }: PageProps = $props();

	const initial = untrack(() => data);
	let naming = $state<CompoundNaming>({ ...initial.settings.compoundNaming });
	$effect(() => {
		if (data === initial) return;
		naming = { ...data.settings.compoundNaming };
	});
	const dirty = $derived(JSON.stringify(naming) !== JSON.stringify(data.settings.compoundNaming));
	let saving = $state(false);

	const CASE_LABELS: Record<string, string> = {
		'as-is': 'As written',
		upper: 'UPPER CASE',
		lower: 'lower case',
		title: 'Title Case'
	};
	// Sample compounds the preview names with the rules as typed.
	const SAMPLES = [
		[
			{ role: 'active', ingredients: ['vancomycin'], doseUnit: 'mg', dose: { n: 1250, d: 1 }, conc: { n: 50, d: 1 }, volume: { n: 25, d: 1 } },
			{ role: 'diluent', ingredients: ['sodium chloride'], doseUnit: 'mg', dose: null, conc: null, volume: { n: 250, d: 1 } }
		],
		[
			{ role: 'active', ingredients: ['fentanyl'], doseUnit: 'mcg', dose: { n: 1000, d: 1 }, conc: { n: 50, d: 1 }, volume: { n: 20, d: 1 } },
			{ role: 'active', ingredients: ['bupivacaine'], doseUnit: 'mg', dose: { n: 125, d: 1 }, conc: { n: 5, d: 2 }, volume: { n: 50, d: 1 } }
		],
		[]
	] as const;
	const SAMPLE_LABELS = ['Active with diluent', 'Two actives', 'No components yet'];
	const previews = $derived(
		SAMPLES.map((sample) =>
			buildCompoundName(
				sample.map((line) => ({ ...line, ingredients: [...line.ingredients] })),
				naming
			)
		)
	);
</script>

<form
	method="POST"
	action="?/saveNaming"
	use:enhance={() => {
		saving = true;
		return async ({ update }) => {
			await update({ reset: false });
			saving = false;
		};
	}}
>
	<SettingsSection slug="naming">
		{#snippet description()}
			<p>
				Compounds are named from their components as they are added. Use <code>{'{tokens}'}</code>
				for values; text in <code>[brackets]</code> is left out when a token inside it is empty.
				Saving renames every draft compound; saved compounds keep their names.
			</p>
		{/snippet}

		<Card title="Preview">
			<dl class="previews">
				{#each previews as preview, index (index)}
					<dt>{SAMPLE_LABELS[index]}</dt>
					<dd>{preview}</dd>
				{/each}
			</dl>
		</Card>

		<Card title="Patterns">
			<label class="field">
				<span class="field-label">Name</span>
				<input name="template" bind:value={naming.template} maxlength="200" required />
				<span class="field-help">Tokens: <code>{'{actives}'}</code> <code>{'{diluents}'}</code> <code>{'{total}'}</code></span>
			</label>
			<label class="field">
				<span class="field-label">Each active</span>
				<input name="active" bind:value={naming.active} maxlength="200" required />
				<span class="field-help">Tokens: <code>{'{ingredient}'}</code> <code>{'{dose}'}</code> <code>{'{conc}'}</code> <code>{'{volume}'}</code></span>
			</label>
			<label class="field">
				<span class="field-label">Each diluent</span>
				<input name="diluent" bind:value={naming.diluent} maxlength="200" required />
				<span class="field-help">Tokens: <code>{'{ingredient}'}</code> <code>{'{conc}'}</code> <code>{'{volume}'}</code></span>
			</label>
		</Card>

		<Card title="Formatting">
			<div class="pair">
				<label class="field">
					<span class="field-label">Between components</span>
					<input name="joiner" bind:value={naming.joiner} maxlength="20" />
				</label>
				<label class="field">
					<span class="field-label">Letter case</span>
					<select name="letterCase" bind:value={naming.letterCase}>
						{#each NAME_CASES as value (value)}<option {value}>{CASE_LABELS[value]}</option>{/each}
					</select>
				</label>
			</div>
			<label class="field">
				<span class="field-label">Before any component is added</span>
				<input name="untitled" bind:value={naming.untitled} maxlength="120" required />
			</label>
		</Card>

		{#snippet footer()}
			{#if form?.message}
				<p class="notice error" role="alert">{form.message}</p>
			{:else if form?.saved && !dirty}
				<p class="notice" role="status">Naming rules saved; drafts renamed.</p>
			{/if}
			<Button name="reset" value="true" formnovalidate>Restore defaults</Button>
			<Button variant="primary" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save naming rules'}</Button>
		{/snippet}
	</SettingsSection>
</form>

<style>
	.previews {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--space-2) var(--space-4);
		margin: 0;
	}
	dt {
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	dd {
		margin: 0;
		font-weight: var(--weight-medium);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-4);
	}
	.pair .field {
		margin-top: 0;
	}
	@media (max-width: 560px) {
		.pair {
			grid-template-columns: 1fr;
		}
	}
</style>
