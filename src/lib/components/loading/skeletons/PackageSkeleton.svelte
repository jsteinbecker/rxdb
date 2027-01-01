<!--
@component
Loading stand-in for an NDC page, in the detail page template's shape: the record header
(eyebrow, title, one meta line, actions on the right), then the section cards: Package
over Pharmacologic class on the left, Status and regulatory on the right, and the
full-width sections under them.
-->
<script lang="ts">
      import Bone from '../Bone.svelte';

      interface Props {
		/** The NDC from the URL, shown as the eyebrow code. */
		ndc: string;
		/** The product's name from the clicked link; '' shows a bone. @default '' */
		title?: string;
	}
	let { ndc, title = '' }: Props = $props();
	const widths = ['60%', '45%', '70%', '38%', '55%', '50%', '64%'];
</script>

{#snippet card(rows: number)}
	<section class="detail-section">
		<div class="head"><Bone w="8rem" h="0.75rem" /></div>
		<dl>
			{#each widths.slice(0, rows) as w, i (i)}<Bone w="6rem" h="0.65rem" /><Bone
					{w}
					h="0.65rem"
				/>{/each}
		</dl>
	</section>
{/snippet}

<span class="back"><span aria-hidden="true">←</span> Formulary</span>
<header>
	<div class="text">
		<p class="eyebrow">NDC <span class="mono">{ndc}</span></p>
		<h1>
			{#if title}{title}{:else}<Bone w="58%" h="0.85em" />{/if}
		</h1>
		<p class="meta"><Bone w="20rem" h="0.7rem" /></p>
	</div>
	<div class="actions"><Bone w="9.5rem" h="2.25rem" /><Bone w="2.25rem" h="2.25rem" /></div>
</header>

<div class="detail-grid">
	<div class="detail-column">
		{@render card(7)}
		{@render card(3)}
	</div>
	<div class="detail-column">
		{@render card(7)}
		{@render card(4)}
	</div>
	{#each ['14rem', '8rem'] as w, i (i)}
		<section class="detail-section wide">
			<div class="head"><Bone {w} h="0.75rem" /></div>
			<Bone w="40%" h="0.65rem" />
		</section>
	{/each}
</div>

<style>
	.back {
		display: inline-flex;
		gap: 0.4rem;
		margin-bottom: var(--space-4);
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-3) var(--space-6);
		margin-bottom: var(--space-5);
	}

	.text {
		flex: 1 1 24rem;
	}

	.eyebrow {
		display: flex;
		gap: var(--space-2);
		margin: 0 0 var(--space-1);
		color: var(--color-ink-faint);
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.mono {
		color: var(--color-ink-muted);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		letter-spacing: 0;
	}

	h1 {
		display: flex;
		align-items: center;
		min-height: 1.25em;
		margin: 0;
		font-size: var(--text-xl);
		line-height: 1.25;
	}

	.meta {
		margin: var(--space-2) 0 0;
	}

	.actions {
		display: flex;
		gap: var(--space-2);
		margin-left: auto;
	}

	.head {
		margin-bottom: var(--space-4);
	}

	dl {
		display: grid;
		grid-template-columns: 7.5rem minmax(0, 1fr);
		gap: var(--space-3) var(--space-4);
		margin: 0;
	}
</style>
