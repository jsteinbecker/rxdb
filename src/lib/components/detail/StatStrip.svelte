<!--
@component
A record's key numbers in one row under the header.

Renders small muted labels over values. A value of 0 or null shows muted.

Usage:
```svelte
<StatStrip stats={[{ label: 'Products', value: 3 }, { label: 'Packages', value: 12 }]} />
```
-->
<script lang="ts">
	interface Props {
		/** The numbers to show, in order. A value of 0 or null is muted. */
		stats: { label: string; value: string | number | null }[];
	}
	let { stats }: Props = $props();
</script>

<dl class="stat-strip">
	{#each stats as { label, value } (label)}
		<div>
			<dt>{label}</dt>
			<dd class:empty={value === 0 || value == null}>{value ?? '—'}</dd>
		</div>
	{/each}
</dl>
