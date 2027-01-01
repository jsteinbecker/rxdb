<!--
@component
Loading stand-in for one compound: the compact title bar (name, component count, route,
actions on the right) and the components card.
-->
<script lang="ts">
      import Bone from '../Bone.svelte';
      import PageHeader from '../../PageHeader.svelte';

      interface Props {
		/** The compound's name from the clicked link; '' shows a bone. @default '' */
		name?: string;
	}
	let { name = '' }: Props = $props();
</script>

<PageHeader compact>
	{#snippet title()}
		<div class="titlebar">
			<h1>
				{#if name}{name}{:else}<Bone w="14rem" h="0.85em" />{/if}
			</h1>
			<Bone w="6rem" h="0.85rem" />
			<Bone w="7rem" h="1.6rem" />
			<span class="actions"
				><Bone w="8rem" h="2.1rem" /><Bone w="5.5rem" h="2.1rem" /><Bone w="2rem" h="2rem" /></span
			>
		</div>
	{/snippet}
	<!-- The page always renders its (often empty) description box; so does this. -->
	<span hidden></span>
</PageHeader>

<section class="card">
	<div class="card-head"><Bone w="8rem" h="0.85rem" /><Bone w="5rem" h="0.85rem" /></div>
	{#each [0, 1, 2] as i (i)}
		<div class="row">
			<div class="stack">
				<Bone w={['60%', '48%', '54%'][i]} h="0.9rem" /><Bone w="9rem" h="0.7rem" />
			</div>
			<Bone w="6rem" h="2rem" />
			<Bone w="6rem" h="2rem" />
			<Bone w="5rem" h="0.9rem" />
		</div>
	{/each}
</section>

<style>
	.titlebar {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
		min-height: 2.25rem;
	}

	h1 {
		display: flex;
		align-items: center;
		margin: 0;
		font-size: 1.6rem;
		line-height: 1.25;
		letter-spacing: -0.01em;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-left: auto;
	}

	.card {
		margin: 1rem 0;
		border: 1px solid #dfe3ec;
		border-left: 4px solid #4b45a8;
		border-radius: 10px;
		background: #fff;
	}

	.card-head {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		padding: 0.75rem 1rem;
		background: #f7f7fc;
		border-bottom: 1px solid #e3e7ee;
		border-radius: 6px 10px 0 0;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(14rem, 1.6fr) minmax(9rem, 1fr) minmax(9rem, 1fr) minmax(
				6rem,
				0.8fr
			);
		align-items: center;
		gap: 1rem;
		padding: 0.75rem 1rem;
	}

	.row + .row {
		border-top: 1px solid #eef0f5;
	}

	.stack {
		display: grid;
		gap: 0.4rem;
	}
</style>
