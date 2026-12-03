<!--
@component
Lays a detail page's sections out as matching cards: two columns on wide screens, one
on narrow. Pass `DetailColumn`s to stack short sections so the columns end level, and
`wide` sections to span both.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let { children }: { children: Snippet } = $props();
</script>

<div class="detail-grid">{@render children()}</div>
