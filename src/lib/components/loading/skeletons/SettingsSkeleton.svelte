<!--
@component
Loading stand-in for Settings: its header, the section sidebar and one section's cards,
in the settings layout's two columns.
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

<PageHeader title="Settings">
	<p>
		{#if scopeName}Preferences for {scopeName}.{:else}<TextLine w="14rem" />{/if}
	</p>
</PageHeader>

<div class="layout">
	<div class="nav">
		{#each [3, 3, 1] as count, group (group)}
			<div class="group">
				<Bone w="5rem" h="0.6rem" />
				{#each { length: count }, i (i)}<Bone w="100%" h="2.4rem" />{/each}
			</div>
		{/each}
	</div>
	<div class="content">
		<Bone w="9rem" h="1.5rem" />
		<Bone w="16rem" h="0.8rem" />
		{#each [2, 2] as rows, i (i)}
			<section class="card">
				<Bone w="7rem" h="0.9rem" />
				{#each { length: rows }, r (r)}
					<div class="check"><Bone w="1rem" h="1rem" /><Bone w="{60 - r * 12}%" h="0.8rem" /></div>
				{/each}
			</section>
		{/each}
	</div>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr);
		gap: var(--space-8);
		margin-top: var(--space-4);
	}
	.nav,
	.group,
	.content {
		display: grid;
		gap: var(--space-2);
		align-content: start;
	}
	.nav {
		gap: var(--space-5);
	}
	.content {
		max-width: 52rem;
	}
	.card {
		display: grid;
		gap: var(--space-3);
		margin-top: var(--space-4);
		padding: var(--space-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--color-surface);
	}
	.check {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	@media (max-width: 860px) {
		.layout {
			grid-template-columns: 1fr;
		}
		.nav {
			display: none;
		}
	}
</style>
