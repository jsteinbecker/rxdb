<!--
@component
Loading stand-in for the formulary's admin lists (dosable components, class rules, local
concepts, quarantine): the page's own title, bone lines for its count sentence, and either
ruled list rows or a table, whichever the page uses.
-->
<script lang="ts">
      import Bone from '../Bone.svelte';
      import TextLine from '../TextLine.svelte';
      import PageHeader from '../../PageHeader.svelte';

      interface Props {
		/** The page's title, or '' when only the load knows it. */
		title: string;
		/** A crumb line over the title ("Dosable components /"). @default '' */
		crumb?: string;
		/** CSS widths of the description's lines. @default ['min(40rem, 100%)'] */
		lines?: string[];
		/** A table of rows; otherwise a ruled list. @default true */
		table?: boolean;
	}
	let { title, crumb = '', lines = ['min(40rem, 100%)'], table = true }: Props = $props();
	const widths = ['58%', '44%', '66%', '50%', '62%', '40%'];
</script>

{#snippet titleBone()}<h1><Bone w="40%" h="0.8em" /></h1>{/snippet}

{#if crumb}<p class="crumbs">{crumb} /</p>{/if}
<PageHeader title={title || titleBone}>
	<p>
		{#each lines as w, i (i)}<TextLine {w} />{/each}
	</p>
</PageHeader>

{#if table}
	<div class="table">
		<div class="row head">
			{#each [0, 1, 2, 3] as i (i)}<Bone w="4rem" h="0.6rem" />{/each}
		</div>
		{#each widths as w, i (i)}
			<div class="row">
				<Bone w="7rem" h="0.8rem" /><Bone {w} h="0.8rem" /><Bone w="6rem" h="0.8rem" /><Bone
					w="5rem"
					h="0.8rem"
				/>
			</div>
		{/each}
	</div>
{:else}
	<div class="filters"><Bone w="min(20rem, 100%)" h="2.3rem" /><Bone w="8rem" h="2.3rem" /></div>
	<ul class="list">
		{#each widths as w, i (i)}<li><Bone {w} h="0.9rem" /><Bone w="7rem" h="0.75rem" /></li>{/each}
	</ul>
{/if}

<style>
	h1 {
		height: 1.15em;
		display: flex;
		align-items: center;
	}

	.crumbs {
		margin: 0 0 0.25rem;
		font-size: 0.85rem;
		color: #5c6777;
	}

	.table {
		background: #fff;
	}

	.row {
		display: grid;
		grid-template-columns: 8rem minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
		gap: 1rem;
		padding: 0.6rem 0.5rem;
		border-bottom: 1px solid #e3e8ee;
	}

	.filters {
		display: flex;
		gap: 0.5rem;
		margin: 0 0 1rem;
	}

	.list {
		margin: 0;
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
