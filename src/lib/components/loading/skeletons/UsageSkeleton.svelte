<!--
@component
Loading stand-in for an ingredient (UNII) or labeler page: the record header, the row of
small count tiles with their real labels, and the product table.
-->
<script lang="ts">
      import Bone from '../Bone.svelte';
      import RecordHeader from './RecordHeader.svelte';

      interface Props {
		/** The ingredient's UNII, for an ingredient page. Set this or `code`. @default '' */
		unii?: string;
		/** The labeler code, for a labeler page. @default '' */
		code?: string;
		/** The record's name from the clicked link; '' shows a bone. @default '' */
		title?: string;
	}
	let { unii = '', code = '', title = '' }: Props = $props();

	const labels = $derived(
		unii
			? ['Products', 'Packages', 'As active', 'As excipient', 'As moiety']
			: ['Packages', 'Products', 'On formulary', 'NDC10 format']
	);
	const widths = ['52%', '40%', '60%', '46%', '56%', '36%', '48%', '44%'];
</script>

<RecordHeader {title} bone="42%" lines={['9rem']}>
	{#snippet eyebrow()}
		{unii ? 'Ingredient · UNII' : 'Labeler'} · <span class="mono">{unii || code}</span>
	{/snippet}
</RecordHeader>

<dl class="stats">
	{#each labels as label (label)}
		<div>
			<dt>{label}</dt>
			<dd><Bone w="1.6rem" h="1rem" /></dd>
		</div>
	{/each}
</dl>

{#if !unii}<div class="grouping"><Bone w="9rem" h="1.9rem" /></div>{/if}

<div class="table">
	<div class="row head">
		<Bone w="4rem" h="0.6rem" /><Bone w="6rem" h="0.6rem" /><Bone w="4rem" h="0.6rem" />
	</div>
	{#each widths as w, i (i)}
		<div class="row">
			<Bone {w} h="0.8rem" /><Bone w="7rem" h="0.8rem" /><Bone w="9rem" h="0.8rem" />
		</div>
	{/each}
</div>

<style>
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		letter-spacing: 0.02em;
	}

	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin: 0 0 1.25rem;
	}

	.stats div {
		background: #fff;
		border: 1px solid #e3e8ee;
		border-radius: 8px;
		padding: 0.5rem 0.9rem;
	}

	dt {
		color: #5c6777;
		font-size: 0.75rem;
	}

	dd {
		display: flex;
		align-items: center;
		height: 1.2rem;
		margin: 0;
		font-size: 1.2rem;
		line-height: 1;
		box-sizing: content-box;
		padding: 0.15rem 0;
	}

	.grouping {
		margin: 0 0 0.75rem;
	}

	.table {
		background: #fff;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
		gap: 1rem;
		padding: 0.6rem 0.5rem;
		border-bottom: 1px solid #e3e8ee;
	}
</style>
