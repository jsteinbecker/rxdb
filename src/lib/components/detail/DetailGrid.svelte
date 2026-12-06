<!--
@component
Lays a detail page's sections out as matching cards.

Two columns on wide screens, one on narrow. Pass `DetailColumn`s to stack short sections
so the columns end level, and `wide` sections to span both.

Usage:
```svelte
<DetailGrid>
	<DetailSection title="Package">…</DetailSection>
	<DetailSection title="Labels" wide>…</DetailSection>
</DetailGrid>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	interface Props {
		/** The page's `DetailSection`s. */
		children: Snippet;
	}
	let { children }: Props = $props();
</script>

<div class="detail-grid">{@render children()}</div>
