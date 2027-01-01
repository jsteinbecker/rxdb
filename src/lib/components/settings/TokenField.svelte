<!--
@component
A settings text field for token templates: typed tokens turn into chips and the allowed tokens sit under it as clickable inserts.

The value stays a plain string (`"{ingredient} *{dose}"`) in a real `<input>` (or `<textarea>`
with `multiline`), so form posts, undo, autofill and IME work as usual. A mirror layer behind
the transparent text draws the styling:

- A token becomes a chip the moment its closing delimiter is typed; the chip shows only the
  name, with the delimiters hidden (they still take their width, so the caret stays aligned). Tokens not in `tokens`
  show as red dashed chips and, unless `allowUnknown`, make the field invalid on submit.
- A `*` in front of a token (`*{dose}`) marks it optional; optional chips are amber instead of
  blue, with the `*` shown on the chip. What "optional" does is up to the caller's template
  filler (compound naming blanks the token and the text joining it when it is empty).
- Optional-section delimiters (`groups`, e.g. `[` `]`) are tinted so sections read at a glance.
- Spaces are drawn wider than normal (the same `word-spacing` on the input and the mirror, so the
  caret stays aligned). `spaces` also marks them with a dot and under-bracket: `'edges'` marks
  only the easy-to-miss ones (leading, trailing, doubled), `'all'` marks every space.
- Chips never change the text's width (no bold, shadow instead of padding), so the caret sits
  exactly where the mirror draws the text.
- Whole tokens act as one character: Backspace or Delete removes the token, and the arrow
  keys step over it.
- Clicking a palette chip inserts that token at the caret (replacing any selection) and keeps
  focus in the field. If the token is already in the field, the click instead toggles its `*`
  (optional on or off, for every copy of it); palette chips for tokens already used show that state. `palette="none"` hides the chips; leaving `tokens` empty gives a plain
  field that still shows space marks.

Pair it with a `.field` label; pass `id` and point the label's `for` at it, since the input
sits inside a wrapper.

