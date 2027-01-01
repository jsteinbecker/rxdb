<!--
@component
Every page's header.

Shows an optional eyebrow (a record's kind and code), the title,
and the description lines under it, muted and stacked. A title ending in `[Brand]`
(RxNorm's form) shows the brand as a superheading over the rest. `compact` sizes the
title for a record page (a package, an ingredient, a compound); `actions` sit to the
right, wrapping below on narrow screens.

Usage:
```svelte
<PageHeader title={item.name} compact>
	{#snippet eyebrow()}Package · {formatNdc(item.ndc)}{/snippet}
	{#snippet actions()}<button>Edit</button>{/snippet}
	<p>{item.labeler}</p>
</PageHeader>
```
-->
<script lang="ts">
      import type {Snippet} from 'svelte';
      import {splitBrand} from '#lib/medication/brand-name.ts';

      interface Props {
		/** The line above the title: a record's kind and code. The toolbar carries the breadcrumbs. */
		eyebrow?: Snippet;
		/** A string becomes the `<h1>`; a snippet renders its own (an editable name, a placeholder). */
		title: string | Snippet;
		/** Sizes the title for a record page rather than a list page. @default false */
		compact?: boolean;
		/** Buttons or links to the right of the title; they wrap below on narrow screens. */
		actions?: Snippet;
		/** Renders a string title's name (after its brand is split off) when a page restyles it. */
		name?: Snippet<[string]>;
		/** Description lines under the title, muted and stacked. */
		children?: Snippet;
	}
	let { eyebrow, title, compact = false, actions, name: renderName, children }: Props = $props();
</script>

<header class:compact>
	<div class="text">
		{#if eyebrow}<p class="eyebrow">{@render eyebrow()}</p>{/if}
		{#if typeof title === 'string'}
			{@const { name, brand } = splitBrand(title)}
			{#if brand}<p class="brand">{brand}</p>{/if}
			<h1>
				{#if renderName}{@render renderName(name)}{:else}{name}{/if}
			</h1>
		{:else}
			{@render title()}
		{/if}
		{#if children}<div class="details">{@render children()}</div>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-3) var(--space-6);
		margin-bottom: var(--space-6);
	}

	.text {
		flex: 1 1 24rem;
	}

	.eyebrow {
		margin: 0 0 0.5rem;
		color: var(--color-accent-ink);
		font-size: var(--text-xs);
		font-weight: 750;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}

	.eyebrow :global(a) {
		color: inherit;
	}

	.brand {
		margin: 0 0 0.2rem;
		color: var(--color-accent-strong);
		font-size: var(--text-lg);
		font-weight: 750;
		letter-spacing: -0.01em;
	}

	.compact .brand {
		font-size: 1.05rem;
	}

	.text :global(h1) {
		margin: 0;
		font-size: var(--text-2xl);
		line-height: 1.2;
		letter-spacing: -0.025em;
	}

	.compact :global(h1) {
		font-size: var(--text-xl);
		line-height: 1.25;
		letter-spacing: -0.01em;
	}

	/* Muted by inheritance, so any class a page puts on a line (a notice, a badge) wins. */
	.details {
		display: grid;
		justify-items: start;
		gap: 0.4rem;
		max-width: 46rem;
		margin-top: var(--space-2);
		color: var(--color-ink-muted);
		line-height: 1.55;
	}

	.details > :global(p) {
		margin: 0;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
	}
</style>
