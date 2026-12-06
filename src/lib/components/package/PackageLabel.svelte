<!--
@component
PackageDetail's "Label" section.

Shows the DailyMed SPL and openFDA label this package's facts come from, and the label's
sections (via `SplLabelSections`).

Usage:
```svelte
<PackageLabel {item} {cards} {active} {inactive} {src} />
```
-->
<script lang="ts">
      import type { Snippet } from 'svelte';
      import type { StagedPackage } from '../../catalog/types';
      import { date, flag, type SourceId } from './format.ts';
      import type { LabelIngredient } from '../../catalog/types';
      import SplLabelSections from '#lib/components/SplLabelSections.svelte';

      interface Props {
            /** The package whose label is shown. */
            item: StagedPackage;
            /** Lay the section out as a detail-page card (the NDC page's grid). */
            cards: boolean;
            /** The label's active ingredients. */
            active: LabelIngredient[];
            /** The label's inactive ingredients. */
            inactive: LabelIngredient[];
            /** Renders the numbered citation mark for a source (`spl`, `rxnav`…). */
            src: Snippet<[SourceId]>;
      }
      let {
            item,
            cards,
            active,
            inactive,
            src
      }: Props = $props();
      const d = $derived(item.details);
</script>

<section class:detail-section={cards} class="wide">
      <h4>Label (DailyMed / openFDA)</h4>
      <dl>
            <dt>SPL</dt>
            <dd>
                  {#if item.splSetId}
                        <a
                              href={`https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${item.splSetId}`}
                              rel="noreferrer"
                              target="_blank">{item.splTitle ?? item.splSetId}</a
                        >
                        {#if d?.spl?.version}· v{d.spl.version}{/if}
                        {#if d?.spl?.publishedDate}· published {d.spl.publishedDate}{/if}
                        {#if d?.spl?.siblingNdc}· via sibling NDC {d.spl.siblingNdc}{/if}
                  {:else}
                        {flag(item.splPresent, 'Present', 'None found')}
                  {/if}{@render src('spl')}
            </dd>
            {#if item.splSetId}
                  <dt>SPL set ID</dt>
                  <dd class="mono">{item.splSetId}{@render src('spl')}</dd>
            {/if}
            {#if d?.product?.splId}
                  <dt>SPL document ID</dt>
                  <dd class="mono">{d.product.splId}{@render src('ndc')}</dd>
            {/if}
            {#if d?.spl?.doseForm}
                  <dt>SPL dose form</dt>
                  <dd>{d.spl.doseForm}{@render src('spl')}</dd>
            {/if}
            {#if item.labelIngredients.length}
                  <dt>Label ingredients</dt>
                  <dd>
                        {#if !active.length && !inactive.length && d?.spl?.siblingNdc}
                              <div class="muted">
                                    Every product on this label, not only this one: the label does not list
                                    this package.
                              </div>
                        {/if}
                        {#each ['active', 'inactive', null] as kind}
                              {@const names = item.labelIngredients.filter((ingredient) => ingredient.kind === kind)}
                              {#if names.length}
                                    <div><span class="muted">{kind === 'active' ? 'Active' : kind === 'inactive' ? 'Excipient' : 'Listed'}:</span>
                                          {names.map((ingredient) => ingredient.name).join('; ')}</div>
                              {/if}
                        {/each}{@render src('label')}
                  </dd>
            {/if}
            {#if d?.label}
                  <dt>openFDA label</dt>
                  <dd>
                        effective {date(d.label.effectiveTime) ?? '?'}{d.label.version
                        ? ` · v${d.label.version}`
                        : ''}{d.label.setId && d.label.setId !== item.splSetId
                        ? ` · set ${d.label.setId}`
                        : ''}{@render src('label')}
                  </dd>
            {/if}
            {#if d?.spl?.otherLabels.length}
                  <dt>Other labels</dt>
                  <dd>{d.spl.otherLabels.map((l) => l.title ?? l.setId).join('; ')}{@render src('spl')}</dd>
            {/if}
      </dl>
      <SplLabelSections
            sections={d?.label?.sections ?? []}
            scope={d?.label?.scope ?? null}
      />
</section>
