<!--
@component
`/formulary/dosables/[id]`: one dosable component.

`[id]` is the drug + route slug (`Ampicillin-IV`); a legacy UUID or another casing
redirects to it.

Shows its ingredients, route and formulary items, and sets the standard and alternative
items (`?/setStandard`, `?/clearStandard`, `?/setAlternative`, `?/clearAlternative`).

The dilution cross-check table shows diluent per gram after rounding reconciliation: when
sibling vials print ratios that only rounding separates (3.4 and 3.3 mL/g), it shows the one
reconciled ratio (3.35 mL/g) with the printed ones beside it.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import {DetailGrid, DetailHeader, DetailSection, StatStrip} from '#lib/components/detail/index.ts';
	import { Badge, Button } from '#lib/components/ui/index.ts';
	import { enhance } from '$app/forms';
	import BrandedName from '#lib/components/BrandedName.svelte';
	import { resolve } from '$app/paths';
	import { formatNdc } from '#lib/catalog/ndc.ts';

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
			{#if dosable.retired}<p class="notice">Retired: no current formulary package carries it.</p>{/if}
		{/snippet}
	</DetailHeader>

	<StatStrip
		stats={[
			{label: 'Formulary items', value: dosable.formularyItems.length},
			{label: 'NDCs', value: ndcCount},
			{label: 'Compounds', value: dosable.compoundList.length}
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
				{:else if dosable.concentration.status === 'agreed'}<Badge tone="info">From labels: all agree</Badge>
				{:else if dosable.concentration.status === 'majority'}<Badge tone="info">From labels: most common</Badge>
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
							<Button size="sm" variant="ghost" onclick={() => startEdit('alternative')}>Change</Button>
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
						<input name="note" type="text" maxlength="500" bind:value={note} placeholder="e.g. P&T decision, Dec 2026" />
					</label>
					{#if form && 'standardError' in form && form.standardError}<p class="error">{form.standardError}</p>{/if}
					{#if form && 'alternativeError' in form && form.alternativeError}<p class="error">{form.alternativeError}</p>{/if}
					<div class="form-actions">
						<Button type="submit" variant="primary" size="sm"
							>{editing === 'standard' ? 'Save standard' : 'Save alternative'}</Button
						>
						<Button type="button" size="sm" onclick={() => (editing = null)}>Cancel</Button>
					</div>
				</form>
				{#if editing === 'standard' && dosable.assigned}
					<form method="POST" action="?/clearStandard" use:enhance={() => async ({ update }) => { await update(); editing = null; }}>
						<Button type="submit" variant="ghost" size="sm">Clear and use the label value</Button>
					</form>
				{/if}
				{#if editing === 'alternative' && dosable.alternative}
					<form method="POST" action="?/clearAlternative" use:enhance={() => async ({ update }) => { await update(); editing = null; }}>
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
					<ul class="notes">
						{#each cc.notes as note, i (i)}<li>{note}</li>{/each}
					</ul>
					{#if cc.items.length}
						<table class="data-table">
							<thead
								><tr><th>Item</th><th>Diluent per gram</th><th>Displacement</th><th>Result</th></tr
								></thead
							>
							<tbody>
								{#each cc.items as item (item.itemId)}
									<tr>
										<td>{itemName(item.itemId)}</td>
										<td
											>{item.ratios
												.map(
													(r) =>
														`${r.mlPerG} mL/g${r.statedMlPerG.length ? ` (labels print ${r.statedMlPerG.join(', ')})` : ''} (${r.ndcs.length} NDC)`
												)
												.join(', ')}</td
										>
										<td>{item.displacements.length ? `${item.displacements.join(', ')} mL/g` : 'not stated'}</td>
										<td
											>{item.predictedMgPerMl !== null
												? conc(item.predictedMgPerMl)
												: `under ${conc(item.upperBoundMgPerMl)}`}</td
										>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			{/if}
		</DetailSection>
	{/if}

	<DetailSection title="Formulary items">
		{#snippet actions()}<span class="count">{plural(dosable.formularyItems.length, 'item')} · {plural(ndcCount, 'NDC')}</span>{/snippet}
		{#if dosable.formularyItems.length}
			<ul class="items">
				{#each dosable.formularyItems as item (item.id)}
					<li class:retired={item.retired}>
						<div class="item-head">
							<a href={resolve('/formulary/items/[id]', { id: item.slug })}
								><BrandedName text={item.name} /></a
							>
							{#if item.source === 'manual'}<Badge>Manual</Badge>{/if}
							{#if item.retired}<Badge tone="neutral">Unlinked</Badge>{/if}
						</div>
						{#if item.concentration && item.concentration.status !== 'not-needed'}
							<div class="item-conc">
								Reconstituted: <strong>{conc(item.concentration.mgPerMl)}</strong>
								<Badge tone={item.concentration.status === 'review' ? 'warning' : 'info'}
									>{ITEM_STATUS[item.concentration.status]}</Badge
								>
								{#if item.concentration.options.length > 1}
									<span class="hint"
										>labels state {item.concentration.options
											.map(
												(o) =>
													`${conc(o.mgPerMl)} (${plural(o.ndcs.length, 'NDC')}${o.computed ? ', computed' : ''})`
											)
											.join(', ')}</span
									>
								{/if}
								{#if item.concentration.notes.length}
									<ul class="notes">
										{#each item.concentration.notes as note, i (i)}<li>{note}</li>{/each}
									</ul>
								{/if}
							</div>
						{/if}
						{#if item.packages.length}
							<ul class="packages">
								{#each item.packages as pkg (pkg.packageId)}
									<li>
										<a class="mono" href={resolve('/formulary/ndc/[ndc]', { ndc: pkg.ndc })}
											>{formatNdc(pkg.ndc)}</a
										>
										<span><BrandedName text={pkg.title} /></span>
									</li>
								{/each}
							</ul>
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
		padding-top: 0.7rem;
		margin-top: 0.7rem;
		border-top: 1px solid var(--color-border);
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
		margin: 0.35rem 0 0 1rem;
		display: grid;
		gap: 0.2rem;
		font-size: 0.88rem;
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
