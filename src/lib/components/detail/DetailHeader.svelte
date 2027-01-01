<!--
@component
The header of a record (detail) page, in one pattern for every kind of record.

Renders a compact page header: a small kind tag with the record's code, the title, one
muted meta line (facts joined by dots), and the page's actions right-aligned, all above a
hairline rule that separates it from the sections.
`notices` render under the header, full width, for status banners.

Usage:
```svelte
<DetailHeader title={item.name} eyebrow="NDC" code={formatNdc(item.ndc)}>
	{#snippet meta()}<span>{item.brand}</span><a href={labelerUrl}>{item.labeler}</a>{/snippet}
	{#snippet actions()}<Button href={itemUrl}>View formulary item</Button>{/snippet}
</DetailHeader>
```
-->
<script lang="ts">
      import type {Snippet} from 'svelte';

      interface Props {
		/** The record's kind, e.g. "NDC" or "Formulary item". */
		eyebrow: string;
		/** The record's code beside the kind, in monospace. */
		code?: string;
		/** The `<h1>` text. */
		title: string;
		/** Renders the title when a page restyles it (units, strengths); receives `title`. */
		name?: Snippet<[string]>;
		/** One muted line of facts; each direct child is separated by a dot. */
		meta?: Snippet;
		/** Buttons and menus, right-aligned. */
		actions?: Snippet;
		/** Status banners under the header (quarantine, exclusion). */
		notices?: Snippet;
	}
	let { eyebrow, code, title, name, meta, actions, notices }: Props = $props();
</script>

<header class="detail-header">
	<div class="text">
		<p class="eyebrow">
			{eyebrow}{#if code}<span class="code">{code}</span>{/if}
		</p>
		<h1>
			{#if name}{@render name(title)}{:else}{title}{/if}
		</h1>
		{#if meta}<p class="meta">{@render meta()}</p>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>
{#if notices}<div class="notices">{@render notices()}</div>{/if}

<style>
	.detail-header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-3) var(--space-6);
		margin-bottom: var(--space-3);
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--color-border);
	}

	.text {
		flex: 1 1 24rem;
		min-width: 0;
	}

	.eyebrow {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-1);
		color: var(--color-ink-faint);
		font-size: 0.68rem;
		font-weight: var(--weight-medium);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.code {
		padding: 0.05rem 0.4rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-surface);
		color: var(--color-ink-muted);
		font-size: var(--text-xs);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		letter-spacing: 0;
		text-transform: none;
	}

	h1 {
		margin: 0;
		color: var(--color-ink);
		font-size: 1.3rem;
		font-weight: var(--weight-bold);
		line-height: 1.25;
		letter-spacing: -0.01em;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		margin: var(--space-1) 0 0;
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
		line-height: 1.5;
	}

	.meta > :global(* + *)::before {
		content: '·';
		margin: 0 var(--space-2);
		color: var(--color-ink-faint);
	}

	.meta :global(a) {
		color: var(--color-accent-ink);
		text-decoration: none;
	}

	.meta :global(a:hover) {
		text-decoration: underline;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
	}

	.notices {
		display: grid;
		gap: var(--space-2);
		margin: 0 0 var(--space-3);
	}
</style>
