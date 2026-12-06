<!--
@component
A label/value list in the detail page style.

Renders a `<dl>` with muted labels, one value size, and muted empty values. Write
`<dt>`/`<dd>` pairs inside; mark an unknown value `<dd class="empty">`.

Usage:
```svelte
<Fields>
	<dt>Labeler</dt><dd>Pfizer</dd>
	<dt>Marketed</dt><dd class="empty">Unknown</dd>
</Fields>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	interface Props {
		/** `<dt>`/`<dd>` pairs. */
		children: Snippet;
	}
	let { children }: Props = $props();
</script>

<dl class="fields">{@render children()}</dl>
