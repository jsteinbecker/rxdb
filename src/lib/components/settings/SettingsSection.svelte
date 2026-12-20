<!--
@component
The frame of one settings section: its title and summary, the section's content, and an optional sticky footer for its save button.

Pass `slug` to take the title and summary from `SETTINGS_GROUPS`. `description` adds a longer
explanation under the summary. `footer` renders in a bar pinned to the bottom of the
viewport while the section scrolls, for the section's save button and status.

Usage:
```svelte
<SettingsSection slug="general">
	<Card title="Formulary">…</Card>
	{#snippet footer()}<Button variant="primary">Save</Button>{/snippet}
</SettingsSection>
```
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { settingsSection } from './sections.ts';

	interface Props {
		/** The section's URL segment under `/settings`, e.g. `"general"`. */
		slug: string;
		/** A longer explanation shown under the summary. */
		description?: Snippet;
		/** Controls in the sticky bar at the bottom, usually the save button and its status. */
		footer?: Snippet;
		/** The section's cards. */
		children: Snippet;
	}
	let { slug, description, footer, children }: Props = $props();
	const section = $derived(settingsSection(slug));
</script>

<svelte:head>
	<title>{section.label} · Settings · RxDB</title>
</svelte:head>

<section class="settings-section" aria-labelledby="settings-section-title">
	<header>
		<h2 id="settings-section-title">{section.label}</h2>
		<p class="summary">{section.summary}.</p>
		{#if description}<div class="description">{@render description()}</div>{/if}
	</header>
	<div class="body">{@render children()}</div>
	{#if footer}
		<div class="footer">{@render footer()}</div>
	{/if}
</section>

<style>
	header {
		padding-bottom: var(--space-4);
		border-bottom: 1px solid var(--color-border);
		margin-bottom: var(--space-2);
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
		letter-spacing: -0.01em;
	}
	.summary {
		margin: var(--space-1) 0 0;
		color: var(--color-ink-muted);
	}
	.description {
		margin-top: var(--space-3);
		max-width: 62ch;
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
		line-height: 1.6;
	}
	.description :global(p) {
		margin: 0 0 var(--space-2);
	}
	.body > :global(.card:first-child) {
		margin-top: var(--space-4);
	}
	.footer {
		position: sticky;
		bottom: 0;
		z-index: 2;
		display: flex;
		gap: var(--space-3);
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		margin-top: var(--space-4);
		padding: var(--space-3) 0;
		border-top: 1px solid var(--color-border);
		background: color-mix(in srgb, var(--color-bg) 92%, transparent);
		backdrop-filter: blur(6px);
	}
</style>
