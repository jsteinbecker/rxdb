<!--
@component
One clickable record in a `RowList`: a title, a muted meta line and trailing badges.

The whole row is the link target and highlights on hover; a chevron on the right marks
it as navigable. `muted` greys the title for retired or inactive records. Must sit
inside a `RowList` (it renders an `<li>`).

Usage:
```svelte
<ListRow href="/compounds/abc" title="Cefazolin 2 g IV" meta="3 components">
	{#snippet trailing()}<Badge tone="success">Finalized</Badge>{/snippet}
</ListRow>
```
-->
<script lang="ts">
      import type {Snippet} from 'svelte';

      interface Props {
		/** Where the row links, an already-resolved path (`/formulary/dosables/Ampicillin-IV`). */
		href: string;
		/** The record's name, shown as the row's bold title. */
		title: string;
		/** Secondary facts under the title, e.g. "4 formulary items · 2 compounds". @default '' */
		meta?: string;
		/** Grey the title, for retired or inactive records. @default false */
		muted?: boolean;
		/** Badges or other small content on the right, before the chevron. */
		trailing?: Snippet;
	}
	let { href, title, meta = '', muted = false, trailing }: Props = $props();
</script>

<li class="list-row" class:muted>
	<a {href}>
		<span class="text">
			<span class="title">{title}</span>
			{#if meta}<span class="meta">{meta}</span>{/if}
		</span>
		{#if trailing}<span class="trailing">{@render trailing()}</span>{/if}
		<svg class="chevron" viewBox="0 0 16 16" aria-hidden="true"
			><path
				d="M6 3.5 10.5 8 6 12.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linecap="round"
				stroke-linejoin="round"
			/></svg
		>
	</a>
</li>

<style>
	.list-row + :global(.list-row) {
		border-top: 1px solid var(--color-border);
	}
	a {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		color: var(--color-ink);
		text-decoration: none;
		transition: background-color 120ms ease;
	}
	a:hover {
		background: var(--color-accent-soft);
		text-decoration: none;
	}
	a:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: -2px;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
		flex: 1;
	}
	.title {
		font-weight: var(--weight-medium);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a:hover .title {
		color: var(--color-accent-strong);
	}
	.meta {
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	.muted .title {
		color: var(--color-ink-faint);
	}
	.trailing {
		display: inline-flex;
		gap: var(--space-2);
		flex-shrink: 0;
	}
	.chevron {
		width: 1rem;
		height: 1rem;
		flex-shrink: 0;
		color: var(--color-ink-faint);
	}
	a:hover .chevron {
		color: var(--color-accent);
	}
</style>
