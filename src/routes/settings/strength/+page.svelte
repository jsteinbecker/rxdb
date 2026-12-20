<!--
@component
`/settings/strength`: ingredients whose strength is shown in special terms (percent, ratio).

Streams the formulary's ingredients, dose forms and stored strengths, then renders
`StrengthStyleRules` to add, edit and remove rules with a live preview. Posts to
`?/saveStrengthStyle` and `?/deleteStrengthStyle`.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import Bone from '#lib/components/loading/Bone.svelte';
	import { Card } from '#lib/components/ui/index.ts';
	import StrengthStyleRules from '#lib/components/StrengthStyleRules.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

	let { data, form }: PageProps = $props();
</script>

<SettingsSection slug="strength">
	{#snippet description()}
		<p>
			Show some ingredients’ strength in special terms, such as sodium chloride as “0.9%” or
			epinephrine with lidocaine as “1:100,000”. This changes names, package titles, the hierarchy
			and ingredient tables everywhere; stored strengths stay as they are.
		</p>
		<p>
			A rule naming companion ingredients or a dose form wins over a broader one, and an item’s own
			strength style wins over every rule.
		</p>
	{/snippet}
	<Card title="Rules">
		{#await data.facets}
			<div class="loading" aria-busy="true"><Bone h="2.25rem" /><Bone h="2.25rem" w="70%" /></div>
		{:then facets}
			<StrengthStyleRules
				rules={data.settings.strengthStyles}
				ingredients={facets.dimensionValues.ingredient?.map((value) => value.label) ?? []}
				doseForms={facets.dimensionValues.doseForm?.map((value) => value.label) ?? []}
				samples={facets.strengthSamples}
				equivalenceGroups={data.settings.equivalenceGroups}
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
