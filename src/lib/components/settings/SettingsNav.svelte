<!--
@component
The settings area's secondary sidebar: every settings section, grouped, with the open one marked.

Reads the sections from `SETTINGS_GROUPS` and marks the current URL with `aria-current="page"`.
On narrow screens it becomes a horizontally scrolling strip of tabs above the section.
Takes no props.

Usage:
```svelte
<SettingsNav />
```
-->
<script lang="ts">
      import {page} from '$app/state';
      import {resolve} from '$app/paths';
      import {SETTINGS_GROUPS} from './sections.ts';
</script>

<nav class="settings-nav" aria-label="Settings sections">
	{#each SETTINGS_GROUPS as group (group.title)}
		<div class="group">
			<p class="group-title">{group.title}</p>
			<ul>
				{#each group.sections as section (section.slug)}
					{@const href = resolve(`/settings/${section.slug}` as '/settings/general')}
					<li>
						<a
							{href}
							aria-current={page.url.pathname === href ? 'page' : undefined}
							data-nav-title={section.label}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true"><path d={section.icon} /></svg>
							<span class="text">
								<span class="label">{section.label}</span>
								<span class="summary">{section.summary}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</nav>

<style>
	.settings-nav {
		position: sticky;
		top: calc(var(--sticky-top, 0px) + var(--space-4));
		display: grid;
		gap: var(--space-5);
	}
	.group-title {
		margin: 0 0 var(--space-2);
		padding: 0 var(--space-3);
		color: var(--color-ink-faint);
		font-size: var(--text-xs);
		font-weight: var(--weight-bold);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 2px;
	}
	a {
		display: flex;
		gap: var(--space-3);
		align-items: flex-start;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		color: var(--color-ink);
		text-decoration: none;
		border-left: 3px solid transparent;
	}
	a:hover {
		background: var(--color-neutral-bg);
		text-decoration: none;
	}
	a[aria-current='page'] {
		background: var(--color-accent-soft);
		border-left-color: var(--color-accent);
	}
	a[aria-current='page'] .label,
	a[aria-current='page'] svg {
		color: var(--color-accent-strong);
	}
	svg {
		flex: none;
		width: 1.1rem;
		height: 1.1rem;
		margin-top: 0.1rem;
		fill: none;
		stroke: var(--color-ink-muted);
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.text {
		display: grid;
		min-width: 0;
	}
	.label {
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
	}
	.summary {
		color: var(--color-ink-muted);
		font-size: var(--text-xs);
		line-height: 1.35;
	}

	@media (max-width: 860px) {
		.settings-nav {
			position: static;
			display: flex;
			gap: var(--space-1);
			overflow-x: auto;
			padding-bottom: var(--space-2);
			border-bottom: 1px solid var(--color-border);
		}
		.group {
			display: contents;
		}
		.group-title,
		.summary {
			display: none;
		}
		ul {
			display: flex;
		}
		a {
			white-space: nowrap;
			border-left: 0;
			border-bottom: 2px solid transparent;
			border-radius: var(--radius-md) var(--radius-md) 0 0;
		}
		a[aria-current='page'] {
			border-bottom-color: var(--color-accent);
		}
	}
</style>
