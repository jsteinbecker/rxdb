<!--
@component
The top of a record page (a package, an ingredient, a labeler) while it loads: the
"← Formulary" link, then a compact header with the record's kind and code as eyebrow,
the title (the clicked link's text, else a bone) and bone lines for its description.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Bone from '../Bone.svelte';
	import TextLine from '../TextLine.svelte';
	import PageHeader from '../../PageHeader.svelte';

	let {
		eyebrow,
		title = '',
		bone = '50%',
		lines = [],
		actions = false
	} = $props<{
		/** The record's kind and code, known from the URL. */
		eyebrow: Snippet;
		/** The clicked link's text, when it names the record. */
		title?: string;
		/** Width of the title's bone when there is no title. */
		bone?: string;
		/** Widths of the description lines under the title. */
		lines?: string[];
		/** Whether the page has a ⋯ actions menu beside the title. */
		actions?: boolean;
	}>();
</script>

{#snippet titleBone()}<h1><Bone w={bone} h="0.85em" /></h1>{/snippet}
{#snippet menu()}<Bone w="2.2rem" h="2.2rem" />{/snippet}

<span class="back"><span aria-hidden="true">←</span> Formulary</span>
<PageHeader compact title={title || titleBone} {eyebrow} actions={actions ? menu : undefined}>
	{#each lines as w, i (i)}<p><TextLine {w} /></p>{/each}
</PageHeader>

<style>
	.back {
		display: inline-flex;
		gap: 0.4rem;
		margin-bottom: 1.5rem;
		color: #3464a5;
		font-weight: 650;
	}

	h1 {
		height: 1.25em;
		display: flex;
		align-items: center;
	}
</style>
