<!--
@component
`/settings/equivalence`: values that should read as one node in the formulary hierarchy.

Streams the formulary's current values, then renders `EquivalenceGroups` to add, edit and
remove groups. Posts to `?/saveGroup`, `?/saveGroups` and `?/deleteGroup`.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import Bone from '#lib/components/loading/Bone.svelte';
	import { Card } from '#lib/components/ui/index.ts';
	import EquivalenceGroups from '#lib/components/EquivalenceGroups.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

	let { data, form }: PageProps = $props();
</script>

<SettingsSection slug="equivalence">
	{#snippet description()}
		<p>
			Values that should read as one node wherever the hierarchy splits on that attribute, such as
			“Tablet, Coated” and “Tablet, Film Coated” both shown as “Tablet, Coated”.
		</p>
		<p>
			Spellings that differ only in case, punctuation, word order, plurals or common abbreviations
			already match on their own.
		</p>
	{/snippet}
	<Card title="Groups">
		{#await data.facets}
			<div class="loading" aria-busy="true"><Bone h="2.25rem" /><Bone h="2.25rem" w="70%" /></div>
		{:then facets}
			<EquivalenceGroups
				groups={data.settings.equivalenceGroups}
				values={facets.dimensionValues}
				message={form && 'message' in form ? form.message : null}
				savedGroup={form && 'savedGroup' in form ? form.savedGroup : null}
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
