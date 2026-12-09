<!--
@component
A list of records shown as rows in one bordered surface, for index pages.

Renders a `<ul>` styled from the design tokens: a white rounded panel with hairline
dividers. Fill it with `ListRow`s. Other attributes pass through to the `<ul>`.

Usage:
```svelte
<RowList aria-label="Compounds">
	{#each compounds as c (c.id)}<ListRow href={c.href} title={c.name} />{/each}
</RowList>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLUListElement> {
		/** The rows, normally `ListRow`s. */
		children: Snippet;
	}
	let { children, class: className = '', ...rest }: Props = $props();
</script>

<ul class="row-list {className}" {...rest}>{@render children()}</ul>

<style>
	.row-list {
		margin: var(--space-5) 0 0;
		padding: 0;
		list-style: none;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		overflow: hidden;
	}
</style>
