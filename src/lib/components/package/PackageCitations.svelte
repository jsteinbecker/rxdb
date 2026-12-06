<!--
@component
PackageDetail's footnotes.

Renders the ingredient corrections, the numbered sources every citation mark points to,
and the hand-entered overrides with their citations, plus the toggle that shows every
mark at once. Buttons and value formatting are the parent's snippets.

Usage:
```svelte
<PackageCitations {uid} {corrections} {sources} {overrides} {overrideFields} {deleteMessage}
	bind:showSources {overrideValue} {editButton} {deleteButton} />
```
-->
<script lang="ts">
      import type { Snippet } from 'svelte';
      import OverrideCitation from '#lib/components/OverrideCitation.svelte';
      import { AMBIGUITY_KINDS } from '#lib/catalog/labeler-ambiguity.ts';
      import type { PropertyOverride } from '#lib/curation/property-override-fields.ts';

      interface Props {
            /** PackageDetail's `$props.id()`, prefixing the footnote anchors the marks link to. */
            uid: string;
            /** Ingredient corrections, each with its footnote mark and the evidence for it. */
            corrections: { id: string; mark: string; text: string; evidence: { kind: string; source: string; excerpt: string }[] }[];
            /** The numbered sources, in the order their `[n]` marks were assigned. */
            sources: { id: string; name: string; url?: string | null; detail: (string | null | undefined)[] }[];
            /** Hand-entered overrides as `[field key, override]` pairs, lettered in this order. */
            overrides: [string, PropertyOverride][];
            /** The fields that can be overridden, for their labels. */
            overrideFields: { key: string; label: string }[];
            /** The result of the last delete ('' when none), announced under the list. */
            deleteMessage: string;
            /** Whether every citation mark shows, not only on hover. Bindable. */
            showSources: boolean;
            /** Renders an override's value: receives the key, the stored value and the field's label. */
            overrideValue: Snippet<[string, string, string]>;
            /** Renders the edit pencil: receives the override keys and the field's label. */
            editButton: Snippet<[string[], string]>;
            /** Renders the delete button: receives the override key and the field's label. */
            deleteButton: Snippet<[string, string]>;
      }
      let {
            uid,
            corrections,
            sources,
            overrides,
            overrideFields,
            deleteMessage,
            showSources = $bindable(),
            overrideValue,
            editButton,
            deleteButton
      }: Props = $props();
</script>

{#if corrections.length}
      <footer class="wide citations">
            <h4>Corrections</h4>
            <ul class="note-list">
                  {#each corrections as c (c.id)}
                        <li id={`${uid}-${c.id}-note`}>
                              <sup>{c.mark}</sup>
                              {c.text}.
                              {#if c.evidence.length}
                                    <ul class="evidence">
                                          {#each c.evidence as ev, i (i)}
                                                <li><b>{ev.kind}</b> ({ev.source}): {ev.excerpt}</li>
                                          {/each}
                                    </ul>
                              {/if}
                        </li>
                  {/each}
            </ul>
      </footer>
{/if}
<footer class="wide citations">
      <h4>
            Sources
            <button class="link-button" type="button" aria-pressed={showSources} onclick={() => (showSources = !showSources)}
            >{showSources ? 'Hide' : 'Show'} source marks on every value</button>
      </h4>
      <ol>
            {#each sources as source, i (source.id)}
                  <li id={`${uid}-source-${i + 1}`}>
                        {#if source.url}<a href={source.url} target="_blank" rel="noreferrer">{source.name}</a
                        >{:else}{source.name}{/if}{#if source.detail.some(Boolean)}{` — ${source.detail.filter(Boolean).join(' · ')}`}{/if}
                  </li>
            {/each}
      </ol>
</footer>
{#if overrides.length}
      <footer class="wide citations">
            <h4>Manual citations</h4>
            <ol class="manual-list">
                  {#each overrides as [key, override], i (key)}
                        <li id={`${uid}-override-${i + 1}`}>
                              <b>{overrideFields.find((field) => field.key === key)?.label ?? key}:</b>
                              {@render overrideValue(key, override.value, overrideFields.find((field) => field.key === key)?.label ?? key)}{@render editButton([key], 'this property')}
                              {#if override.ambiguity}<span class="ambiguity-tag"
                              >{AMBIGUITY_KINDS[override.ambiguity.kind]?.label ?? override.ambiguity.kind}</span
                              >
                                    {#if override.ambiguity.note}
                                          <i>{override.ambiguity.note}</i>{/if}
                              {/if}
                              <div class="citation-source"><OverrideCitation {override}/></div>
                              {@render deleteButton(key, overrideFields.find((field) => field.key === key)?.label ?? key)}
                        </li>
                  {/each}
            </ol>
            {#if deleteMessage}<p class="delete-error">{deleteMessage}</p>{/if}
      </footer>
{/if}
