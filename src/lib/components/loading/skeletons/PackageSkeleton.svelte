<!--
@component
Loading stand-in for an NDC page: the record header, then the package detail's ruled
three-column grid of labeled facts and its full-width sections.
-->
<script lang="ts">
	import Bone from '../Bone.svelte';
	import RecordHeader from './RecordHeader.svelte';

	let { ndc, title = '' } = $props<{ ndc: string; title?: string }>();
	const widths = ['60%', '45%', '70%', '38%', '55%', '50%', '64%'];
</script>

<RecordHeader {title} bone="58%" lines={['14rem', '9rem']} actions>
	{#snippet eyebrow()}NDC · <span class="mono">{ndc}</span>{/snippet}
</RecordHeader>

<div class="detail">
	{#each ['Package', 'Status and regulatory', 'Pill'] as _, c (c)}
		<section>
			<Bone w="9rem" h="0.7rem" />
			<dl>
				{#each widths as w, i (i)}<Bone w="5.5rem" h="0.6rem" /><Bone {w} h="0.6rem" />{/each}
			</dl>
		</section>
	{/each}
	{#each ['12rem', '8rem'] as w, i (i)}
		<section class="wide"><Bone {w} h="0.7rem" /><Bone w="40%" h="0.6rem" /></section>
	{/each}
</div>

<style>
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		letter-spacing: 0.02em;
	}

	.detail {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 1rem 1.5rem;
		padding-top: 0.75rem;
		border-top: 1px solid #e3e8ee;
	}

	section {
		display: grid;
		align-content: start;
		gap: 0.75rem;
	}

	.wide {
		grid-column: 1 / -1;
	}

	dl {
		display: grid;
		grid-template-columns: 7rem minmax(0, 1fr);
		gap: 0.45rem 0.75rem;
		margin: 0;
	}

	@media (max-width: 900px) {
		.detail {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
