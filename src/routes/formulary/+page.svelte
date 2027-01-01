<!--
@component
`/formulary`: the formulary overview.

Shows every package on the formulary as a tree grouped by the chosen view's hierarchy,
with filters and a "View as" bar. Posts combination-dose display choices to
`?/comboDose` and resolutions to `?/resolve`.
-->
<script lang="ts">
      import type {PageProps} from './$types';
      import {page} from '$app/state';
      import BrandedName from '#lib/components/BrandedName.svelte';
      import {formatNdc} from '#lib/catalog/ndc.ts';
      import {packageTitle} from '#lib/catalog/package-title.ts';
      import {orderNameIngredients} from '#lib/medication/ingredient-order.ts';
      import PageHeader from '#lib/components/PageHeader.svelte';
      import {onMount, untrack} from 'svelte';
      import {afterNavigate, replaceState} from '$app/navigation';
      import {resolve} from '$app/paths';
      import {SvelteSet} from 'svelte/reactivity';
      import {
            buildTree,
            type ComboDoseDisplay,
            comboKey,
            DIMENSION_BY_KEY,
            type FormularyRow,
            levelLabel,
            MERGE_SEPARATOR,
            orderedComboLabel,
            packageSize,
            parseLevels,
            routeOfLabel,
            sharedIngredientOrder,
            strengthOf,
            summedDescription,
            type TreeNode
      } from '#lib/formulary/hierarchy.ts';
      import RouteBadge from '#lib/components/RouteBadge.svelte';
      import {strengthRules, styledName} from '#lib/client/strength-display.svelte.ts';

      let { data }: PageProps = $props();

	// Restore the tree as it was when returning from an NDC's detail page.
	export const snapshot = {
		capture: () => ({ expanded: [...expanded], filter }),
		restore: (value: { expanded: string[]; filter: string }) => {
			expanded.clear();
			for (const id of value.expanded) expanded.add(id);
			filter = value.filter;
		}
	};

	let levels = $state(
		parseLevels(
			page.url.searchParams.get('levels'),
			untrack(() => data.settings.defaultLevels)
		)
	);
	let filter = $state('');
	const expanded = new SvelteSet<string>();

	/** The saved view the current hierarchy matches, if any. */
	const activeView = $derived(
		data.settings.views.find((view) => view.levels.join() === levels.join()) ?? null
	);

	/** Dose display per combination, updated optimistically and saved to the scope. */
	let comboDoseDisplay: Record<string, ComboDoseDisplay> = $state(
		untrack(() => ({ ...data.settings.comboDoseDisplay }))
	);

	const displayedRows = $derived(
		data.rows.map((row: FormularyRow) => {
			const key = comboKey(row);
			return key && comboDoseDisplay[key] ? { ...row, doseDisplay: comboDoseDisplay[key] } : row;
		})
	);

	let saveError: string | null = $state(null);
	/** Tree node whose options menu is open; one at a time. */
	let menuFor: string | null = $state(null);

	const nodeRows = (node: TreeNode): FormularyRow[] => [
		...node.rows,
		...node.children.flatMap(nodeRows)
	];
	/** The one formulary item a node stands for, when its rows all come from one load. */
	const nodeItemId = (node: TreeNode) => {
		const ids = new Set(nodeRows(node).map((row) => row.formularyItemId));
		return ids.size === 1 ? [...ids][0] : null;
	};

	const firstRow = (node: TreeNode): FormularyRow | undefined =>
		node.rows[0] ?? (node.children[0] && firstRow(node.children[0]));
	/** The ingredient order every item under a node chose alike; none when they differ. */
	const nodeOrder = (node: TreeNode): string[] => sharedIngredientOrder(nodeRows(node));
	/** A row's package title with its ingredients in the item's chosen order. */
	const rowTitle = (row: FormularyRow) =>
		styledName(orderNameIngredients(packageTitle(row), row.ingredientOrder), row.strengthStyle);
	/** A strength node as the display rules show it; one an equivalence group renamed keeps its name. */
	const strengthLabel = (node: TreeNode, label: string) => {
		const row = firstRow(node);
		return row && strengthOf(row) === label
			? strengthOf(row, strengthRules(row.strengthStyle), nodeOrder(node))
			: label;
	};

	const doseChoice = (combo: string) => {
		const display = comboDoseDisplay[combo];
		return !display ? 'each' : display.mode === 'sum' ? 'sum' : `single:${display.ingredient}`;
	};

	async function setComboDose(combo: string, choice: string) {
		const previous = comboDoseDisplay[combo];
		const [mode, ingredient] = choice.split(/:(.*)/);
		const rest = { ...comboDoseDisplay };
		delete rest[combo];
		comboDoseDisplay =
			mode === 'sum'
				? { ...rest, [combo]: { mode: 'sum' } }
				: mode === 'single'
					? { ...rest, [combo]: { mode: 'single', ingredient } }
					: rest;
		const body = new FormData();
		body.set('combo', combo);
		body.set('mode', mode);
		if (ingredient) body.set('ingredient', ingredient);
		const response = await fetch('?/comboDose', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		}).catch(() => null);
		const result = response && (await response.json().catch(() => null));
		if (result?.type !== 'success') {
			comboDoseDisplay = previous ? { ...rest, [combo]: previous } : rest;
			saveError = `Couldn't save the dose display for ${combo}. Try again.`;
		} else saveError = null;
	}

	const rows = $derived.by(() => {
		const normalize = (s: string) => s.toLowerCase().replace(/['’]/g, '');
		const term = normalize(filter.trim());
		if (!term) return displayedRows;
		return displayedRows.filter((row: FormularyRow) =>
			[
				row.ndc,
				formatNdc(row.ndc),
				rowTitle(row),
				strengthOf(row, strengthRules(row.strengthStyle), row.ingredientOrder),
				row.formularyItem,
				row.prescribableName ?? null,
				row.description,
				row.brandName,
				row.genericName,
				row.labeler
			]
				.concat(row.ingredients.map((item) => item.name))
				.some((value) => normalize(value ?? '').includes(term))
		);
	});

	const tree = $derived(
		buildTree(rows, levels, {
			equivalenceGroups: data.settings.equivalenceGroups,
			doseEvidence: displayedRows
		})
	);

	/** How many open levels sit beneath each open node. On narrow screens the tree
	 * doesn't indent, so ancestors shrink and fade by this much to read as further away. */
	const recede = $derived.by(() => {
		const depths = new Map<string, number>();
		const measure = (node: TreeNode): number => {
			const below = expanded.has(node.id) ? 1 + Math.max(0, ...node.children.map(measure)) : 0;
			depths.set(node.id, below);
			return below;
		};
		tree.forEach(measure);
		return depths;
	});
	// Enriched catalog facts can refresh while this page is cached in the router.
	// Keep open branches only while their actual node still exists in the tree.
	$effect(() => {
		const liveIds = new SvelteSet<string>();
		walk(tree, (node) => liveIds.add(node.id));
		for (const id of expanded) if (!liveIds.has(id)) expanded.delete(id);
	});

	// Keep the hierarchy in the URL so a layout can be bookmarked or shared. The
	// router is not ready until the first navigation completes, so wait for it.
	let mounted = $state(false);
	afterNavigate(() => (mounted = true));
	$effect(() => {
		if (!mounted) return;
		const url = new URL(page.url.href);
		url.searchParams.set('levels', levels.join(','));
		if (url.search !== page.url.search) replaceState(resolve(`/formulary?${url.searchParams}`), {});
	});

	onMount(() => {
		const snapshotValue = history.state?.formularySnapshot;
		if (snapshotValue) snapshot.restore(snapshotValue);
	});

	function walk(nodes: TreeNode[], visit: (node: TreeNode) => void) {
		for (const node of nodes) {
			visit(node);
			walk(node.children, visit);
		}
	}

	function expandAll() {
		walk(tree, (node) => expanded.add(node.id));
	}

	// Open the tree to the depth chosen in Settings. Done once at setup, so the
	// server renders it open too; later hierarchy changes start collapsed.
	// With one open node per level, "all" opens the first branch down to its packages.
	untrack(() => {
		if (data.settings.singleExpand) {
			if (data.settings.expandDepth === 'none') return;
			for (let node = tree[0]; node; node = node.children[0]) {
				expanded.add(node.id);
				if (data.settings.expandDepth === 'first') break;
			}
		} else if (data.settings.expandDepth === 'all') expandAll();
		else if (data.settings.expandDepth === 'first') for (const node of tree) expanded.add(node.id);
	});

	/** Each node's siblings, itself included, for keeping one open per level. */
	const siblingsOf = $derived.by(() => {
		const siblings = new Map<string, TreeNode[]>();
		const visit = (nodes: TreeNode[]) => {
			for (const node of nodes) {
				siblings.set(node.id, nodes);
				visit(node.children);
			}
		};
		visit(tree);
		return siblings;
	});

	function toggle(id: string) {
		if (expanded.has(id)) expanded.delete(id);
		else {
			// Close the open sibling and everything under it, so reopening it starts fresh.
			if (data.settings.singleExpand)
				for (const sibling of siblingsOf.get(id) ?? [])
					if (sibling.id !== id && expanded.has(sibling.id))
						walk([sibling], (node) => expanded.delete(node.id));
			expanded.add(id);
		}
	}

	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
</script>

<svelte:window
	onclick={(event) => {
		if (menuFor && !(event.target as Element).closest('.row-menu')) menuFor = null;
	}}
	onkeydown={(event) => event.key === 'Escape' && (menuFor = null)}
/>

<svelte:head>
	<title>Formulary · RxDB</title>
</svelte:head>

{#snippet summedText(text: string, display: ComboDoseDisplay | undefined)}
	{@const summed = summedDescription(text, display)}
	{#if summed}
		<span class="paren">(</span>{summed.names}<span class="paren">)</span>
		{summed.strength}
		{summed.rest}
	{:else}
		{text}
	{/if}
{/snippet}

{#snippet packageList(items: FormularyRow[])}
	{@const active = items.filter((row) => row.status === 'active').length}
	<div class="pkg-meta">
		<span class="meta-pill">{active} active NDCs</span>
		{#if items.length > active}<span class="meta-pill dashed">{items.length - active} inactive</span
			>{/if}
	</div>
	<ul class="packages">
		{#each items as row (`${row.formularyItemId}:${row.packageId}`)}
			<li class:excluded={row.status !== 'active'}>
				<a
					class="package"
					onmousedown={() => snapshot.capture()}
					href={resolve('/formulary/ndc/[ndc]', { ndc: row.ndc })}
					data-nav-title={rowTitle(row)}
				>
					<span class="mono ndc">{formatNdc(row.ndc)}</span>
					<span class="desc">
						<span class="visually-hidden">
							<BrandedName text={rowTitle(row)}>
								{#snippet name(text)}{@render summedText(text, row.doseDisplay)}{/snippet}
							</BrandedName>
						</span>
						<span class="small">
							{[
								row.prescribableName,
								!levels.some((level) => level === 'strength' || level === 'strength~')
									? rowTitle(row)
									: null,
								row.concentrationOnly ? 'Verify package volume' : packageSize(row),
								row.labeler
							]
								.filter(Boolean)
								.join(' · ')}
						</span>
					</span>
					{#if row.status !== 'active'}<span class="flag" title={row.status}>!</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet segmentLabel(
	node: TreeNode,
	segment: { dimension: string; label: string },
	depth: number
)}
	<!-- Below the root, or merged with another label, a route reads as its circled abbreviation. -->
	{@const route =
		(depth || node.merged?.length) && segment.dimension === 'route'
			? routeOfLabel(segment.label)
			: null}
	{#if segment.dimension === 'formularyItem'}<BrandedName text={segment.label}
			>{#snippet name(text)}{@render summedText(
					text,
					firstRow(node)?.doseDisplay
				)}{/snippet}</BrandedName
		>{:else if route}<RouteBadge
			{route}
		/>{:else if segment.dimension === 'strength'}{strengthLabel(
			node,
			segment.label
		)}{:else if segment.dimension === 'ingredientCombo'}{orderedComboLabel(
			segment.label,
			nodeOrder(node)
		)}{:else}{segment.label}{/if}
{/snippet}

{#snippet branch(nodes: TreeNode[], depth: number)}
	<ul class="tree" role={depth ? 'group' : 'tree'}>
		{#each nodes as node (node.id)}
			{@const isOpen = expanded.has(node.id)}
			<!-- In one-open-per-level mode, siblings of the open node step back. -->
			{@const faded =
				data.settings.singleExpand && !isOpen && nodes.some((other) => expanded.has(other.id))}
			<!-- A merged node reads as its absorbed ancestors' labels, then its own. -->
			{@const segments = [...(node.merged ?? []), { dimension: node.dimension, label: node.label }]}
			{@const combo = segments.find(
				(segment) => segment.dimension === 'ingredientCombo' && segment.label.includes(' / ')
			)?.label}
			{@const item = segments.find((segment) => segment.dimension === 'formularyItem')?.label}
			<li role="treeitem" aria-expanded={isOpen} aria-selected="false">
				<div
					class="node-row"
					class:open={isOpen}
					class:faded
					style:--recede={recede.get(node.id) ?? 0}
				>
					<button class="node" onclick={() => toggle(node.id)} style:--depth={depth}>
						<span class="twisty" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
						<span class="node-label"
							>{#each segments as segment, index (index)}{#if index}<span class="merge-sep"
										>{MERGE_SEPARATOR}</span
									>{/if}{@render segmentLabel(node, segment, depth)}{/each}</span
						>
						{#if combo || item}
							{@const psn = firstRow(node)?.prescribableName}
							{#if psn && nodeRows(node).every((row) => row.prescribableName === psn)}
								<span class="small">{psn}</span>
							{/if}
						{/if}
						{#if node.equivalent}
							<span
								class="equiv"
								title="Equivalence group — also gathers {node.equivalent.join(', ')}"
								aria-label="Also gathers {node.equivalent.join(', ')}">≡</span
							>
						{/if}
						<span class="node-dim"
							>{segments
								.map((segment) => DIMENSION_BY_KEY.get(segment.dimension)?.label)
								.join(MERGE_SEPARATOR)}</span
						>
						<span class="count" title={plural(node.count, 'NDC')}
							><span class="count-n">{node.count}</span><span class="barcode" aria-hidden="true"
							></span></span
						>
					</button>
					{#if item && nodeItemId(node)}
						<a
							class="item-link"
							data-nav-title={item}
							href={resolve('/formulary/items/[id]', { id: nodeItemId(node)! })}
							aria-label="Open formulary item {item}">Item →</a
						>
					{/if}
					{#if combo}
						{@const current = doseChoice(combo)}
						<div class="row-menu" class:open={menuFor === node.id}>
							<button
								class="menu-trigger"
								aria-label="Dose display options"
								aria-haspopup="menu"
								aria-expanded={menuFor === node.id}
								onclick={() => (menuFor = menuFor === node.id ? null : node.id)}>⋯</button
							>
							{#if menuFor === node.id}
								<div class="menu" role="menu">
									<p class="menu-heading">Show dose as</p>
									{#each [['each', 'Each ingredient'], ['sum', 'Sum (same unit)'], ...orderedComboLabel(combo, nodeOrder(node))
											.split(' / ')
											.map((name) => [`single:${name}`, `Only ${name}`])] as [value, text] (value)}
										<button
											role="menuitemradio"
											aria-checked={current === value}
											onclick={() => {
												menuFor = null;
												if (current !== value) setComboDose(combo, value);
											}}
										>
											<span class="check" aria-hidden="true">{current === value ? '✓' : ''}</span
											>{text}
										</button>
									{/each}
								</div>
							{/if}
						</div>
					{/if}
				</div>
				{#if isOpen}
					<div class="children">
						{#if node.children.length}
							{@render branch(node.children, depth + 1)}
						{:else}
							{@render packageList(node.rows)}
						{/if}
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<main>
	{#if saveError}
		<div class="toast" role="alert">
			{saveError}
			<button aria-label="Dismiss" onclick={() => (saveError = null)}>×</button>
		</div>
	{/if}
	<PageHeader title="Formulary overview">
		{#snippet eyebrow()}{data.scope.name}{/snippet}
		<p>
			{plural(data.rows.length, 'package')} across {plural(
				new Set(data.rows.map((row: FormularyRow) => row.formularyItemId)).size,
				'formulary item'
			)}. Pick a view to choose how the formulary splits; build new views in Settings.
		</p>
	</PageHeader>

	<section class="builder" aria-label="View">
		<div class="builder-head">
			<h2>View as</h2>
			<div class="presets">
				{#each data.settings.views as view (view.name)}
					<button
						class="ghost"
						class:active={activeView?.name === view.name}
						title={view.levels.map(levelLabel).join(' → ') || 'Flat package list'}
						onclick={() => (levels = [...view.levels])}>{view.name}</button
					>
				{/each}
				<a class="manage" href={resolve('/settings/views')}>Manage views →</a>
			</div>
		</div>
		{#if !activeView}
			<p class="small custom">
				Custom: {levels.map(levelLabel).join(' → ') || 'Flat package list'}
			</p>
		{/if}
	</section>

	<section class="results">
		<div class="toolbar">
			<input
				type="search"
				bind:value={filter}
				placeholder="Filter by name, ingredient, NDC, labeler"
			/>
			<button
				class="ghost"
				onclick={expandAll}
				disabled={!levels.length || data.settings.singleExpand}
				title={data.settings.singleExpand
					? 'Off while only one node per level can be open'
					: undefined}>Expand all</button
			>
			<button class="ghost" onclick={() => expanded.clear()} disabled={!levels.length}
				>Collapse all</button
			>
		</div>

		{#if !data.rows.length}
			<p class="empty">
				Nothing is in this formulary yet. <a href={resolve('/')}>Search and load</a> concepts or packages
				first.
			</p>
		{:else if !rows.length}
			<p class="empty">No packages match “{filter}”.</p>
		{:else if levels.length}
			{@render branch(tree, 0)}
		{:else}
			{@render packageList(rows)}
		{/if}
	</section>
</main>

<style>
	h2 {
		margin: 0;
		font-size: 1rem;
	}

	button {
		border: 0;
		border-radius: 0.55rem;
		background: #204f91;
		color: white;
		padding: 0.6rem 0.9rem;
		font: inherit;
		font-weight: 650;
		cursor: pointer;
	}

	button:disabled {
		opacity: 0.45;
		cursor: default;
	}

	button.ghost {
		background: white;
		color: #204f91;
		border: 1px solid #cdd6e1;
		font-size: 0.85rem;
		padding: 0.45rem 0.75rem;
	}

	button.ghost.active {
		background: #e8f0fb;
		border-color: #3464a5;
	}

	.builder {
		margin: 2rem 0;
		border: 1px solid #dbe1e8;
		border-radius: 0.9rem;
		background: white;
		padding: 1.1rem;
	}

	.builder-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.manage {
		align-self: center;
		margin-left: 0.4rem;
		color: #3464a5;
		font-size: 0.85rem;
		font-weight: 600;
	}

	.custom {
		margin: 0.75rem 0 0;
		color: #7a8594;
		font-size: 0.85rem;
	}

	.toolbar {
		display: flex;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}

	.toolbar input {
		flex: 1;
		min-width: 0;
		border: 1px solid #b9c3d0;
		border-radius: 0.55rem;
		padding: 0.6rem 0.85rem;
		font: inherit;
	}

	.tree,
	.packages {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.results > .tree {
		border: 1px solid #e6e9f0;
		border-radius: 0.6rem;
		overflow: hidden;
		background: #fbfbfd;
	}

	.children {
		background: color-mix(in srgb, #6366f1 3%, white);
	}

	.node-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		position: relative;
		padding-right: 0.5rem;
		border-left: 3px solid transparent;
		border-bottom: 1px solid #f0f1f5;
	}

	.node-row.open {
		border-left-color: #c7c9f5;
		background: #f6f6fb;
	}

	.node-row .node {
		flex: 1;
		min-width: 0;
	}

	.node {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		width: 100%;
		background: none;
		color: inherit;
		text-align: left;
		padding: 0.3rem 0.4rem 0.3rem calc(0.6rem + var(--depth, 0) * 1.1rem);
		border-radius: 0;
		font-weight: 500;
	}

	.node-row.faded {
		opacity: 0.6;
		transition: opacity 0.15s;
	}

	.node-row.faded:hover,
	.node-row.faded:focus-within {
		opacity: 1;
	}

	.toast {
		position: fixed;
		bottom: 1rem;
		left: 50%;
		transform: translateX(-50%);
		z-index: 20;
		display: flex;
		gap: 0.75rem;
		align-items: center;
		padding: 0.6rem 0.9rem;
		background: #7f1d1d;
		color: #fff;
		border-radius: 0.5rem;
		font-size: 0.85rem;
		box-shadow: 0 6px 20px rgb(15 23 42 / 0.2);
	}

	.toast button {
		background: none;
		color: inherit;
		padding: 0 0.2rem;
	}

	.item-link {
		position: absolute;
		right: 4.6rem;
		top: 50%;
		transform: translateY(-50%);
		color: #3464a5;
		font-size: 0.8rem;
		font-weight: 650;
		text-decoration: none;
		opacity: 0;
	}

	.node-row:hover .item-link,
	.item-link:focus-visible {
		opacity: 1;
	}

	.item-link:hover {
		text-decoration: underline;
	}

	/* Hover extras overlay the row so every count badge lines up on the right. */
	.row-menu {
		position: absolute;
		right: 7.6rem;
		top: 50%;
		transform: translateY(-50%);
	}

	.menu-trigger {
		background: none;
		color: #5c6777;
		padding: 0.1rem 0.45rem;
		border-radius: 0.35rem;
		line-height: 1;
		opacity: 0;
	}

	.node-row:hover .menu-trigger,
	.menu-trigger:focus-visible,
	.row-menu.open .menu-trigger,
	.menu-trigger:disabled {
		opacity: 1;
	}

	.menu-trigger:hover,
	.row-menu.open .menu-trigger {
		background: #eef2f7;
	}

	.menu {
		position: absolute;
		right: 0;
		top: calc(100% + 0.25rem);
		z-index: 10;
		min-width: 12rem;
		padding: 0.3rem;
		background: #fff;
		border: 1px solid #d9dee6;
		border-radius: 0.5rem;
		box-shadow: 0 6px 20px rgb(15 23 42 / 0.12);
	}

	.menu-heading {
		margin: 0.2rem 0.5rem 0.3rem;
		color: #5c6777;
		font-size: 0.75rem;
	}

	.menu button {
		display: flex;
		width: 100%;
		gap: 0.4rem;
		background: none;
		color: inherit;
		text-align: left;
		padding: 0.35rem 0.5rem;
		border-radius: 0.35rem;
		font-size: 0.85rem;
	}

	.menu button:hover {
		background: #eef2f7;
	}

	.check {
		width: 0.9rem;
		color: #3464a5;
	}

	.node-row:hover {
		background: #f1f2f8;
	}

	.twisty {
		width: 0.8rem;
		color: #b4b8c6;
		font-size: 0.75rem;
	}

	.node-dim {
		order: 3;
		flex: none;
		color: #b4b8c6;
		font-size: 0.65rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		opacity: 0;
	}

	.node-row:hover .node-dim {
		opacity: 1;
	}

	.paren {
		opacity: 0.35;
	}

	.merge-sep {
		color: #7a8594;
		font-weight: 500;
	}

	.equiv {
		flex: none;
		color: #3464a5;
		font-weight: 700;
		cursor: help;
	}

	.node-label {
		flex: 1;
		min-width: 0;
		font-weight: 450;
		font-size: 0.875rem;
		color: #3b3f4c;
		overflow-wrap: anywhere;
	}

	.tree .tree .node-label {
		color: #2e5aa8;
	}

	.count {
		order: 4;
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.05rem 0.3rem 0.05rem 0.15rem;
		border: 1px solid #c9ccdb;
		border-radius: 0.4rem;
		background: white;
		color: #5c6070;
		font-size: 0.72rem;
		font-variant-numeric: tabular-nums;
		align-self: center;
	}

	.count-n {
		min-width: 2.4rem;
		padding: 0 0.3rem;
		border: 1px solid #e3e5ee;
		border-radius: 0.25rem;
		text-align: center;
	}

	.barcode {
		width: 0.85rem;
		height: 0.65rem;
		background: repeating-linear-gradient(
			90deg,
			currentColor 0 2px,
			transparent 2px 3px,
			currentColor 3px 4px,
			transparent 4px 6px
		);
		color: #4f46b8;
	}

	.pkg-meta {
		display: flex;
		gap: 0.5rem;
		padding: 0.35rem 0.6rem 0.15rem 1.8rem;
	}

	.meta-pill {
		border: 1px solid #d9dbe5;
		border-radius: 999px;
		padding: 0 0.45rem;
		color: #5c6070;
		font-size: 0.7rem;
	}

	.meta-pill.dashed {
		border-style: dashed;
		color: #9a9eae;
	}

	.packages {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem;
		padding: 0.25rem 0.6rem 0.5rem 1.8rem;
	}

	.packages li {
		flex: 1 1 22rem;
		min-width: 0;
		border: 1px solid #d9dbe5;
		border-radius: 0.25rem;
		background: white;
		font-size: 0.72rem;
	}

	.packages li:hover {
		border-color: #4338ca;
	}

	.package {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.3rem 0.45rem;
		color: inherit;
		text-decoration: none;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.packages li.excluded {
		opacity: 0.6;
	}

	.ndc {
		flex: none;
		color: #2a2d38;
		letter-spacing: 0.02em;
	}

	.desc {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.desc .small {
		display: block;
	}

	.flag {
		flex: none;
		border-radius: 999px;
		background: #fdecec;
		color: #9a2a2a;
		padding: 0 0.35rem;
		font-size: 0.7rem;
		font-weight: 700;
	}

	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.small {
		color: #7a8594;
		font-size: 0.75rem;
	}

	.empty {
		color: #5c6777;
	}

	@media (max-width: 640px) {
		.toolbar {
			flex-wrap: wrap;
		}

		.toolbar input {
			flex-basis: 100%;
		}

		.package {
			flex-wrap: wrap;
		}

		/* Stack levels flush-left instead of indenting; ancestors recede instead. */
		.node {
			padding-left: 0.75rem;
		}

		.node-dim {
			display: none;
		}

		.node-row {
			font-size: calc(1em * max(0.78, 1 - 0.06 * var(--recede)));
			opacity: max(0.45, 1 - 0.14 * var(--recede));
		}
	}
</style>
