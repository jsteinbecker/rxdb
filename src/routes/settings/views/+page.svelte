<!--
@component
`/settings/views`: the formulary's saved views and their hierarchy.

Lists the saved views beside a `HierarchyBuilder` for the open one; a view can be created,
renamed, duplicated, made the default or deleted. Posts to `?/saveView`, `?/deleteView`
and `?/defaultView`.
-->
<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { Badge, Button, Card } from '#lib/components/ui/index.ts';
	import { DEFAULT_LEVELS, levelLabel } from '#lib/formulary/hierarchy.ts';
	import HierarchyBuilder from '#lib/components/HierarchyBuilder.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';

	let { data, form }: PageProps = $props();

	// Editable copies, re-synced from the server after each save.
	const initial = untrack(() => data);
	// The builder keeps its draft across saves so a view can be tweaked and saved again.
	let levels = $state<string[]>([
		...(initial.settings.views.find((view) => view.name === initial.settings.defaultView)
			?.levels ?? initial.settings.defaultLevels)
	]);
	let savingView = $state(false);
	/** The saved view open in the builder, or null for a new one. */
	let editing = $state<string | null>(
		initial.settings.views.find((view) => view.name === initial.settings.defaultView)?.name ?? null
	);
	let viewName = $state(editing ?? '');
	// What the open view looked like when loaded, to tell whether there is anything to save.
	let savedLevels = $state<string[]>([...levels]);
	let savedName = $state(viewName);
	const dirty = $derived(
		viewName.trim() !== savedName || levels.join(',') !== savedLevels.join(',')
	);

	function openView(name: string | null) {
		const view = data.settings.views.find((other) => other.name === name);
		editing = view?.name ?? null;
		viewName = savedName = view?.name ?? '';
		levels = [...(view?.levels ?? DEFAULT_LEVELS)];
		savedLevels = view ? [...view.levels] : [];
	}
</script>

<SettingsSection slug="views">
	{#snippet description()}
		<p>
			A view is a way of grouping the formulary, such as by route and then ingredient. The default
			view is the one the formulary opens with; the others are a click away on the formulary page.
		</p>
	{/snippet}
		<Card title="Saved views">
			{#snippet actions()}
				<Button size="sm" onclick={() => openView(null)}>+ New view</Button>
			{/snippet}
			<div class="views-layout">
				<ul class="views" aria-label="Saved views">
					{#each data.settings.views as view (view.name)}
						{@const isDefault = view.name === data.settings.defaultView}
						<li class:selected={editing === view.name}>
							<button
								type="button"
								class="view-pick"
								aria-current={editing === view.name}
								onclick={() => openView(view.name)}
							>
								<span class="desc">
									{view.name}
									{#if isDefault}<Badge tone="accent" style="margin-left: 0.35rem">Default</Badge>{/if}
									<span class="small">
										{view.levels.map(levelLabel).join(' › ') || 'Flat package list'}
									</span>
								</span>
							</button>
						</li>
					{:else}
						<li class="empty">No views yet — the formulary opens as a flat package list.</li>
					{/each}
					{#if editing === null}
						<li class="selected new"><span class="desc">New view <span class="small">Unsaved</span></span></li>
					{/if}
				</ul>

				<form
					class="view-builder"
					method="POST"
					action="?/saveView"
					use:enhance={({ action }) => {
						savingView = true;
						return async ({ update, result }) => {
							await update({ reset: false });
							savingView = false;
							if (result.type !== 'success') return;
							if (action.search === '?/deleteView') openView(data.settings.defaultView);
							else if (action.search === '?/saveView') {
								editing = savedName = viewName.trim();
								savedLevels = [...levels];
							}
						};
					}}
				>
					<input type="hidden" name="levels" value={levels.join(',')} />
					<input type="hidden" name="originalName" value={editing ?? ''} />
					<div class="row editor-head">
						<label class="field grow">
							<span class="field-label">{editing === null ? 'Name the new view' : 'View name'}</span>
							<input
								name="viewName"
								bind:value={viewName}
								maxlength="80"
								required
								placeholder="e.g. By route, then ingredient"
							/>
						</label>
						{#if dirty}<span class="unsaved" role="status">Unsaved changes</span>{/if}
					</div>

					<HierarchyBuilder bind:levels />

					<div class="row editor-actions">
						<Button variant="primary" disabled={savingView || !viewName.trim() || !dirty}>
							{savingView ? 'Saving…' : editing === null ? 'Create view' : 'Save changes'}
						</Button>
						{#if editing !== null && dirty}
							<Button type="button" variant="ghost" onclick={() => openView(editing)}>Discard</Button>
						{/if}
						{#if editing !== null}
							<Button
								type="button"
								onclick={() => {
									const base = viewName.trim() || 'View';
									editing = null;
									viewName = `${base} copy`;
									savedLevels = [];
									savedName = '';
								}}>Duplicate</Button
							>
						{/if}
						<Button type="button" variant="ghost" onclick={() => (levels = [...DEFAULT_LEVELS])}>
							Reset levels
						</Button>
						<span class="spacer"></span>
						{#if editing !== null && editing !== data.settings.defaultView}
							<Button type="submit" formaction="?/defaultView" formnovalidate>
								Make default
							</Button>
						{/if}
						{#if editing !== null}
							<Button
								type="submit"
								variant="danger"
								formaction="?/deleteView"
								formnovalidate
								onclick={(event: MouseEvent) => {
									if (!confirm(`Delete the view “${editing}”?`)) event.preventDefault();
								}}>Delete</Button
							>
						{/if}
					</div>
					{#if form?.section === 'views'}
						{#if form.message}
							<p class="notice error" role="alert">{form.message}</p>
						{:else if form.savedView}
							<p class="notice" role="status">Saved “{form.savedView}”.</p>
						{/if}
					{/if}
				</form>
			</div>
		</Card>

</SettingsSection>

<style>
	.views-layout {
		display: grid;
		grid-template-columns: minmax(12rem, 15rem) 1fr;
		gap: var(--space-4);
	}
	@media (max-width: 720px) {
		.views-layout {
			grid-template-columns: 1fr;
		}
	}
	.views {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--space-1);
		align-content: start;
	}
	.views li {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-surface);
	}
	.views li:hover {
		border-color: var(--color-border-strong);
	}
	.views li.selected {
		border-color: var(--color-accent-ink);
		background: var(--color-accent-soft);
	}
	.views li.new {
		padding: var(--space-2) var(--space-3);
		border-style: dashed;
	}
	.views li.empty {
		border: 0;
		background: none;
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	.view-pick {
		display: block;
		width: 100%;
		border: 0;
		background: none;
		padding: var(--space-2) var(--space-3);
		text-align: left;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.desc {
		display: block;
		min-width: 0;
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
	}
	.small {
		display: block;
		margin-top: 0.15rem;
		color: var(--color-ink-muted);
		font-size: var(--text-xs);
		font-weight: var(--weight-regular);
	}
	.view-builder {
		min-width: 0;
		padding: var(--space-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--color-bg);
	}
	.row {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		flex-wrap: wrap;
	}
	.editor-head {
		align-items: flex-end;
		margin-bottom: var(--space-3);
	}
	.grow {
		flex: 1;
	}
	.unsaved {
		color: var(--color-warning-ink);
		font-size: var(--text-xs);
		font-weight: var(--weight-bold);
	}
	.editor-actions {
		margin-top: var(--space-4);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border);
	}
	.spacer {
		flex: 1;
	}
	.notice {
		margin-top: var(--space-3);
	}
</style>