Usage:
```svelte
<label class="field" for="naming-active">
	<span class="field-label">Each active</span>
</label>
<TokenField
	id="naming-active"
	name="active"
	bind:value={naming.active}
	tokens={[{ name: 'ingredient', description: 'Ingredient names' }, { name: 'dose' }]}
	spaces="all"
	required
/>
```
-->
<script lang="ts">
      import {
            hasToken,
            segment,
            type SpaceMarks,
            toggleOptional,
            tokenAt,
            type TokenOption,
            tokenPattern,
            unknownTokens
      } from './token-field.ts';

      interface Props {
		/** The template text, tokens written out, e.g. `"{actives}[ in {diluents}]"`. Bindable. */
		value?: string;
		/** Form field name the value posts under. */
		name?: string;
		/** Id of the input, for a `<label for>`. */
		id?: string;
		/** Tokens the field accepts; each is a palette chip (insert, or toggle `*` optional once used) and a "known" chip in the text. Empty for a plain field. @default [] */
		tokens?: TokenOption[];
		/** Opening and closing token delimiters. @default ['{', '}'] */
		delimiters?: readonly [string, string];
		/** Optional-section delimiters to tint, e.g. `['[', ']']`, or null for none. @default null */
		groups?: readonly [string, string] | null;
		/** Which spaces get a dot and under-bracket: `'none'`, `'edges'` (leading, trailing, doubled) or `'all'`. Spaces are drawn wide either way. @default 'none' */
		spaces?: SpaceMarks;
		/** Use a growing `<textarea>` instead of a one-line input. @default false */
		multiline?: boolean;
		/** Visible rows when `multiline`. @default 3 */
		rows?: number;
		/** Accept tokens not in `tokens` (they still show as unknown). When false they block submit. @default false */
		allowUnknown?: boolean;
		/** Where the insert chips go: `'below'` the field or `'none'`. @default 'below' */
		palette?: 'below' | 'none';
		/** Text before the palette chips. @default 'Insert' */
		paletteLabel?: string;
		/** Placeholder shown while empty. */
		placeholder?: string;
		/** Mark the field required. @default false */
		required?: boolean;
		/** Disable the field and its palette. @default false */
		disabled?: boolean;
		/** Make the field read-only; the palette is hidden. @default false */
		readonly?: boolean;
		/** Maximum length, characters. */
		maxlength?: number;
		/** Ids of help text describing the field (`aria-describedby`). */
		describedby?: string;
		/** Fires after each change, typed or inserted, with the new value. */
		oninput?: (value: string) => void;
	}

	let {
		value = $bindable(''),
		name,
		id,
		tokens = [],
		delimiters = ['{', '}'],
		groups = null,
		spaces = 'none',
		multiline = false,
		rows = 3,
		allowUnknown = false,
		palette = 'below',
		paletteLabel = 'Insert',
		placeholder,
		required = false,
		disabled = false,
		readonly = false,
		maxlength,
		describedby,
		oninput
	}: Props = $props();

	let field = $state<HTMLInputElement | HTMLTextAreaElement>();
	let mirror = $state<HTMLDivElement>();

	const known = $derived(tokens.map((token) => token.name));
	const segments = $derived(segment(value ?? '', { delimiters, groups, known, spaces }));
	const unknown = $derived(unknownTokens(value ?? '', known, delimiters));
	const wrap = (name: string) => `${delimiters[0]}${name}${delimiters[1]}`;

	$effect(() => {
		if (!field) return;
		field.setCustomValidity(
			!allowUnknown && unknown.length
				? `Unknown token${unknown.length > 1 ? 's' : ''}: ${unknown.map(wrap).join(', ')}`
				: ''
		);
	});

	function syncScroll() {
		if (!field || !mirror) return;
		mirror.scrollLeft = field.scrollLeft;
		mirror.scrollTop = field.scrollTop;
	}

	/** Replace `[start, end)` with `text`, put the caret after it and tell listeners. */
	function splice(start: number, end: number, text: string) {
		if (!field) return;
		const current = value ?? '';
		const next = current.slice(0, start) + text + current.slice(end);
		if (maxlength !== undefined && next.length > maxlength) return;
		value = next;
		field.value = next;
		const caret = start + text.length;
		field.setSelectionRange(caret, caret);
		oninput?.(next);
		requestAnimationFrame(syncScroll);
	}

	/** How each used token appears: absent, required, or optional (any copy marked `*`). */
	const usage = $derived.by(() => {
		const state = new Map<string, 'required' | 'optional'>();
		for (const match of (value ?? '').matchAll(tokenPattern(delimiters)))
			if (state.get(match[2]) !== 'optional')
				state.set(match[2], match[1] ? 'optional' : 'required');
		return state;
	});

	/** Insert the token at the caret, or toggle its `*` if the field already has it. */
	function insert(token: TokenOption) {
		if (!field || disabled || readonly) return;
		field.focus();
		const current = value ?? '';
		if (!hasToken(current, token.name, delimiters)) {
			splice(
				field.selectionStart ?? current.length,
				field.selectionEnd ?? current.length,
				wrap(token.name)
			);
			return;
		}
		const caret = field.selectionStart ?? current.length;
		const next = toggleOptional(current, token.name, delimiters);
		if (maxlength !== undefined && next.length > maxlength) return;
		// Keep the caret beside the same text: shift it by the marks added or removed before it.
		const shift = toggleOptional(current.slice(0, caret), token.name, delimiters).length - caret;
		value = next;
		field.value = next;
		const at = Math.max(0, Math.min(next.length, caret + shift));
		field.setSelectionRange(at, at);
		oninput?.(next);
		requestAnimationFrame(syncScroll);
	}

	function onkeydown(event: KeyboardEvent) {
		if (!field || event.altKey || event.metaKey || event.ctrlKey) return;
		const start = field.selectionStart ?? 0;
		const end = field.selectionEnd ?? 0;
		if (start !== end) return;
		const current = value ?? '';
		const before = tokenAt(current, start, 'before', delimiters);
		const after = tokenAt(current, start, 'after', delimiters);
		if (event.key === 'Backspace' && before && !readonly) {
			event.preventDefault();
			splice(before[0], before[1], '');
		} else if (event.key === 'Delete' && after && !readonly) {
			event.preventDefault();
			splice(after[0], after[1], '');
		} else if (event.key === 'ArrowLeft' && before && !event.shiftKey) {
			event.preventDefault();
			field.setSelectionRange(before[0], before[0]);
		} else if (event.key === 'ArrowRight' && after && !event.shiftKey) {
			event.preventDefault();
			field.setSelectionRange(after[1], after[1]);
		}
	}

	function handleInput() {
		oninput?.(value ?? '');
		syncScroll();
	}
