<!--
@component
`/settings/equivalence`: values that should read as one node in the formulary hierarchy.

Streams the formulary's current values, then renders `EquivalenceGroups` to add, edit and
remove groups. Posts to `?/saveGroup`, `?/saveGroups` and `?/deleteGroup`.
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import Bone from '#lib/components/loading/Bone.svelte';
      import {Card} from '#lib/components/ui/index.ts';
      import EquivalenceGroups from '#lib/components/EquivalenceGroups.svelte';
      import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

      let { data, form }: PageProps = $props();

	// Each successful action streams fresh facets. Keep the editor and its
	// selected attribute mounted while the next set is loading.
	let facets = $state.raw<Awaited<PageProps['data']['facets']>>();
	let loadFailed = $state(false);
	$effect(() => {
		let active = true;
		loadFailed = false;
		data.facets.then(
			(next) => {
				if (active) facets = next;
			},
			() => {
				if (active) loadFailed = true;
			}
		);
		return () => {
			active = false;
		};
	});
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
		{#if loadFailed}
			<p role="alert">Could not load current formulary values. Reload the page to try again.</p>
		{/if}
		{#if facets}
			<EquivalenceGroups
				groups={data.settings.equivalenceGroups}
				values={facets.dimensionValues}
				message={form && 'message' in form ? form.message : null}
				savedGroup={form && 'savedGroup' in form ? form.savedGroup : null}
			/>
		{:else if !loadFailed}
			<div class="loading" aria-busy="true"><Bone h="2.25rem" /><Bone h="2.25rem" w="70%" /></div>
		{/if}
	</Card>
</SettingsSection>

<style>
	.loading {
		display: grid;
		gap: var(--space-2);
	}
</style>
