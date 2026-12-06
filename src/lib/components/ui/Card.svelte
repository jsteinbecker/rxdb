<!--
@component
A bordered white panel for one section of a page.

Renders a `<section>`. Pass `title` for a standard `<h2>` (it labels the section for
screen readers), `actions` for controls beside it, and `tone="danger"` for a danger
zone. Other attributes pass through to the section.

Usage:
```svelte
<Card title="Database size">…</Card>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLElement> {
		/** Heading text; also the section's accessible name. */
		title?: string;
		/** Controls on the heading's row, right-aligned. */
		actions?: Snippet;
		/** `danger` draws a red border, for destructive settings. */
		tone?: 'danger';
		/** The card's body. */
		children: Snippet;
	}
	let {
		title,
		actions,
		tone,
		children,
		class: className = '',
		...rest
	}: Props = $props();
	const id = $props.id();
</script>

<section
	class="card {className}"
	class:danger={tone === 'danger'}
	aria-labelledby={title ? `${id}-title` : undefined}
	{...rest}
>
	{#if title || actions}
		<header>
			{#if title}<h2 id="{id}-title">{title}</h2>{/if}
			{#if actions}<div class="actions">{@render actions()}</div>{/if}
		</header>
	{/if}
	{@render children()}
</section>

<style>
	.card {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--color-surface);
		padding: var(--space-5);
		margin: var(--space-5) 0;
	}
	.card.danger {
		border-color: var(--color-danger-border);
		margin-top: 2.5rem;
	}
	.card.danger h2 {
		color: var(--color-danger-ink);
	}
	header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}
	.actions {
		display: flex;
		gap: var(--space-2);
	}
</style>
