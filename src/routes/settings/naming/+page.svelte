<!--
@component
`/settings/naming`: the rules compounds are named by as their components are added.

Edits the name template, each active and diluent's pattern, the joiner, letter case and the
untitled name in `TokenField`s (tokens as chips with click-to-insert or click-to-toggle
optional `*`, wide marked spaces), with a live preview of sample compounds. Saving renames every draft compound.
Posts to `?/saveNaming` (with `reset=true` to restore the defaults).
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { Button, Card } from '#lib/components/ui/index.ts';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import TokenField from '#lib/components/settings/TokenField.svelte';
	import type { TokenOption } from '#lib/components/settings/token-field.ts';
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
	const NAME_TOKENS: TokenOption[] = [
		{ name: 'actives', description: 'Every active, each written with the active pattern' },
		{ name: 'diluents', description: 'Every diluent, each written with the diluent pattern' },
		{ name: 'total', description: 'Total volume of the compound' }
	];
	const ACTIVE_TOKENS: TokenOption[] = [
		{ name: 'ingredient', description: 'Ingredient names of the package' },
		{ name: 'dose', description: 'Dose with its unit, e.g. 1250 mg' },
		{ name: 'conc', description: 'Concentration, e.g. 50 mg/mL' },
		{ name: 'volume', description: 'Volume in mL' }
	];
	const DILUENT_TOKENS = ACTIVE_TOKENS.filter((token) => token.name !== 'dose');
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
				Compounds are named from their components as they are added. Click a token under a pattern, or type it
				as <code>{'{token}'}</code>, for values. Put <code>*</code> in front (<code>{'*{dose}'}</code>), or click a token
				that is already in the pattern, to make it optional: when it is empty it is left out along with the text
				joining it to the token before it.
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
			<div class="field">
				<label class="field-label" for="naming-template">Name</label>
				<TokenField id="naming-template" name="template" bind:value={naming.template} tokens={NAME_TOKENS} spaces="all" maxlength={200} required />
			</div>
			<div class="field">
				<label class="field-label" for="naming-active">Each active</label>
				<TokenField id="naming-active" name="active" bind:value={naming.active} tokens={ACTIVE_TOKENS} spaces="all" maxlength={200} required />
			</div>
			<div class="field">
				<label class="field-label" for="naming-diluent">Each diluent</label>
				<TokenField id="naming-diluent" name="diluent" bind:value={naming.diluent} tokens={DILUENT_TOKENS} spaces="all" maxlength={200} required />
			</div>
		</Card>

		<Card title="Formatting">
			<div class="pair">
				<div class="field">
					<label class="field-label" for="naming-joiner">Between components</label>
					<TokenField id="naming-joiner" name="joiner" bind:value={naming.joiner} spaces="all" maxlength={20} />
				</div>
				<label class="field">
					<span class="field-label">Letter case</span>
					<select name="letterCase" bind:value={naming.letterCase}>
						{#each NAME_CASES as value (value)}<option {value}>{CASE_LABELS[value]}</option>{/each}
					</select>
				</label>
			</div>
			<div class="field">
				<label class="field-label" for="naming-untitled">Before any component is added</label>
				<TokenField id="naming-untitled" name="untitled" bind:value={naming.untitled} spaces="edges" maxlength={120} required />
			</div>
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
