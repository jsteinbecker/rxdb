<!--
@component
The settings area's frame around every `/settings/*` section.

Shows the page header, the `SettingsNav` secondary sidebar of sections, and the open section
beside it. Loads the formulary's name and settings for every section, and imports the shared
settings form styles (`settings.css`).
-->
<script lang="ts">
	import type { LayoutProps } from './$types';
	import '#lib/styles/settings.css';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import SettingsNav from '#lib/components/settings/SettingsNav.svelte';

	let { data, children }: LayoutProps = $props();
</script>

<main>
	<PageHeader title="Settings">
		<p>Preferences for {data.scope.name}.</p>
	</PageHeader>

	<div class="settings-layout">
		<SettingsNav />
		<div class="settings-content">
			{@render children()}
		</div>
	</div>
</main>

<style>
	main {
		--page-width: 1120px;
	}
	.settings-layout {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr);
		gap: var(--space-8);
		align-items: start;
		margin-top: var(--space-4);
	}
	.settings-content {
		min-width: 0;
		max-width: 52rem;
	}
	@media (max-width: 860px) {
		.settings-layout {
			grid-template-columns: 1fr;
			gap: var(--space-4);
		}
	}
</style>
