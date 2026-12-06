<!--
@component
Loading stand-in for Settings: its header, the database-size card and the General card,
at the page's single 760px column.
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
	<p>{#if scopeName}Preferences for {scopeName}.{:else}<TextLine w="14rem" />{/if}</p>
</PageHeader>

<section class="card">
	<h2>Database size</h2>
	<Bone w="5.5rem" h="1.5rem" />
	<div class="stack">{#each ['70%', '62%', '55%', '48%', '40%'] as w, i (i)}<Bone {w} h="0.75rem" />{/each}</div>
	<Bone w="14rem" h="0.65rem" />
</section>

<section class="card">
	<h2>General</h2>
	<Bone w="8rem" h="0.8rem" />
	<Bone w="100%" h="2.4rem" />
	{#each ['16rem', '22rem'] as w, i (i)}
		<div class="check"><Bone w="1rem" h="1rem" /><Bone {w} h="0.8rem" /></div>
	{/each}
</section>

<style>
	.card {
		display: grid;
		gap: 0.75rem;
		margin-bottom: 1.25rem;
		padding: 1.25rem;
		border: 1px solid #e3e8ee;
		border-radius: 0.75rem;
		background: #fff;
	}

	h2 {
		margin: 0;
		font-size: 1.05rem;
	}

	.stack {
		display: grid;
		gap: 0.5rem;
	}

	.check {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem 0;
	}
</style>
