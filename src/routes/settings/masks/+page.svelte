<!--
@component
`/settings/masks`: every import mask, the rules that keep matching packages off formulary items.

Explains how masks apply (item masks are made on `/formulary/items/[id]`; ones added here act on every item), then renders `ImportMaskRules` with the formulary's dose forms as
suggestions. Posts to `?/saveMask`, `?/toggleMask` and `?/deleteMask`.
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import Bone from '#lib/components/loading/Bone.svelte';
      import {Card} from '#lib/components/ui/index.ts';
      import ImportMaskRules from '#lib/components/settings/ImportMaskRules.svelte';
      import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

      let { data, form }: PageProps = $props();
</script>

<SettingsSection slug="masks">
	{#snippet description()}
		<p>
			Masks keep matching packages off formulary items, such as the 40.5 g pharmacy bulk vials of
			piperacillin and tazobactam, or every ADD-Vantage vial and bag. Most masks belong to one item
			or a few sibling items and are made on the item’s page, where you can pick from its own
			packages and see what will be removed. Masks made here apply to every item.
		</p>
		<p>
			A mask acts each time an item is added or refreshed, and saving one on an item’s page removes
			the packages it matches right away. A property the sources never gave, such as a size the
			packaging text didn’t state, never matches, so a gap in the data doesn’t hide a package.
		</p>
	{/snippet}
	<Card title="Masks">
		{#await data.facets}
			<div class="loading" aria-busy="true"><Bone h="2.25rem" /><Bone h="2.25rem" w="70%" /></div>
		{:then facets}
			<ImportMaskRules
				masks={data.settings.importMasks}
				doseForms={facets.dimensionValues.doseForm?.map((value) => value.label) ?? []}
				message={form && 'message' in form ? form.message : null}
			/>
		{/await}
	</Card>
</SettingsSection>

<style>
	.loading {
		display: grid;
		gap: var(--space-2);
	}
</style>
