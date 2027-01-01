<!--
@component
`/settings/naming`: the rules compounds are named by as their components are added.

Edits the name template, each active and diluent's pattern, the joiners between components and
between a combination product's ingredients, letter case and the untitled name in `TokenField`s (tokens as chips with click-to-insert or click-to-toggle
optional `*`, wide marked spaces), and the unit and diluent format: space before units, unit
case under UPPER/lower case, fractional amounts as decimals, mixed numbers or typeset
fractions (4.5, 4 1/2, 4½), added or final diluent volume, gram and microgram labels, and
common diluents as abbreviations (D5W, LR, NS or 0.9% NaCl). Shows a live preview of sample compounds. Saving renames every draft compound.
Posts to `?/saveNaming` (with `reset=true` to restore the defaults).
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import {enhance} from '$app/forms';
      import {untrack} from 'svelte';
      import {Button, Card} from '#lib/components/ui/index.ts';
      import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
      import TokenField from '#lib/components/settings/TokenField.svelte';
      import type {TokenOption} from '#lib/components/settings/token-field.ts';
      import {
            buildCompoundName,
            type CompoundNaming,
            DILUENT_STYLES,
            GRAM_LABELS,
            MICROGRAM_LABELS,
            NAME_CASES,
            NUMBER_STYLES,
            SALINE_LABELS,
            UNIT_CASES,
            UNIT_SPACINGS,
            VOLUME_SOURCES
      } from '#lib/compounds/compound-naming.ts';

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
	const NUMBER_LABELS: Record<string, string> = {
		decimal: 'Decimal (4.5 g)',
		mixed: 'Mixed number (4 1/2 g)',
		typeset: 'Mixed number, typeset fraction (4½ g)'
	};
	const SPACING_LABELS: Record<string, string> = { space: '40 mg', none: '40mg' };
	const UNIT_CASE_LABELS: Record<string, string> = {
		standard: 'Standard (AMOXICILLIN 50 mg/mL)',
		follow: 'Follow letter case (AMOXICILLIN 50 MG/ML)'
	};
	const VOLUME_LABELS: Record<string, string> = {
		added: 'Volume added',
		final: 'Final compound volume'
	};
	const DILUENT_LABELS: Record<string, string> = {
		name: 'Ingredient names (sodium chloride)',
		abbreviation: 'Abbreviations (NS, D5W, LR, SWFI)'
	};
	// Sample compounds the preview names with the rules as typed.
	const SAMPLES = [
		[
			{
				role: 'active',
				ingredients: ['vancomycin'],
				doseUnit: 'mg',
				dose: { n: 1250, d: 1 },
				conc: { n: 50, d: 1 },
				volume: { n: 25, d: 1 }
			},
			{
				role: 'diluent',
				ingredients: ['sodium chloride'],
				doseUnit: 'mg',
				dose: null,
				conc: { n: 9, d: 1 },
				volume: { n: 250, d: 1 }
			}
		],
		[
			{
				role: 'active',
				ingredients: ['piperacillin', 'tazobactam'],
				doseUnit: 'g',
				dose: { n: 9, d: 2 },
				conc: null,
				volume: { n: 20, d: 1 }
			},
			{
				role: 'diluent',
				ingredients: ['dextrose'],
				doseUnit: 'mg',
				dose: null,
				conc: { n: 50, d: 1 },
				volume: { n: 100, d: 1 }
			}
		],
		[
			{
				role: 'active',
				ingredients: ['piperacillin'],
				doseUnit: 'g',
				dose: { n: 4, d: 1 },
				conc: null,
				volume: { n: 20, d: 1 }
			},
			{
				role: 'active',
				ingredients: ['tazobactam'],
				doseUnit: 'g',
				dose: { n: 1, d: 2 },
				conc: null,
				volume: { n: 5, d: 1 }
			}
		],
		[
			{
				role: 'active',
				ingredients: ['fentanyl'],
				doseUnit: 'mcg',
				dose: { n: 1000, d: 1 },
				conc: { n: 50, d: 1 },
				volume: { n: 20, d: 1 }
			},
			{
				role: 'active',
				ingredients: ['bupivacaine'],
				doseUnit: 'mg',
				dose: { n: 125, d: 1 },
				conc: { n: 5, d: 2 },
				volume: { n: 50, d: 1 }
			}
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
	const SAMPLE_LABELS = [
		'Active with diluent',
		'Two actives',
		'Combination product',
		'Two single products',
		'No components yet'
	];
	// Final volume the preview uses: the sum of the sample's line volumes.
	const sampleTotal = (sample: (typeof SAMPLES)[number]) => {
		const sum = sample.reduce(
			(acc, line) => acc + (line.volume ? line.volume.n / line.volume.d : 0),
			0
		);
		return sum ? { n: sum, d: 1 } : null;
	};
	const previews = $derived(
		SAMPLES.map((sample) =>
			buildCompoundName(
				sample.map((line) => ({ ...line, ingredients: [...line.ingredients] })),
				naming,
				sampleTotal(sample)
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
				Compounds are named from their components as they are added. Click a token under a pattern,
				or type it as <code>{'{token}'}</code>, for values. Put <code>*</code> in front (<code
					>{'*{dose}'}</code
				>), or click a token that is already in the pattern, to make it optional: when it is empty
				it is left out along with the text joining it to the token before it. Saving renames every
				draft compound; saved compounds keep their names.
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
				<TokenField
					id="naming-template"
					name="template"
					bind:value={naming.template}
					tokens={NAME_TOKENS}
					spaces="all"
					maxlength={200}
					required
				/>
			</div>
			<div class="field">
				<label class="field-label" for="naming-active">Each active</label>
				<TokenField
					id="naming-active"
					name="active"
					bind:value={naming.active}
					tokens={ACTIVE_TOKENS}
					spaces="all"
					maxlength={200}
					required
				/>
			</div>
			<div class="field">
				<label class="field-label" for="naming-diluent">Each diluent</label>
				<TokenField
					id="naming-diluent"
					name="diluent"
					bind:value={naming.diluent}
					tokens={DILUENT_TOKENS}
					spaces="all"
					maxlength={200}
					required
				/>
			</div>
		</Card>

		<Card title="Formatting">
			<div class="pair">
				<div class="field">
					<label class="field-label" for="naming-joiner">Between components</label>
					<TokenField
						id="naming-joiner"
						name="joiner"
						bind:value={naming.joiner}
						spaces="all"
						maxlength={20}
					/>
				</div>
				<div class="field">
					<label class="field-label" for="naming-combo">Within a combination product</label>
					<TokenField
						id="naming-combo"
						name="comboJoiner"
						bind:value={naming.comboJoiner}
						spaces="all"
						maxlength={20}
					/>
				</div>
			</div>
			<div class="pair">
				<label class="field">
					<span class="field-label">Letter case</span>
					<select name="letterCase" bind:value={naming.letterCase}>
						{#each NAME_CASES as value (value)}<option {value}>{CASE_LABELS[value]}</option>{/each}
					</select>
				</label>
			</div>
			<div class="field">
				<label class="field-label" for="naming-untitled">Before any component is added</label>
				<TokenField
					id="naming-untitled"
					name="untitled"
					bind:value={naming.untitled}
					spaces="edges"
					maxlength={120}
					required
				/>
			</div>
		</Card>

		<Card title="Units and diluents">
			<div class="pair">
				<label class="field">
					<span class="field-label">Fractional amounts</span>
					<select name="numberStyle" bind:value={naming.numberStyle}>
						{#each NUMBER_STYLES as value (value)}<option {value}>{NUMBER_LABELS[value]}</option
							>{/each}
					</select>
				</label>
				<label class="field">
					<span class="field-label">Space before units</span>
					<select name="unitSpacing" bind:value={naming.unitSpacing}>
						{#each UNIT_SPACINGS as value (value)}<option {value}>{SPACING_LABELS[value]}</option
							>{/each}
					</select>
				</label>
				<label class="field">
					<span class="field-label">Unit case</span>
					<select name="unitCase" bind:value={naming.unitCase}>
						{#each UNIT_CASES as value (value)}<option {value}>{UNIT_CASE_LABELS[value]}</option
							>{/each}
					</select>
				</label>
				<label class="field">
					<span class="field-label">Gram</span>
					<select name="gramLabel" bind:value={naming.gramLabel}>
						{#each GRAM_LABELS as value (value)}<option {value}>{value}</option>{/each}
					</select>
				</label>
				<label class="field">
					<span class="field-label">Microgram</span>
					<select name="microgramLabel" bind:value={naming.microgramLabel}>
						{#each MICROGRAM_LABELS as value (value)}<option {value}>{value}</option>{/each}
					</select>
				</label>
				<label class="field">
					<span class="field-label">Diluent volume</span>
					<select name="volumeSource" bind:value={naming.volumeSource}>
						{#each VOLUME_SOURCES as value (value)}<option {value}>{VOLUME_LABELS[value]}</option
							>{/each}
					</select>
				</label>
				<label class="field">
					<span class="field-label">Common diluents</span>
					<select name="diluentStyle" bind:value={naming.diluentStyle}>
						{#each DILUENT_STYLES as value (value)}<option {value}>{DILUENT_LABELS[value]}</option
							>{/each}
					</select>
				</label>
				<label class="field">
					<span class="field-label">0.9% sodium chloride</span>
					<select
						name="salineLabel"
						bind:value={naming.salineLabel}
						disabled={naming.diluentStyle !== 'abbreviation'}
					>
						{#each SALINE_LABELS as value (value)}<option {value}>{value}</option>{/each}
					</select>
				</label>
			</div>
			{#if naming.diluentStyle !== 'abbreviation'}<input
					type="hidden"
					name="salineLabel"
					value={naming.salineLabel}
				/>{/if}
		</Card>

		{#snippet footer()}
			{#if form?.message}
				<p class="notice error" role="alert">{form.message}</p>
			{:else if form?.saved && !dirty}
				<p class="notice" role="status">Naming rules saved; drafts renamed.</p>
			{/if}
			<Button name="reset" value="true" formnovalidate>Restore defaults</Button>
			<Button variant="primary" disabled={saving || !dirty}
				>{saving ? 'Saving…' : 'Save naming rules'}</Button
			>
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
