# Documenting Svelte components

Every `.svelte` file starts with one `@component` comment, and every component that
takes props declares them as a documented `interface Props`. Svelte's language tools
show both on hover: the `@component` block over the tag (`<DetailSection …>`), and each
prop's JSDoc over the attribute and in autocomplete.

## The header

````svelte
<!--
@component
One sentence: what this is, in the user's terms.

What it renders and how it behaves: layout, states (empty, loading, error), what it
fetches or submits, and anything a caller must know (must sit inside X, owns its own
form, dispatches a window event). Keep it to the facts a caller needs.

Usage:
```svelte
<DetailSection title="Package" wide>…</DetailSection>
````

-->

````

- The first line is a single summary sentence; IDEs truncate after it in some views.
- Name related components by their component name (`DetailGrid`, `PageHeader`).
- Add `Usage:` with a short example when the props are not obvious from their names,
  or when snippets or `bind:` are involved. Skip it for one-prop components.
- Never put an HTML comment (`<!-- ... -->`) inside the header, not even in the usage
  example. HTML comments do not nest, so its `-->` closes the header early and the rest
  of the header (e.g. "``` -->") renders as visible text on the page.
- Route files (`+page.svelte`, `+layout.svelte`) get a header too: which URL it is,
  what the page shows, and the form actions it posts to.

## Props

Use a typed interface and destructure it from `$props()`, with defaults in the
destructuring:

```svelte
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** The section heading, shown as a small `<h2>`. */
		title: string;
		/** Span every column of the `DetailGrid`. @default false */
		wide?: boolean;
		/** Drug content, mg. @default null */
		contentMg?: number | null;
		/** The quantity being edited. Bindable. */
		value?: number | null;
		/** Buttons beside the heading. */
		actions?: Snippet;
		/** The section's content. */
		children: Snippet;
	}

	let { title, wide = false, contentMg = null, value = $bindable(), actions, children }: Props =
		$props();
</script>
````

Rules:

- `interface Props` (not an inline object type, and not `$props<T>()`). When a
  component forwards HTML attributes, extend the element type:
  `interface Props extends HTMLButtonAttributes { … }`.
- Every prop gets a `/** … */` comment, even obvious ones; that comment is what shows
  on hover.
- State the unit for any number (`mg`, `mL`, `px`, `CSS length`), and the shape or an
  example for any string (`"INTRAVENOUS"`, an 11-digit NDC).
- Optional props with a default end with `@default <value>`. The default itself lives
  only in the destructuring; the tag mirrors it.
- Mark `$bindable()` props with "Bindable." in the comment.
- Snippet props say what they render and, for `Snippet<[T]>`, what the argument is.
  `children` is documented like any other prop.
- Callback props (`onsave`, `onclose`) say when they fire and what they receive.
- Route pages use the generated types: `let { data, form }: PageProps = $props();`
  with `import type { PageProps } from './$types';` (`LayoutProps` for layouts).

Formatting: don't run prettier on whole `.svelte` pages; format only the lines you change.
