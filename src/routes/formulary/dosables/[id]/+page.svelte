<!--
@component
`/formulary/dosables/[id]`: one dosable component.

`[id]` is the drug + route slug (`Ampicillin-IV`); a legacy UUID or another casing
redirects to it.

Shows its ingredients, route and formulary items (smallest vial first, each with its label
concentrations as counted chips and its NDCs folded away, grouped by labeler), and sets the standard and alternative
items (`?/setStandard`, `?/clearStandard`, `?/setAlternative`, `?/clearAlternative`).

The strength display setting (`?/setStrengthStyle`) sets how strengths show in the name of
every item under this drug and route (percent, ratio, as stored, or the formulary's rules),
and lists the items that keep their own override.

For a combination, "Combination dosing" lists each product (SCD concept) under it with its
dosing measure, the sum of ingredients or one ingredient, set through `?/setDosingMeasure`
and `?/clearDosingMeasure` (each form posts one of the product's NDCs).

The dilution cross-check table shows diluent per gram after rounding reconciliation: when
sibling vials print ratios that only rounding separates (3.4 and 3.3 mL/g), it shows the one
reconciled ratio (3.35 mL/g), marked ≈, with the printed ones on hover. Repeated per-NDC
values are collapsed into distinct values with counts, and rows whose labels disagree carry
an inline warning marker.
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import {DetailGrid, DetailHeader, DetailSection, StatStrip} from '#lib/components/detail/index.ts';
      import {Badge, Button} from '#lib/components/ui/index.ts';
      import {enhance} from '$app/forms';
      import BrandedName from '#lib/components/BrandedName.svelte';
      import DosingMeasureForm from '#lib/components/DosingMeasureForm.svelte';
      import {resolve} from '$app/paths';
      import {formatNdc} from '#lib/catalog/ndc.ts';
      import {byLabeler, byStrength, tally} from '#lib/dosables/detail-view.ts';
      import {ITEM_STRENGTH_STYLES} from '#lib/medication/strength-style.ts';

      let { data, form }: PageProps = $props();
	const dosable = $derived(data.dosable);
	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
	const ndcCount = $derived(
		dosable.formularyItems.reduce((sum, item) => sum + item.packages.length, 0)
	);
	const pinText = (line: {
		pinnedItem: string | null;
		ndcSubset: number | null;
		reason: string | null;
	}) =>
		!line.pinnedItem
			? 'any item'
			: line.ndcSubset
				? `${line.pinnedItem}, ${plural(line.ndcSubset, 'NDC')}${line.reason ? ` (${line.reason})` : ''}`
				: `only ${line.pinnedItem}`;
	const conc = (value: number | null) =>
		value === null ? '—' : `${Number(value.toPrecision(4))} mg/mL`;
	const ITEM_STATUS: Record<string, string> = {
		agreed: 'All labels agree',
		majority: 'Most labels',
		standardized: 'Set to the standard',
		differs: 'Differs from the standard',
		review: 'Needs review'
	};
	const CROSS_VERDICT: Record<string, string> = {
		consistent: 'One concentration across sizes',
		proportional: 'Same concentration, value not stated',
		'size-dependent': 'Differs by vial size',
		conflict: 'Labels contradict each other',
		insufficient: 'Not enough to compare'
	};
	/** Live items by vial strength, smallest first; unlinked ones after. */
	const sortedItems = $derived([
		...byStrength(dosable.formularyItems.filter((item) => !item.retired)),
		...byStrength(dosable.formularyItems.filter((item) => item.retired))
	]);
	/** Why a cross-check row disagrees with itself, for its inline warning. */
	const rowFlags = (
		item: { internalConflict: boolean; ratios: unknown[] },
		displacementValues: number
	) => [
		...(item.internalConflict ? [`labels give ${item.ratios.length} diluent volumes`] : []),
		...(displacementValues > 1
			? [`labels imply ${displacementValues} different displacements`]
			: [])
	];
	/** An item's label concentrations, most NDCs first, with the chosen one marked. */
	const concOptions = (c: {
		mgPerMl: number | null;
		options: { mgPerMl: number; ndcs: string[]; computed?: boolean }[];
	}) =>
		[...c.options]
			.sort((a, b) => b.ndcs.length - a.ndcs.length)
			.map((o) => ({
				mgPerMl: o.mgPerMl,
				ndcs: o.ndcs.length,
				computed: Boolean(o.computed),
				chosen: c.mgPerMl !== null && same(o.mgPerMl, c.mgPerMl)
			}));
	const itemName = (id: string) =>
		dosable.formularyItems.find((item) => item.id === id)?.name ?? id;
	/** The value in force: the assigned one, else the label vote. */
	const inForce = $derived(dosable.assigned?.mgPerMl ?? dosable.concentration.mgPerMl);
	/** Which value the form edits: the standard, the alternative, or neither. */
	let editing = $state<'standard' | 'alternative' | null>(null);
	let draft = $state('');
	let note = $state('');
	const startEdit = (which: 'standard' | 'alternative' = 'standard') => {
		const current = which === 'standard' ? inForce : (dosable.alternative?.mgPerMl ?? null);
		draft = current === null ? '' : String(Number(current.toPrecision(4)));
		note = (which === 'standard' ? dosable.assigned?.note : dosable.alternative?.note) ?? '';
		editing = which;
	};
	/** The last dosing-measure save's error, for the product row that sent it. */
	const dosingError = (ndc: string) =>
		form && 'dosingError' in form && 'dosingNdc' in form && form.dosingNdc === ndc
			? String(form.dosingError)
			: null;
	const same = (a: number, b: number) => Math.abs(a - b) / b < 0.01;
	const needsRecon = $derived(
		dosable.formularyItems.some(
			(item) => item.concentration && item.concentration.status !== 'not-needed'
		)
	);
</script>

<svelte:head>
	<title>{dosable.label} · Dosable components · RxDB</title>
</svelte:head>

<main>
	<DetailHeader eyebrow="Dosable component" title={dosable.label}>
		{#snippet meta()}
			<span>{dosable.ingredients.join(' / ')}</span>
			<span>Route {dosable.route}</span>
			{#if dosable.source === 'manual'}<span>Added by hand</span>{/if}
		{/snippet}
		{#snippet notices()}
			{#if dosable.retired}<p class="notice">
					Retired: no current formulary package carries it.
				</p>{/if}
		{/snippet}
	</DetailHeader>

	<StatStrip
		stats={[
			{ label: 'Formulary items', value: dosable.formularyItems.length },
			{ label: 'NDCs', value: ndcCount },
			{ label: 'Compounds', value: dosable.compoundList.length }
		]}
	/>

	<DetailGrid>
		{#if needsRecon || dosable.assigned || dosable.alternative}
			<DetailSection title="Standard vial concentration" wide>
				{#snippet actions()}
					{#if !editing}
						<Button size="sm" variant="primary" onclick={() => startEdit('standard')}
							>{dosable.assigned ? 'Change' : 'Assign standard'}</Button
						>
						{#if !dosable.alternative}
							<Button size="sm" onclick={() => startEdit('alternative')}>Add alternative</Button>
						{/if}
					{/if}
				{/snippet}
				<p class="conc-value">
					<strong>{conc(inForce)}</strong>
					{#if dosable.assigned}<Badge tone="success">Assigned</Badge>
					{:else if dosable.concentration.status === 'agreed'}<Badge tone="info"
							>From labels: all agree</Badge
						>
					{:else if dosable.concentration.status === 'majority'}<Badge tone="info"
							>From labels: most common</Badge
						>
					{:else}<Badge tone="warning">Not assigned, labels need review</Badge>{/if}
				</p>
				<p class="hint">
					{#if dosable.assigned}
						Every {dosable.route} vial of this drug is made up to this before it is diluted further.
						{#if dosable.concentration.mgPerMl !== null && !same(dosable.assigned.mgPerMl, dosable.concentration.mgPerMl)}
							Labels most often say {conc(dosable.concentration.mgPerMl)}.
						{/if}
						{#if dosable.assigned.note}<br />Note: {dosable.assigned.note}{/if}
					{:else}
						The concentration to make each {dosable.route} vial up to. Until one is assigned, the value
						most labels state is used.
					{/if}
				</p>
				{#if dosable.alternative}
					<div class="alternative">
						<p class="conc-value">
							<span>Alternative vial dilution</span>
							<strong>{conc(dosable.alternative.mgPerMl)}</strong>
							{#if !editing}
								<Button size="sm" variant="ghost" onclick={() => startEdit('alternative')}
									>Change</Button
								>
							{/if}
						</p>
						<p class="hint">
							A second strength {dosable.route} vials may be made up to instead of the standard.
							{#if dosable.alternative.note}<br />Note: {dosable.alternative.note}{/if}
						</p>
					</div>
				{/if}
				{#if editing}
					<h3 class="form-title">
						{editing === 'standard' ? 'Standard concentration' : 'Alternative vial dilution'}
					</h3>
					<form
						class="assign"
						method="POST"
						action={editing === 'standard' ? '?/setStandard' : '?/setAlternative'}
						use:enhance={() =>
							async ({ result, update }) => {
								await update({ reset: false });
								if (result.type === 'success') editing = null;
							}}
					>
						{#if dosable.suggestions.length}
							<fieldset class="choices">
								<legend>Pick a value</legend>
								{#each dosable.suggestions as option (option.mgPerMl)}
									<label class="choice">
										<input
											type="radio"
											name="pick"
											checked={draft !== '' && same(Number(draft), option.mgPerMl)}
											onchange={() => (draft = String(Number(option.mgPerMl.toPrecision(4))))}
										/>
										<strong>{conc(option.mgPerMl)}</strong>
										<span class="hint">{option.source}</span>
									</label>
								{/each}
							</fieldset>
						{/if}
						<label class="field">
							<span>Concentration</span>
							<span class="unit-input">
								<input
									name="mgPerMl"
									type="number"
									inputmode="decimal"
									step="any"
									min="0"
									required
									bind:value={draft}
								/>
								<span>mg/mL</span>
							</span>
						</label>
						<label class="field">
							<span>Note (optional)</span>
							<input
								name="note"
								type="text"
								maxlength="500"
								bind:value={note}
								placeholder="e.g. P&T decision, Dec 2026"
							/>
						</label>
						{#if form && 'standardError' in form && form.standardError}<p class="error">
								{form.standardError}
							</p>{/if}
						{#if form && 'alternativeError' in form && form.alternativeError}<p class="error">
								{form.alternativeError}
							</p>{/if}
						<div class="form-actions">
							<Button type="submit" variant="primary" size="sm"
								>{editing === 'standard' ? 'Save standard' : 'Save alternative'}</Button
							>
							<Button type="button" size="sm" onclick={() => (editing = null)}>Cancel</Button>
						</div>
					</form>
					{#if editing === 'standard' && dosable.assigned}
						<form
							method="POST"
							action="?/clearStandard"
							use:enhance={() =>
								async ({ update }) => {
									await update();
									editing = null;
								}}
						>
							<Button type="submit" variant="ghost" size="sm">Clear and use the label value</Button>
						</form>
					{/if}
					{#if editing === 'alternative' && dosable.alternative}
						<form
							method="POST"
							action="?/clearAlternative"
							use:enhance={() =>
								async ({ update }) => {
									await update();
									editing = null;
								}}
						>
							<Button type="submit" variant="ghost" size="sm">Remove alternative</Button>
						</form>
					{/if}
				{/if}
				{#if dosable.crossCheck}
					{@const cc = dosable.crossCheck}
					<div class="crosscheck">
						<h3>Cross-check across vial sizes</h3>
						<p>
							<Badge
								tone={cc.verdict === 'consistent'
									? 'success'
									: cc.verdict === 'size-dependent' || cc.verdict === 'conflict'
										? 'warning'
										: 'info'}>{CROSS_VERDICT[cc.verdict]}</Badge
							>
							{#if cc.mgPerMl !== null}<strong>{conc(cc.mgPerMl)}</strong>{/if}
						</p>
						{#if cc.notes.length}
							<ul class="notes">
								{#each cc.notes as note, i (i)}<li>{note}</li>{/each}
							</ul>
							{#if cc.items.some((item) => rowFlags(item, tally(item.displacements).length).length)}
								<p class="hint">
									Rows marked <span class="flag" aria-hidden="true">!</span> are where the labels disagree.
								</p>
							{/if}
						{/if}
						{#if cc.items.length}
							<table class="data-table crosscheck-table">
								<thead>
									<tr>
										<th>Item</th>
										<th>Diluent per gram</th>
										<th>Displacement</th>
										<th class="num">Result</th>
									</tr>
								</thead>
								<tbody>
									{#each byStrength(cc.items.map( (item) => ({ ...item, name: itemName(item.itemId) }) )) as item (item.itemId)}
										{@const displacements = tally(item.displacements)}
										{@const flags = rowFlags(item, displacements.length)}
										<tr class:flagged={flags.length > 0}>
											<td>
												<span class="item-cell">
													{#if flags.length}
														<span
															class="flag"
															title={flags.join('; ')}
															aria-label="Warning: {flags.join('; ')}">!</span
														>
													{/if}
													{item.name}
												</span>
												{#if flags.length}<span class="row-note">{flags.join('; ')}</span>{/if}
											</td>
											<td>
												<span class="chips">
													{#each item.ratios as r, i (i)}
														<span
															class="chip"
															class:minor={i > 0}
															title={r.statedMlPerG.length
																? `Labels print ${r.statedMlPerG.join(', ')} mL/g`
																: undefined}
															>{r.mlPerG} mL/g{#if r.statedMlPerG.length}<sup>≈</sup>{/if}
															<span class="n"
																>{r.ndcs.length} NDC{r.ndcs.length === 1 ? '' : 's'}</span
															></span
														>
													{/each}
												</span>
											</td>
											<td>
												{#if displacements.length}
													<span class="chips">
														{#each displacements as d, i (d.value)}
															<span class="chip" class:minor={i > 0}
																>{d.value} mL/g <span class="n">×{d.count}</span></span
															>
														{/each}
													</span>
												{:else}<span class="hint">not stated</span>{/if}
											</td>
											<td class="num"
												>{item.predictedMgPerMl !== null
													? conc(item.predictedMgPerMl)
													: `≤ ${conc(item.upperBoundMgPerMl)}`}</td
											>
										</tr>
									{/each}
								</tbody>
							</table>
							<p class="hint legend">
								Each value shows how many NDC labels give it. <sup>≈</sup> marks a ratio reconciled from
								printed values that differ only by rounding (hover to see them). ≤ means the label gives
								no final concentration, so only the diluent-only upper bound is known.
							</p>
						{/if}
					</div>
				{/if}
			</DetailSection>
		{/if}

		<DetailSection title="Strength display">
			<form
				method="POST"
				action="?/setStrengthStyle"
				class="strength-style"
				use:enhance={() =>
					async ({ update }) =>
						update({ reset: false })}
			>
				<label>
					Show strengths as
					<select
						name="strengthStyle"
						value={dosable.strengthStyle}
						onchange={(event) => event.currentTarget.form?.requestSubmit()}
					>
						{#each ITEM_STRENGTH_STYLES as option (option.label)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</select>
				</label>
			</form>
			<p class="hint">
				Applies to every item's name under this drug and route.
				{#if dosable.strengthOverrides.length}
					{plural(dosable.strengthOverrides.length, 'item')} keep{dosable.strengthOverrides
						.length === 1
						? 's'
						: ''} its own:
					{#each dosable.strengthOverrides as item, index (item.slug)}{index ? ', ' : ''}<a
							href={resolve('/formulary/items/[id]', { id: item.slug })}>{item.name}</a
						>
						({item.style}){/each}.
				{/if}
			</p>
		</DetailSection>

		{#if dosable.dosing.length}
			<DetailSection title="Combination dosing" wide>
				<p class="hint">
					How a dose of this combination is measured: the sum of its ingredients, or one ingredient
					(pip/tazo by piperacillin). The compound builder doses the vials by it; with none set it
					can't read their content. Saved per product, so every NDC of it follows.
				</p>
				<ul class="dosing-concepts">
					{#each dosable.dosing as concept (concept.key)}
						<li>
							<DosingMeasureForm
								item={concept.source}
								measure={concept.measure}
								ndc={concept.ndc}
								label={concept.name}
								message={dosingError(concept.ndc)}
							/>
							<span class="count">{plural(concept.packages, 'NDC')}</span>
						</li>
					{/each}
				</ul>
			</DetailSection>
		{/if}

		<DetailSection title="Formulary items" wide>
			{#snippet actions()}<span class="count"
					>{plural(dosable.formularyItems.length, 'item')} · {plural(ndcCount, 'NDC')}</span
				>{/snippet}
			{#if dosable.formularyItems.length}
				<ul class="items">
					{#each sortedItems as item (item.id)}
						{@const groups = byLabeler(item.packages)}
						<li class="item" class:retired={item.retired}>
							<div class="item-head">
								<a href={resolve('/formulary/items/[id]', { id: item.slug })}
									><BrandedName text={item.name} /></a
								>
								{#if item.source === 'manual'}<Badge>Manual</Badge>{/if}
								{#if item.retired}<Badge tone="neutral">Unlinked</Badge>{/if}
								<span class="count"
									>{plural(item.packages.length, 'NDC')} · {plural(groups.length, 'labeler')}</span
								>
							</div>
							{#if item.concentration && item.concentration.status !== 'not-needed'}
								<div class="item-conc">
									<span class="hint">Reconstituted</span>
									<span class="chips">
										{#each concOptions(item.concentration) as o, i (o.mgPerMl)}
											<span class="chip" class:minor={i > 0} class:chosen={o.chosen}
												>{conc(o.mgPerMl)}{#if o.computed}<sup>calc</sup>{/if}
												<span class="n">{plural(o.ndcs, 'NDC')}</span></span
											>
										{/each}
									</span>
									<Badge tone={item.concentration.status === 'review' ? 'warning' : 'info'}
										>{ITEM_STATUS[item.concentration.status]}</Badge
									>
									{#each item.concentration.notes as note, i (i)}
										<span class="row-note"
											><span class="flag" aria-hidden="true">!</span>{note}</span
										>
									{/each}
								</div>
							{/if}
							{#if item.packages.length}
								<details class="ndcs">
									<summary>Show {plural(item.packages.length, 'NDC')}</summary>
									{#each groups as group (group.labeler)}
										<div class="labeler">
											<h4>{group.labeler} <span class="count">{group.packages.length}</span></h4>
											<ul class="packages">
												{#each group.packages as pkg (pkg.packageId)}
													<li>
														<a class="mono" href={resolve('/formulary/ndc/[ndc]', { ndc: pkg.ndc })}
															>{formatNdc(pkg.ndc)}</a
														>
														<span class="pkg-title"><BrandedName text={pkg.title} /></span>
													</li>
												{/each}
											</ul>
										</div>
									{/each}
								</details>
							{:else}
								<p class="hint">No current packages.</p>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="hint">No formulary items are linked.</p>
			{/if}
		</DetailSection>

		<DetailSection title="Used in compounds">
			{#snippet actions()}<span class="count">{dosable.compoundList.length}</span>{/snippet}
			{#if dosable.compoundList.length}
				<ul class="compounds">
					{#each dosable.compoundList as compound (compound.id)}
						<li>
							<a href={resolve('/compounds/[id]', { id: compound.slug })}>{compound.name}</a>
							{#if compound.status !== 'draft'}<Badge tone="success">Finalized</Badge>{/if}
							<span class="hint">
								{#each compound.lines as line, index}{index ? '; ' : ''}{line.role}: {pinText(
										line
									)}{/each}
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="hint">No compound uses this yet.</p>
			{/if}
		</DetailSection>
	</DetailGrid>
</main>

<style>
	.count {
		color: var(--color-ink-muted);
		font-weight: 400;
		font-size: 0.85rem;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.items > li + li {
		padding-top: var(--space-3);
		margin-top: var(--space-3);
		border-top: 1px solid var(--color-border);
	}
	.item-head .count {
		margin-left: auto;
	}
	.chips {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}
	.chip {
		display: inline-flex;
		align-items: baseline;
		gap: 0.3rem;
		padding: 0.05rem var(--space-2);
		border-radius: var(--radius-pill);
		background: var(--color-neutral-bg);
		color: var(--color-ink);
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.chip.minor {
		background: var(--color-warning-bg);
		color: var(--color-warning-ink);
	}
	.chip.chosen {
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
		font-weight: var(--weight-medium);
	}
	.chip .n {
		color: var(--color-ink-muted);
		font-size: var(--text-xs);
		font-weight: var(--weight-regular);
	}
	.chip sup {
		font-size: 0.65em;
	}
	.flag {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 1.05rem;
		height: 1.05rem;
		border-radius: 50%;
		background: var(--color-warning-ink);
		color: var(--color-surface);
		font-size: 0.7rem;
		font-weight: var(--weight-bold);
		margin-right: 0.3rem;
	}
	.item-cell {
		display: inline-flex;
		align-items: center;
	}
	.row-note {
		display: flex;
		align-items: center;
		flex-basis: 100%;
		color: var(--color-warning-ink);
		font-size: var(--text-xs);
	}
	.crosscheck-table tr.flagged td:first-child {
		box-shadow: inset 3px 0 0 var(--color-warning-ink);
	}
	.crosscheck-table tr.flagged {
		background: color-mix(in srgb, var(--color-warning-bg) 45%, transparent);
	}
	.crosscheck-table .num {
		text-align: right;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.legend {
		margin: var(--space-2) 0 0;
		font-size: var(--text-xs);
	}
	.ndcs {
		margin: var(--space-2) 0 0 var(--space-4);
	}
	.ndcs summary {
		cursor: pointer;
		color: var(--color-accent-ink);
		font-size: var(--text-sm);
	}
	.labeler {
		margin-top: var(--space-2);
	}
	.labeler h4 {
		margin: 0 0 var(--space-1);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--color-ink-muted);
	}
	.pkg-title {
		color: var(--color-ink-muted);
	}
	.items > li.retired {
		opacity: 0.65;
	}
	.item-head {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		font-weight: 650;
	}
	.packages {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr));
		gap: 0.15rem var(--space-4);
		font-size: var(--text-sm);
	}
	.packages li {
		display: flex;
		gap: 0.6rem;
	}
	.mono {
		font-family: ui-monospace, monospace;
		white-space: nowrap;
	}
	.compounds li + li {
		border-top: 1px solid var(--color-border);
	}
	.compounds li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem;
		padding: 0.6rem 0;
	}
	.compounds a {
		font-weight: 650;
	}
	.dosing-concepts {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.dosing-concepts li {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
	}
	.dosing-concepts li :global(.dosing) {
		margin: 0.2rem 0;
	}
	.hint {
		color: var(--color-ink-muted);
		font-size: 0.85rem;
	}
	.crosscheck {
		margin-top: 1rem;
	}
	.crosscheck h3 {
		font-size: 1rem;
		margin: 0 0 0.25rem;
	}
	.conc-value {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		margin: 0;
		font-size: 1.15rem;
	}
	.item-conc {
		margin: 0.3rem 0 0 1rem;
		font-size: 0.88rem;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.4rem;
	}
	.notes {
		flex-basis: 100%;
		color: var(--color-warning-ink);
		font-size: 0.8rem;
		list-style: disc;
		padding-left: 1.1rem;
	}
	.crosscheck h3 {
		font-size: var(--text-sm);
	}
	.assign {
		display: grid;
		gap: var(--space-3);
		margin: var(--space-3) 0 var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		max-width: 32rem;
	}
	.choices {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-1);
	}
	.choices legend,
	.field > span:first-child {
		font-size: var(--text-sm);
		font-weight: 600;
		margin-bottom: var(--space-1);
	}
	.choice {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.field {
		display: grid;
	}
	.unit-input {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.field input[type='number'] {
		width: 8rem;
	}
	.field input {
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-md);
		font: inherit;
	}
	.form-actions {
		display: flex;
		gap: var(--space-2);
	}
	.error {
		margin: 0;
		color: var(--color-danger-ink);
		font-size: var(--text-sm);
	}
	.notice {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		background: var(--color-warning-bg);
		color: var(--color-warning-ink);
		font-size: var(--text-sm);
	}
	.alternative {
		margin-top: 0.75rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--color-border);
	}
	.form-title {
		margin: 1rem 0 0.25rem;
		font-size: 0.95rem;
	}
</style>
