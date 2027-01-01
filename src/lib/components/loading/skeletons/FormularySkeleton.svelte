<!--
@component
Loading stand-in for the formulary overview: its header, the "View as" bar, the filter
toolbar and a few tree groups, at the page's own sizes.
-->
<script lang="ts">
      import Bone from '../Bone.svelte';
      import TextLine from '../TextLine.svelte';
      import PageHeader from '../../PageHeader.svelte';

      interface Props {
		/** The formulary's name, carried over from the page being left; '' shows a bone. @default '' */
		scopeName?: string;
	}
	let { scopeName = '' }: Props = $props();
</script>

<PageHeader title="Formulary overview">
	{#snippet eyebrow()}{#if scopeName}{scopeName}{:else}<Bone w="9rem" h="0.8em" />{/if}{/snippet}
	<p><TextLine w="min(44rem, 100%)" /><TextLine w="12rem" /></p>
</PageHeader>

<section class="builder">
	<div class="builder-head">
		<h2>View as</h2>
		<div class="presets">
			<Bone w="9rem" h="1.75rem" />
			<Bone w="11rem" h="1.75rem" />
			<Bone w="7rem" h="1.75rem" />
			<Bone w="5rem" h="1.75rem" />
		</div>
	</div>
</section>

<div class="toolbar">
	<input type="search" placeholder="Filter by name, ingredient, NDC, labeler" disabled />
	<button class="ghost" disabled>Expand all</button>
	<button class="ghost" disabled>Collapse all</button>
</div>

{#each [4, 2, 2] as rows, g (g)}
	<div class="group">
		<Bone w="1rem" h="1rem" />
		<Bone w={['38%', '30%', '44%'][g]} h="1rem" />
		<Bone w="4rem" h="1rem" round class="push" />
	</div>
	{#each Array(rows) as _, i (i)}
		<div class="row">
			<Bone w="7rem" h="0.85rem" /><Bone w={['62%', '48%', '70%', '54%'][i]} h="0.85rem" />
		</div>
	{/each}
{/each}

<style>
	h1 {
		height: 1.15em;
		display: flex;
		align-items: center;
	}

	.builder {
		margin: 2rem 0;
		border: 1px solid #dbe1e8;
		border-radius: 0.9rem;
		background: white;
		padding: 1.1rem;
	}

	.builder-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	h2 {
		margin: 0;
		font-size: 1rem;
	}

	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.toolbar {
		display: flex;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}

	.toolbar input {
		flex: 1;
		min-width: 0;
		border: 1px solid #b9c3d0;
		border-radius: 0.55rem;
		padding: 0.6rem 0.85rem;
		font: inherit;
		background: white;
	}

	.ghost {
		border: 1px solid #cdd6e1;
		border-radius: 0.55rem;
		background: white;
		color: #204f91;
		padding: 0.45rem 0.75rem;
		font: inherit;
		font-size: 0.85rem;
		font-weight: 650;
	}

	.group,
	.row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.7rem 0.9rem;
		border-bottom: 1px solid #e6e9f0;
	}

	.group {
		margin-top: 0.5rem;
	}

	.row {
		padding-left: 2.6rem;
	}

	.row :global(.bone:nth-child(2)) {
		flex: 0 1 auto;
	}
</style>
