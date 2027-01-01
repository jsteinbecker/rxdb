<!--
@component
Which products and NDCs one compound line may be filled from, as a checklist that saves as you go.

Closed, it is one line under the component's row: what is allowed ("Any of 3 products
(7 NDCs)", or "Only Ampicillin 1 g, Ampicillin 2 g" in amber once narrowed) and a
"Narrow…"/"Change…" button. Open, it lists every formulary item of the line's drug +
route with its NDCs (labeler and package title beside each), all checked when anything
goes. Unchecking narrows the line; an item's checkbox covers all its NDCs and shows a
dash when only some are checked. "Only" keeps just that item, "Allow all" resets. A
filter box appears when there are many NDCs. At least one NDC always stays checked.

Each change is saved after a short pause by posting the smallest equivalent constraint
(any item, one item, one item's NDC subset, or an NDC subset across items; see
`constraintFor` in allowed.ts) to the page's `pin` action, with an optional reason once
narrowed. Escape or "Done" closes it. Read-only when the compound is locked.

Usage:
```svelte
<AllowedPicker slotId={slot.id} label={slot.label} options={items}
	formularyItemId={slot.formularyItemId} restriction={slot.restriction} />
```
-->
<script lang="ts">
      import {enhance} from '$app/forms';
      import {formatNdc} from '#lib/catalog/ndc.ts';
      import {
            type AllowedItem,
            allowedSummary,
            checkedPackages,
            constraintFor,
            itemState
      } from '#lib/compounds/allowed.ts';

      interface Props {
		/** The compound line (slot) being narrowed, posted as `slotId`. */
		slotId: string;
		/** The line's name ("Ampicillin IV"), for labels. */
		label: string;
		/** The formulary items of the line's drug + route, each with its live packages. */
		options: AllowedItem[];
		/** The item the line is pinned to; null when any item may fill it. */
		formularyItemId: string | null;
		/** The stored NDC subset, with its reason; null when every package counts. */
		restriction: { reason: string | null; packageIds: string[] } | null;
		/** The compound is locked: show what is allowed, read-only, with a hint to unlock. @default false */
		locked?: boolean;
	}
	let { slotId, label, options, formularyItemId, restriction, locked = false }: Props = $props();

	/** Save this long after the last change, so a run of clicks posts once. */
	const SAVE_DELAY_MS = 450;

	let open = $state(false);
	let checked = $state(new Set<string>());
	let reason = $state('');
	let filter = $state('');
	let expanded = $state(new Set<string>());
	let status = $state<'idle' | 'waiting' | 'saving' | 'saved'>('idle');
	let warning = $state('');
	let form = $state<HTMLFormElement>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Bumped by every edit, so a save that lands after a newer edit leaves it pending. */
	let edits = 0;

	// Follow the stored constraint when it reloads, unless an edit is still on its way.
	$effect(() => {
		const next = checkedPackages(options, { formularyItemId, restriction });
		const nextReason = restriction?.reason ?? '';
		if (status === 'waiting' || status === 'saving') return;
		checked = next;
		reason = nextReason;
	});

	const totalNdcs = $derived(options.reduce((sum, item) => sum + item.packages.length, 0));
	const narrowed = $derived(checked.size < totalNdcs);
	const summary = $derived(allowedSummary(options, checked));
	const constraint = $derived(constraintFor(options, checked));
	const needle = $derived(filter.trim().toLowerCase().replace(/-/g, ''));
	const matches = (item: AllowedItem, pkg: AllowedItem['packages'][number]) =>
		!needle ||
		`${item.name} ${pkg.title} ${pkg.labeler ?? ''} ${pkg.ndc}`
			.toLowerCase()
			.replace(/-/g, '')
			.includes(needle);
	const shown = $derived(
		options
			.map((item) => ({ item, packages: item.packages.filter((pkg) => matches(item, pkg)) }))
			.filter((entry) => entry.packages.length)
	);
	/** An item's NDCs show when it has more than one and is partly checked, opened, or being filtered. */
	const showNdcs = (item: AllowedItem) =>
		Boolean(needle) || expanded.has(item.id) || itemState(item, checked) === 'some';

	function change(next: Set<string>) {
		if (!next.size) {
			warning = 'At least one NDC has to stay allowed. Use “Only” to switch to another product.';
			return;
		}
		warning = '';
		checked = next;
		edits += 1;
		status = 'waiting';
		clearTimeout(timer);
		timer = setTimeout(() => form?.requestSubmit(), SAVE_DELAY_MS);
	}
	const togglePackage = (id: string) => {
		const next = new Set(checked);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		change(next);
	};
	const toggleItem = (item: AllowedItem) => {
		const next = new Set(checked);
		const on = itemState(item, checked) !== 'all';
		for (const pkg of item.packages) on ? next.add(pkg.id) : next.delete(pkg.id);
		change(next);
	};
	const only = (item: AllowedItem) => change(new Set(item.packages.map((pkg) => pkg.id)));
	const allowAll = () =>
		change(new Set(options.flatMap((item) => item.packages.map((pkg) => pkg.id))));
	const toggleExpanded = (id: string) => {
		const next = new Set(expanded);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		expanded = next;
	};
	const reasonInput = () => {
		edits += 1;
		status = 'waiting';
		clearTimeout(timer);
		timer = setTimeout(() => form?.requestSubmit(), SAVE_DELAY_MS * 2);
	};
	function close() {
		open = false;
		filter = '';
		warning = '';
		if (status === 'waiting') {
			clearTimeout(timer);
			form?.requestSubmit();
		}
	}
	/** An indeterminate item checkbox, kept in step with its NDCs. */
	function partial(node: HTMLInputElement, state: 'all' | 'some' | 'none') {
		node.indeterminate = state === 'some';
		return { update: (next: typeof state) => (node.indeterminate = next === 'some') };
	}
