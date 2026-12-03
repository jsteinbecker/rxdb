<!--
@component
A small pill label: a status, a source, a count. `tone` picks the colour from the tokens.

```svelte
<Badge tone="success">Finalized</Badge>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'accent';
	let {
		tone = 'info',
		children,
		class: className = '',
		...rest
	}: { tone?: Tone; children: Snippet } & HTMLAttributes<HTMLSpanElement> = $props();
</script>

<span class="badge {tone} {className}" {...rest}>{@render children()}</span>

<style>
	.badge {
		display: inline-block;
		padding: 0.1rem var(--space-2);
		border-radius: var(--radius-pill);
		font-size: var(--text-xs);
		font-weight: var(--weight-bold);
		line-height: 1.5;
		white-space: nowrap;
	}
	.info {
		background: var(--color-info-bg);
		color: var(--color-info-ink);
	}
	.accent {
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
	}
	.success {
		background: var(--color-success-bg);
		color: var(--color-success-ink);
	}
	.warning {
		background: var(--color-warning-bg);
		color: var(--color-warning-ink);
	}
	.danger {
		background: var(--color-danger-bg);
		color: var(--color-danger-ink);
	}
	.neutral {
		background: var(--color-neutral-bg);
		color: var(--color-neutral-ink);
	}
</style>
