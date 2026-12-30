<!--
@component
One section of a detail page: an article-style block with a titled rule (as on Wikipedia) and optional actions.

Sections sit in a `DetailGrid`; `wide` spans every column. Put label/value facts in a
`Fields`.

Usage:
```svelte
<DetailSection title="Package"><Fields>…</Fields></DetailSection>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** The section's heading, and its accessible name. */
		title: string;
		/** Span every column of the `DetailGrid`. @default false */
		wide?: boolean;
		/** Controls on the heading's row, right-aligned. */
		actions?: Snippet;
		/** The section's body, usually a `Fields`. */
		children: Snippet;
	}
	let { title, wide = false, actions, children }: Props = $props();
	const id = $props.id();
</script>

<section class="detail-section" class:wide aria-labelledby="{id}-title">
	<header class="detail-section-head">
		<h2 id="{id}-title" class="detail-section-title">{title}</h2>
		{#if actions}<div class="detail-section-actions">{@render actions()}</div>{/if}
	</header>
	{@render children()}
</section>
