<!--
@component
Placeholder page shown while a navigation loads, shaped like the destination `kind`.

Each kind is its own component under `skeletons/` that mirrors its page's layout: the
same `PageHeader` variant (compact or not, eyebrow, actions), the same column width and
the same blocks below, so nothing jumps when the page arrives. The header is the real
thing wherever the destination is already known: static copy, the URL's own params, the
formulary name carried over from the page being left, and the clicked link's text.

Usage:
```svelte
<PageSkeleton kind="package" params={{ ndc }} tempTitle={linkText} />
```
-->
<script module lang="ts">
	export type SkeletonKind =
		| 'formulary'
		| 'items'
		| 'item'
		| 'package'
		| 'usage'
		| 'compounds'
		| 'compound'
		| 'settings'
		| 'dosables'
		| 'dosable'
		| 'pharm-classes'
		| 'local-concepts'
		| 'quarantine';

	/** Each page's `--page-width`, so the skeleton takes the column the page will. */
	const WIDTH: Partial<Record<SkeletonKind, string>> = {
		item: '1440px',
		package: '1440px',
		compounds: '760px',
		settings: '1120px',
		dosables: '760px'
	};
</script>

<script lang="ts">
	import { formatNdc } from '#lib/catalog/ndc.ts';
	import FormularySkeleton from './skeletons/FormularySkeleton.svelte';
	import ItemsSkeleton from './skeletons/ItemsSkeleton.svelte';
	import ItemSkeleton from './skeletons/ItemSkeleton.svelte';
	import PackageSkeleton from './skeletons/PackageSkeleton.svelte';
	import UsageSkeleton from './skeletons/UsageSkeleton.svelte';
	import CompoundsSkeleton from './skeletons/CompoundsSkeleton.svelte';
	import CompoundSkeleton from './skeletons/CompoundSkeleton.svelte';
	import SettingsSkeleton from './skeletons/SettingsSkeleton.svelte';
	import ListSkeleton from './skeletons/ListSkeleton.svelte';

	interface Props {
		/** Which page is loading. */
		kind: SkeletonKind;
		/** The destination route's params (e.g. `ndc`). @default {} */
		params?: Record<string, string>;
		/** The formulary name carried over from the page being left. @default '' */
		scopeName?: string;
		/** The clicked link's text, standing in for a title only the load can supply. @default '' */
		tempTitle?: string;
	}
	let { kind, params = {}, scopeName = '', tempTitle = '' }: Props = $props();
</script>

<main
	class="skeleton"
	style:--page-width={WIDTH[kind as SkeletonKind]}
	aria-busy="true"
	aria-label="Loading content"
>
	{#if kind === 'formulary'}
		<FormularySkeleton {scopeName} />
	{:else if kind === 'items'}
		<ItemsSkeleton {scopeName} />
	{:else if kind === 'item'}
		<ItemSkeleton title={tempTitle} />
	{:else if kind === 'package'}
		<PackageSkeleton ndc={formatNdc(params.ndc ?? '')} title={tempTitle} />
	{:else if kind === 'usage'}
		<UsageSkeleton unii={params.unii} code={params.code} title={tempTitle} />
	{:else if kind === 'compounds'}
		<CompoundsSkeleton {scopeName} />
	{:else if kind === 'compound'}
		<CompoundSkeleton name={tempTitle} />
	{:else if kind === 'settings'}
		<SettingsSkeleton {scopeName} />
	{:else if kind === 'dosables'}
		<ListSkeleton title="Dosable components" lines={['min(44rem, 100%)', '10rem']} table={false} />
	{:else if kind === 'dosable'}
		<ListSkeleton title={tempTitle} crumb="Dosable components" lines={['18rem']} table={false} />
	{:else if kind === 'pharm-classes'}
		<ListSkeleton title="Pharmacologic class rules" lines={['min(44rem, 100%)', '8rem']} />
	{:else if kind === 'local-concepts'}
		<ListSkeleton title="Local concepts" lines={['min(44rem, 100%)', '16rem']} />
	{:else}
		<ListSkeleton title="Quarantine" lines={['min(44rem, 100%)', '20rem']} />
	{/if}
</main>

<style>
	/* The layout's page frame sets the gutter and column; `--page-width` above picks the column. */
	main {
		animation: arrive 0.25s ease both;
	}

	/* Bones pushed to the far end of a flex row. */
	main :global(.push) {
		margin-left: auto;
	}

	@keyframes arrive {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		main {
			animation: none;
		}
	}
</style>
