<!--
@component
One labelled row of filter chips on the search page (Form, Strength), with guardrails so a
broad search can't flood the page.

Chips are sorted by count (most results first) and only the first `limit` show, plus the
selected chip if it would otherwise be hidden. A "Show N more" toggle reveals the rest in a
scroll box capped at `maxExpandedHeight`. Multi-part labels such as long multi-ingredient
strengths ("0.2 MG/ML / 0.3 MG/ML / 6 MG/ML / …") are summarized to their first
`maxLabelParts` parts plus "+N more", and every chip is width-capped with an ellipsis; the
full text stays in the chip's tooltip and accessible name.

Usage:
```svelte
<FacetChipRow
	label="Strength"
	facets={facets.strengths}
	selected={filters.strength}
	disabled={loading}
	ontoggle={(value) => toggleFilter('strength', value)}
/>
```
-->
<script lang="ts">
      import type {FacetCount} from '#lib/catalog/search-relevance.ts';

      interface Props {
		/** Row heading, such as "Form" or "Strength". */
		label: string;
		/** Values offered for this facet, each with its result count. Any order. */
		facets: FacetCount[];
		/** The value currently filtered on, if any. Always shown, even past `limit`. */
		selected?: string;
		/** Disables every chip, such as while a search is loading. @default false */
		disabled?: boolean;
		/** Chips shown before "Show N more". @default 8 */
		limit?: number;
		/** Parts (split on " / ") kept in a chip's visible label before "+N more". @default 2 */
		maxLabelParts?: number;
		/** CSS max-height of the expanded chip list; it scrolls past this. @default '12rem' */
		maxExpandedHeight?: string;
		/** Called with a chip's value when it is clicked. */
		ontoggle: (value: string) => void;
	}

	let {
		label,
		facets,
		selected,
		disabled = false,
		limit = 8,
		maxLabelParts = 2,
		maxExpandedHeight = '12rem',
		ontoggle
	}: Props = $props();

	let expanded = $state(false);
	// Collapse again whenever a new search offers a different set of values.
	$effect(() => {
		void facets;
		expanded = false;
	});

	const sorted = $derived(
		[...facets].sort(
			(a, b) => b.count - a.count || a.value.localeCompare(b.value, undefined, { numeric: true })
		)
	);
	const visible = $derived.by(() => {
		if (expanded || sorted.length <= limit) return sorted;
		const head = sorted.slice(0, limit);
		const pick = selected ? sorted.find((f) => f.value === selected) : undefined;
		return pick && !head.includes(pick) ? [...head, pick] : head;
	});
	const hidden = $derived(sorted.length - visible.length);

	function shortLabel(value: string): string {
		const parts = value.split(' / ');
		if (parts.length <= maxLabelParts) return value;
		return `${parts.slice(0, maxLabelParts).join(' / ')} +${parts.length - maxLabelParts} more`;
	}
</script>

<div class="facet-row">
	<span class="facet-label">{label}</span>
	<div class="chips" class:expanded style:max-height={expanded ? maxExpandedHeight : undefined}>
		{#each visible as facet (facet.value)}
			{@const short = shortLabel(facet.value)}
			<button
				aria-label="{facet.value}, {facet.count} results"
				aria-pressed={selected === facet.value}
				class="chip"
				{disabled}
				onclick={() => ontoggle(facet.value)}
				title={facet.value}
				type="button"
				><span class="text">{short}</span> <span class="count">{facet.count}</span></button
			>
		{/each}
		{#if sorted.length > limit}
			<button
				class="more"
				onclick={() => (expanded = !expanded)}
				type="button"
				aria-expanded={expanded}>{expanded ? 'Show fewer' : `Show ${hidden} more`}</button
			>
		{/if}
	</div>
</div>

<style>
	.facet-row {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
	}
	.facet-label {
		flex: none;
		font-size: 0.8rem;
		font-weight: 600;
		min-width: 5.5rem;
		padding-top: 0.2rem;
		opacity: 0.75;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}
	.chips.expanded {
		overflow-y: auto;
		padding-right: 0.25rem;
	}
	.chip {
		display: inline-flex;
		align-items: baseline;
		gap: 0.3rem;
		max-width: 22rem;
		border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
		border-radius: 999px;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 0.8rem;
		padding: 0.15rem 0.6rem;
		cursor: pointer;
		white-space: nowrap;
	}
	.chip .text {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chip[aria-pressed='true'] {
		background: #204f91;
		border-color: #204f91;
		color: #fff;
	}
	.chip .count {
		flex: none;
		opacity: 0.65;
		font-variant-numeric: tabular-nums;
	}
	.more {
		border: none;
		background: none;
		color: #204f91;
		font: inherit;
		font-size: 0.8rem;
		font-weight: 600;
		padding: 0.15rem 0.3rem;
		cursor: pointer;
		text-decoration: underline;
	}
</style>
