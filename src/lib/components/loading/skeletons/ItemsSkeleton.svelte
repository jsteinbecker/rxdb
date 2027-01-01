<!--
@component
Loading stand-in for Loaded items: the header with its fixed description, the ledger of
counts, and the sheet of load rows.
-->
<script lang="ts">
      import Bone from '../Bone.svelte';
      import PageHeader from '../../PageHeader.svelte';

      interface Props {
		/** The formulary's name, carried over from the page being left; '' shows a bone. @default '' */
		scopeName?: string;
	}
	let { scopeName = '' }: Props = $props();
	const widths = ['46%', '38%', '52%', '34%', '44%', '40%', '50%'];
</script>

<PageHeader title="Loaded items">
	{#snippet eyebrow()}{#if scopeName}{scopeName}{:else}<Bone w="9rem" h="0.8em" />{/if}{/snippet}
	<p>
		Each row is one load, at the level it was loaded. Removing a concept takes off every package it
		brought in; removing an NDC takes off just that package.
	</p>
</PageHeader>

<dl class="ledger">
	{#each ['Loads', 'Packages linked', 'Excluded'] as label (label)}
		<div>
			<dt>{label}</dt>
			<dd><Bone w="2.5rem" h="1.4rem" /></dd>
		</div>
	{/each}
	<div class="ledger-action"><Bone w="6.2rem" h="2rem" /></div>
</dl>

<section class="sheet">
	<div class="bar">
		<Bone w="15rem" h="2rem" />
		<Bone w="12rem" h="1rem" />
	</div>
	<div class="head"><Bone w="0.9rem" h="0.9rem" /><Bone w="2.5rem" h="0.6rem" /></div>
	{#each widths as w, i (i)}
		<div class="row">
			<Bone w="0.9rem" h="0.9rem" />
			<div class="stack"><Bone {w} h="0.85rem" /><Bone w="8rem" h="0.6rem" /></div>
			<Bone w="1.5rem" h="0.8rem" class="push" />
			<Bone w="4rem" h="0.8rem" />
		</div>
	{/each}
</section>

<style>
	h1 {
		height: 1.15em;
		display: flex;
		align-items: center;
	}

	.ledger {
		display: flex;
		flex-wrap: wrap;
		align-items: stretch;
		margin: 2rem 0 1.25rem;
		border-top: 2px solid #1b2430;
		border-bottom: 1px solid #e3e8ee;
	}

	.ledger > div {
		padding: 0.75rem 1.5rem 0.75rem 0;
		margin-right: 1.5rem;
		border-right: 1px solid #e3e8ee;
	}

	dt {
		color: #7a8594;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	dd {
		display: flex;
		align-items: center;
		height: 1.9rem;
		margin: 0.15rem 0 0;
		font-size: 1.6rem;
	}

	.ledger .ledger-action {
		margin: 0 0 0 auto;
		padding-right: 0;
		border: 0;
		display: flex;
		align-items: center;
	}

	.sheet {
		border: 1px solid #e3e8ee;
		border-radius: 0.75rem;
		background: white;
		box-shadow:
			0 1px 2px rgb(27 36 48 / 4%),
			0 8px 24px -12px rgb(27 36 48 / 10%);
	}

	.bar,
	.head,
	.row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid #e3e8ee;
	}

	.bar {
		min-height: 3.25rem;
		box-sizing: border-box;
	}

	.row {
		padding: 0.6rem 0.75rem;
	}

	.row:last-child {
		border-bottom: 0;
	}

	.stack {
		display: grid;
		gap: 0.35rem;
		flex: 1;
	}

	@media (max-width: 640px) {
		.ledger > div {
			padding-right: 0.9rem;
			margin-right: 0.9rem;
		}
	}
</style>