</script>

<div class="allowed" class:narrowed class:open>
	<div class="line">
		<span class="caption">Allowed</span>
		<span class="summary" title={summary}>{summary}</span>
		{#if narrowed && restriction?.reason && !open}<span class="reason">· {restriction.reason}</span
			>{/if}
		{#if locked}
			<span class="hint">Unlock the compound to change this.</span>
		{:else}
			<button
				type="button"
				class="link"
				aria-expanded={open}
				aria-controls="allowed-{slotId}"
				onclick={() => (open ? close() : (open = true))}
			>
				{open ? 'Done' : narrowed ? 'Change…' : 'Narrow…'}
			</button>
		{/if}
		<span class="status" aria-live="polite">
			{status === 'waiting' || status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : ''}
		</span>
	</div>

	{#if open && !locked}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="panel"
			id="allowed-{slotId}"
			onkeydown={(event) => event.key === 'Escape' && close()}
		>
			<div class="tools">
				{#if totalNdcs > 6}
					<!-- svelte-ignore a11y_autofocus -->
					<input
						type="search"
						bind:value={filter}
						placeholder="Filter by name, labeler or NDC"
						aria-label="Filter the products allowed for {label}"
						autofocus
					/>
				{/if}
				<span class="count">{checked.size} of {totalNdcs} NDCs allowed</span>
				{#if narrowed}<button type="button" class="link" onclick={allowAll}>Allow all</button>{/if}
			</div>

			<ul class="items" aria-label="Products allowed for {label}">
				{#each shown as { item, packages } (item.id)}
					{@const state = itemState(item, checked)}
					<li class="item" class:off={state === 'none'}>
						<div class="item-row">
							<label>
								<input
									type="checkbox"
									checked={state === 'all'}
									use:partial={state}
									onchange={() => toggleItem(item)}
								/>
								<span class="name">{item.name}</span>
							</label>
							{#if item.packages.length > 1}
								<button
									type="button"
									class="link muted"
									aria-expanded={showNdcs(item)}
									onclick={() => toggleExpanded(item.id)}
								>
									{item.packages.filter((pkg) => checked.has(pkg.id)).length ===
									item.packages.length
										? `${item.packages.length} NDCs`
										: `${item.packages.filter((pkg) => checked.has(pkg.id)).length} of ${item.packages.length} NDCs`}
								</button>
							{:else}
								<span class="mono muted">{formatNdc(item.packages[0].ndc)}</span>
							{/if}
							{#if options.length > 1}
								<button type="button" class="link only" onclick={() => only(item)}>Only</button>
							{/if}
						</div>
						{#if item.packages.length > 1 && showNdcs(item)}
							<ul class="ndcs">
								{#each packages as pkg (pkg.id)}
									<li>
										<label>
											<input
												type="checkbox"
												checked={checked.has(pkg.id)}
												onchange={() => togglePackage(pkg.id)}
											/>
											<span class="mono">{formatNdc(pkg.ndc)}</span>
											<span class="title">{pkg.title}</span>
											{#if pkg.labeler}<span class="muted">{pkg.labeler}</span>{/if}
										</label>
									</li>
								{/each}
							</ul>
						{/if}
					</li>
				{:else}
					<li class="muted">Nothing matches “{filter}”.</li>
				{/each}
			</ul>

			{#if warning}<p class="warning" role="alert">{warning}</p>{/if}

			{#if narrowed}
				<label class="why">
					<span class="caption">Why narrowed</span>
					<input
						bind:value={reason}
						oninput={reasonInput}
						placeholder="optional, e.g. non-DEHP confirmed"
					/>
				</label>
			{/if}
		</div>
	{/if}

	<form
		bind:this={form}
		method="POST"
		action="?/pin"
		hidden
		use:enhance={() => {
			const sent = edits;
			status = 'saving';
			return async ({ update, result }) => {
				await update({ reset: false, invalidateAll: true });
				// A newer edit is waiting on its own save: keep it, don't reload over it.
				if (edits !== sent) return;
				status = result.type === 'success' ? 'saved' : 'idle';
			};
		}}
	>
		<input type="hidden" name="slotId" value={slotId} />
		<input type="hidden" name="formularyItemId" value={constraint?.formularyItemId ?? ''} />
		{#each constraint?.packageIds ?? [] as id (id)}<input
				type="hidden"
				name="packageId"
				value={id}
			/>{/each}
		<input type="hidden" name="reason" value={narrowed ? reason : ''} />
	</form>
</div>

<style>
	.allowed {
		font-size: 0.78rem;
		color: #4a5466;
	}
	.line {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
		min-width: 0;
	}
	.summary {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.narrowed .summary {
		color: #8a5a00;
		font-weight: 600;
	}
	.caption {
		color: #7a8494;
		font-size: 0.66rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.reason,
	.muted,
	.hint,
	.count {
		color: #7a8494;
	}
	.status {
		margin-left: auto;
		color: #7a8494;
		font-size: 0.7rem;
	}
	.link {
		background: none;
		border: none;
		padding: 0;
		font: inherit;
		color: var(--accent, #2a5db0);
		cursor: pointer;
	}
	.link:hover {
		text-decoration: underline;
	}
	.link.muted {
		color: #7a8494;
	}
	.panel {
		margin: 0.25rem 0 0.35rem;
		padding: 0.35rem 0.5rem;
		border: 1px solid #e3e6ec;
		border-radius: 4px;
		background: #fbfcfd;
		max-width: 46rem;
		display: grid;
		gap: 0.3rem;
	}
	.tools {
		display: flex;
		gap: 0.6rem;
		align-items: center;
	}
	.tools input {
		flex: 0 1 16rem;
		font: inherit;
		padding: 0.1rem 0.35rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.items {
		max-height: 18rem;
		overflow-y: auto;
	}
	.item + .item {
		border-top: 1px solid #eef0f4;
	}
	.item-row {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		padding: 0.1rem 0;
	}
	.item-row label {
		display: flex;
		gap: 0.35rem;
		align-items: baseline;
		flex: 1;
		min-width: 0;
	}
	.item.off .name {
		color: #9aa2b0;
		text-decoration: line-through;
	}
	.only {
		visibility: hidden;
	}
	.item-row:hover .only,
	.only:focus-visible {
		visibility: visible;
	}
	.ndcs {
		margin: 0 0 0.2rem 1.4rem;
	}
	.ndcs label {
		display: flex;
		gap: 0.45rem;
		align-items: baseline;
	}
	.title {
		flex: 1;
		min-width: 0;
	}
	.mono {
		font-family: ui-monospace, monospace;
		font-size: 0.74rem;
	}
	.warning {
		margin: 0;
		color: #a33a1a;
	}
	.why {
		display: flex;
		gap: 0.4rem;
		align-items: baseline;
	}
	.why input {
		flex: 0 1 22rem;
		font: inherit;
		padding: 0.1rem 0.35rem;
	}
</style>
