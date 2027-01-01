<!--
@component
Loading stand-in for a formulary item: compact header with its level eyebrow and Refresh
action, the row of stat tiles, then the identity band beside the content panels.
-->
<script lang="ts">
      import Bone from '../Bone.svelte';
      import TextLine from '../TextLine.svelte';
      import PageHeader from '../../PageHeader.svelte';

      interface Props {
		/** The item's name from the clicked link; '' shows a bone. @default '' */
		title?: string;
	}
	let { title = '' }: Props = $props();
</script>

{#snippet heading()}<h1>
		{#if title}{title}{:else}<Bone w="52%" h="0.85em" />{/if}
	</h1>{/snippet}

<PageHeader compact title={heading}>
	{#snippet eyebrow()}<TextLine w="4.5rem" inline />{/snippet}
	{#snippet actions()}<Bone w="6rem" h="2rem" />{/snippet}
	<!-- The page always renders its (often empty) description box; so does this. -->
	<span hidden></span>
</PageHeader>

<dl class="stats">
	{#each ['4rem', '5rem', '2rem', '6rem', '8rem'] as w, i (i)}
		<div>
			<dt><Bone w="3.5rem" h="0.6rem" /></dt>
			<dd class:big={i === 2}><Bone {w} h={i === 2 ? '1.3rem' : '0.9rem'} /></dd>
		</div>
	{/each}
</dl>

<div class="layout">
	<aside class="identity">
		<div class="brands">
			<Bone w="4rem" h="0.6rem" class="dark" />
			<Bone w="90%" h="1rem" class="dark" />
			<Bone w="60%" h="1rem" class="dark" />
		</div>
		{#each [0, 1] as i (i)}
			<div class="field"><Bone w="5rem" h="0.6rem" /><Bone w="70%" h="0.85rem" /></div>
		{/each}
	</aside>
	<div class="content">
		{#each [5, 3] as rows, p (p)}
			<section class="panel">
				<div class="head"><Bone w="7rem" h="1rem" /><Bone w="4rem" h="0.8rem" /></div>
				{#each Array(rows) as _, i (i)}
					<div class="row">
						<Bone w="7.5rem" h="0.85rem" /><Bone
							w={['60%', '48%', '66%', '52%', '58%'][i]}
							h="0.85rem"
						/>
					</div>
				{/each}
			</section>
		{/each}
	</div>
</div>

<style>
	/* The real title row carries an edit pencil, which makes it a little taller than one line. */
	h1 {
		height: 2.25rem;
		display: flex;
		align-items: center;
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
		gap: 0.75rem;
		margin: 0 0 1.5rem;
	}

	.stats > div {
		border: 1px solid #e3e8ee;
		border-radius: 0.75rem;
		background: white;
		padding: 0.75rem 1rem;
		min-width: 0;
	}

	dt {
		display: flex;
		align-items: center;
		height: 0.8rem;
	}

	dd {
		display: flex;
		align-items: center;
		height: 1.2rem;
		margin: 0.35rem 0 0;
	}

	/* The package count shows large, which sets the row's height. */
	dd.big {
		height: 1.8rem;
		margin-top: 0.1rem;
	}

	.layout {
		display: grid;
		grid-template-columns: 18rem minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}

	.identity {
		overflow: hidden;
		border: 1px solid #e3e8ee;
		border-radius: 0.75rem;
		background: white;
		box-shadow:
			0 1px 2px rgb(27 36 48 / 4%),
			0 8px 24px -12px rgb(27 36 48 / 10%);
	}

	.brands,
	.field {
		display: grid;
		gap: 0.5rem;
		padding: 0.9rem 1rem;
		border-bottom: 1px solid #f0f3f6;
	}

	.brands {
		padding: 1.1rem 1rem 1.25rem;
		border-bottom: 0;
		background:
			radial-gradient(120% 140% at 0% 0%, rgb(84 128 196 / 28%), transparent 60%),
			linear-gradient(160deg, #142033, #0b111b);
	}

	.brands :global(.bone) {
		background: linear-gradient(100deg, #26344a 30%, #34445c 48%, #34445c 52%, #26344a 70%);
		background-size: 220% 100%;
	}

	.content {
		display: grid;
		gap: 1.5rem;
	}

	.panel {
		border: 1px solid #e3e8ee;
		border-radius: 0.75rem;
		background: white;
		padding: 1rem 1.25rem;
	}

	.head,
	.row {
		display: flex;
		align-items: center;
		gap: 0.9rem;
	}

	.head {
		margin-bottom: 0.75rem;
	}

	.row {
		padding: 0.55rem 0;
		border-top: 1px solid #f0f3f6;
	}

	@media (max-width: 860px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
