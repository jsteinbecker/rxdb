<!--
@component
The app's button.

`variant`: `primary` (the one main action), `secondary` (default), `danger` (outlined
destructive), `danger-solid` (the final confirm), `ghost` (no border). Renders an `<a>`
when given `href`. Other attributes (`type`, `disabled`, `onclick`, `formaction`…) pass
through.

Usage:
```svelte
<Button variant="primary" disabled={saving}>Save</Button>
```
-->
<script lang="ts">
      import type {Snippet} from 'svelte';
      import type {HTMLAnchorAttributes, HTMLButtonAttributes} from 'svelte/elements';

      type Variant = 'primary' | 'secondary' | 'danger' | 'danger-solid' | 'ghost';
	interface Props extends HTMLButtonAttributes {
		/** Visual weight; see the component description. @default 'secondary' */
		variant?: Variant;
		/** `sm` for dense rows and toolbars. @default 'md' */
		size?: 'sm' | 'md';
		/** Render as a link to this URL instead of a `<button>`. */
		href?: string;
		/** The button's label. */
		children: Snippet;
	}
	let {
		variant = 'secondary',
		size = 'md',
		href,
		children,
		class: className = '',
		...rest
	}: Props = $props();
</script>

{#if href}
	<a class="btn {variant} {size} {className}" {href} {...rest as HTMLAnchorAttributes}
		>{@render children()}</a
	>
{:else}
	<button class="btn {variant} {size} {className}" {...rest}>{@render children()}</button>
{/if}

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		color: var(--color-ink);
		padding: 0.45rem 0.8rem;
		font: inherit;
		font-size: var(--text-sm);
		font-weight: 650;
		text-decoration: none;
		cursor: pointer;
	}
	.btn.sm {
		padding: 0.25rem 0.55rem;
	}
	.btn.md.primary,
	.btn.md.danger-solid {
		padding: 0.55rem 1rem;
	}
	.secondary:hover:not(:disabled) {
		background: var(--color-bg);
	}
	.primary {
		border-color: var(--color-accent-strong);
		background: var(--color-accent);
		color: white;
	}
	.primary:hover:not(:disabled) {
		background: var(--color-accent-strong);
	}
	.danger {
		flex: none;
		border-color: var(--color-danger-border);
		color: var(--color-danger-ink);
	}
	.danger:hover:not(:disabled) {
		background: var(--color-danger-bg);
	}
	.danger-solid {
		border-color: var(--color-danger-solid);
		background: var(--color-danger-solid);
		color: white;
	}
	.ghost {
		border-color: transparent;
		background: transparent;
	}
	.ghost:hover:not(:disabled) {
		background: var(--color-neutral-bg);
	}
	.btn:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