</script>

<div class="token-field" class:multiline class:disabled>
	<div class="box" style:--rows={rows}>
		<div class="mirror" bind:this={mirror} aria-hidden="true">
			{#each segments as part, index (index)}
				{#if part.kind === 'token'}
					<span class="chip" class:unknown={!part.known} class:optional={part.optional}
						>{#if part.optional}<span class="mark">*</span>{/if}<span class="delim"
							>{delimiters[0]}</span
						>{part.name}<span class="delim">{delimiters[1]}</span></span
					>
				{:else if part.kind === 'space'}
					<span class="space">{' '}</span>
				{:else if part.kind === 'group'}
					<span class="group">{part.text}</span>
				{:else}
					{part.text}
				{/if}
			{/each}{#if multiline}&#8203;{/if}
		</div>
		{#if multiline}
			<textarea
				bind:this={field}
				bind:value
				{id}
				{name}
				{rows}
				{placeholder}
				{required}
				{disabled}
				{readonly}
				{maxlength}
				aria-describedby={describedby}
				aria-invalid={unknown.length && !allowUnknown ? 'true' : undefined}
				spellcheck="false"
				oninput={handleInput}
				onscroll={syncScroll}
				{onkeydown}></textarea>
		{:else}
			<input
				bind:this={field}
				bind:value
				{id}
				{name}
				{placeholder}
				{required}
				{disabled}
				{readonly}
				{maxlength}
				aria-describedby={describedby}
				aria-invalid={unknown.length && !allowUnknown ? 'true' : undefined}
				autocomplete="off"
				spellcheck="false"
				oninput={handleInput}
				onscroll={syncScroll}
				onselect={syncScroll}
				onkeyup={syncScroll}
				{onkeydown}
			/>
		{/if}
	</div>
	{#if palette === 'below' && tokens.length && !readonly}
		<div class="palette" role="group" aria-label="{paletteLabel} a token">
			<span class="palette-label">{paletteLabel}</span>
			{#each tokens as token (token.name)}
				{@const used = usage.get(token.name)}
				<button
					type="button"
					class="insert"
					class:used
					class:optional={used === 'optional'}
					aria-pressed={used ? used === 'optional' : undefined}
					title={[
						token.description,
						used ? `Click to make ${used === 'optional' ? 'required' : 'optional (*)'}` : undefined
					]
						.filter(Boolean)
						.join(' · ')}
					{disabled}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => insert(token)}
				>
					{used === 'optional' ? '*' : ''}{token.label ?? token.name}
				</button>
			{/each}
		</div>
	{/if}
	{#if unknown.length}
		<p class="unknown-note" role={allowUnknown ? undefined : 'alert'}>
			{unknown.length > 1 ? 'Unknown tokens' : 'Unknown token'}: {unknown.map(wrap).join(', ')}
			{#if known.length}(use {known.map(wrap).join(', ')}){/if}
		</p>
	{/if}
</div>

<style>
	.token-field {
		display: grid;
		gap: var(--space-2);
		max-width: 32rem;
		min-width: 0;
	}
	.box {
		position: relative;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-surface);
	}
	.box:focus-within {
		outline: 2px solid var(--color-accent);
		outline-offset: 1px;
		border-color: var(--color-accent);
	}
	.box:has([aria-invalid='true']) {
		border-color: var(--color-danger-border);
	}
	.disabled .box {
		opacity: 0.6;
	}
	/* The mirror and the field must share every metric so the caret lines up with the chips. */
	.mirror,
	.box input,
	.box textarea {
		box-sizing: border-box;
		width: 100%;
		margin: 0;
		padding: 0.55rem 0.8rem;
		border: 0;
		font: inherit;
		letter-spacing: normal;
		/* Wide spaces, identical on both layers so the caret still lines up. */
		word-spacing: 0.4em;
		line-height: 1.5;
		tab-size: 4;
	}
	.mirror {
		position: absolute;
		inset: 0;
		overflow: hidden;
		white-space: pre;
		color: var(--color-ink);
		pointer-events: none;
	}
	.multiline .mirror {
		white-space: pre-wrap;
		overflow-wrap: break-word;
	}
	.box input,
	.box textarea {
		position: relative;
		display: block;
		background: transparent;
		color: transparent;
		caret-color: var(--color-ink);
		outline: none;
		max-width: none;
	}
	.box textarea {
		resize: vertical;
		field-sizing: content;
		min-height: calc(var(--rows, 3) * 1.5em + 1.1rem);
	}
	.box input::placeholder,
	.box textarea::placeholder {
		color: var(--color-ink-faint);
	}
	.box input::selection,
	.box textarea::selection {
		background: color-mix(in srgb, var(--color-accent) 30%, transparent);
	}
	/* Chips take no extra width (shadow, not padding) so the text under the caret never shifts. */
	.chip {
		border-radius: var(--radius-sm);
		background: var(--color-accent-soft);
		box-shadow:
			0 0 0 2px var(--color-accent-soft),
			0 0 0 3px color-mix(in srgb, var(--color-accent) 35%, transparent);
		color: var(--color-accent-strong);
	}
	/* Optional (`*{token}`) chips: amber, with the * kept visible as the chip's lead. */
	.chip.optional {
		background: var(--color-warning-bg);
		box-shadow:
			0 0 0 2px var(--color-warning-bg),
			0 0 0 3px color-mix(in srgb, var(--color-warning-ink) 40%, transparent);
		color: var(--color-warning-ink);
	}
	.chip .mark {
		opacity: 0.75;
	}
	/* Braces stay in the text (so the caret lines up) but are invisible; they read as the chip's padding. */
	.chip .delim {
		color: transparent;
	}
	.chip.unknown {
		background: var(--color-danger-bg);
		box-shadow:
			0 0 0 2px var(--color-danger-bg),
			0 0 0 3px var(--color-danger-border);
		color: var(--color-danger-ink);
		text-decoration: underline dashed var(--color-danger-border);
		text-underline-offset: 3px;
	}
	.group {
		color: var(--color-accent);
	}
	.space {
		position: relative;
	}
	/* A centred dot plus a ⎵ under-bracket, drawn inside the (widened) space's own width. */
	.space::before {
		content: '';
		position: absolute;
		left: 50%;
		top: 50%;
		width: 3px;
		height: 3px;
		margin: -1px 0 0 -1.5px;
		border-radius: 50%;
		background: var(--color-ink-muted);
	}
	.space::after {
		content: '';
		position: absolute;
		left: 1px;
		right: 1px;
		bottom: 0.15em;
		height: 0.3em;
		border: 1px solid var(--color-ink-muted);
		border-top: 0;
		border-radius: 0 0 2px 2px;
		opacity: 0.7;
	}
	.palette {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		font-size: var(--text-sm);
	}
	.palette-label {
		color: var(--color-ink-muted);
	}
	.insert {
		font: inherit;
		font-size: var(--text-sm);
		padding: 0.1rem 0.55rem;
		border: 1px solid color-mix(in srgb, var(--color-accent) 35%, transparent);
		border-radius: var(--radius-pill);
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
		cursor: pointer;
	}
	.insert::before {
		content: '+ ';
		opacity: 0.6;
	}
	/* Already in the field: the chip toggles optional instead of inserting. */
	.insert.used::before {
		content: '⇄ ';
	}
	.insert.optional {
		border-color: color-mix(in srgb, var(--color-warning-ink) 40%, transparent);
		background: var(--color-warning-bg);
		color: var(--color-warning-ink);
	}
	.insert:hover:not(:disabled) {
		border-color: var(--color-accent);
	}
	.insert:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 1px;
	}
	.insert:disabled {
		cursor: default;
		opacity: 0.6;
	}
	.unknown-note {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--color-danger-ink);
	}
</style>
