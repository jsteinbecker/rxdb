<!--
@component
A label/value list in the detail page style: muted labels, one value size, empty values
muted. Write `<dt>`/`<dd>` pairs inside; mark an unknown value `<dd class="empty">`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let { children }: { children: Snippet } = $props();
</script>

<dl class="fields">{@render children()}</dl>
