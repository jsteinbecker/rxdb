<!--
@component
`/settings/masks`: import masks, rules that keep matching packages off the formulary on load.

Explains how masks apply, then renders `ImportMaskRules` with the formulary's dose forms as
suggestions. Posts to `?/saveMask`, `?/toggleMask` and `?/deleteMask`.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import Bone from '#lib/components/loading/Bone.svelte';
	import { Card } from '#lib/components/ui/index.ts';
	import ImportMaskRules from '#lib/components/settings/ImportMaskRules.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

	let { data, form }: PageProps = $props();
</script>

<SettingsSection slug="masks">
	{#snippet description()}
		<p>
			When a drug or package is added to the formulary, packages matching any mask that is on are
			skipped, for example large-volume bags, pharmacy bulk packages or unit-dose packs of 100.
			The add notice counts how many were masked.
		</p>
		<p>
			Masks act on load only: packages already linked stay until removed. A property the sources
			never gave, such as a size that couldn’t be read from the packaging text, never matches, so
			a gap in the data doesn’t hide a package.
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
