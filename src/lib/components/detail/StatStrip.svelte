<!--
@component
A record's key numbers in one row under the header: small muted labels over values.
Pass `stats` as label/value pairs; a value of 0 or null shows muted.

```svelte
<StatStrip stats={[{ label: 'Products', value: 3 }, { label: 'Packages', value: 12 }]} />
```
-->
<script lang="ts">
	let { stats }: { stats: { label: string; value: string | number | null }[] } = $props();
</script>

<dl class="stat-strip">
	{#each stats as { label, value } (label)}
		<div><dt>{label}</dt><dd class:empty={value === 0 || value == null}>{value ?? '—'}</dd></div>
	{/each}
</dl>
