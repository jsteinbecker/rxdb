<!--
@component
One section of a detail page: a card with a small heading and optional actions. Sections
sit in a `DetailGrid`; `wide` spans every column. Put label/value facts in a `Fields`.

```svelte
<DetailSection title="Package"><Fields>…</Fields></DetailSection>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		wide = false,
		actions,
		children
	}: { title: string; wide?: boolean; actions?: Snippet; children: Snippet } = $props();
	const id = $props.id();
</script>

<section class="detail-section" class:wide aria-labelledby="{id}-title">
	<header class="detail-section-head">
		<h2 id="{id}-title" class="detail-section-title">{title}</h2>
		{#if actions}<div class="detail-section-actions">{@render actions()}</div>{/if}
	</header>
	{@render children()}
</section>
