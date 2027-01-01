<!--
@component
Loading stand-in for the compounds list: its header, the new-compound row as it will
render, and ruled list rows.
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

<PageHeader title="Compounds">
	<p>
		{#if scopeName}{scopeName}{:else}<TextLine w="9rem" />{/if}
	</p>
</PageHeader>

<div class="new">
	<span class="route">Route <Bone w="6rem" h="2.1rem" /></span>
	<button disabled>+ Compound</button>
	<span class="hint">Named automatically from its components — rules in Settings.</span>
</div>

<ul class="list">
	{#each ['14rem', '18rem', '11rem', '16rem'] as w, i (i)}
		<li><Bone {w} h="0.9rem" /><Bone w="6rem" h="0.75rem" /></li>
	{/each}
</ul>

<style>
	.new {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 1.5rem 0 0.5rem;
	}

	.route {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: #5c6777;
		font-size: 0.9rem;
	}

	.hint {
		color: #5c6777;
		font-size: 0.85rem;
	}

	button {
		padding: 0.55rem 0.9rem;
		border: 0;
		border-radius: 8px;
		background: #3464a5;
		color: #fff;
		font: inherit;
		font-weight: 650;
	}

	.list {
		margin: 1.25rem 0 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid #e3e7ee;
	}

	.list li {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		height: 1.25rem;
		padding: 0.7rem 0;
		border-bottom: 1px solid #e3e7ee;
	}
</style>
