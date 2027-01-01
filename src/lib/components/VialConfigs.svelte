<!--
@component
The compound builder's "Vial configurations": every way each line's dose can be pulled, with its preparation.

One block per active line with a dose, holding a compact card per configuration (best first)
side by side: which vials to pull, how each vial size is reconstituted (the adopted step, else
the labels' consensus step for that size), how much to draw from each and in all, and what is
left over. The configuration in use is highlighted; any other can be compared at a glance and
switched to with "Use this". Concentrations a label does not state are estimated as vial mass ÷
diluent and marked "≈". Each block has the id `configs-<slotId>`, so a grid row can jump to it.

Usage:
```svelte
<VialConfigs entries={configEntries} {locked} onchoose={(slotId, index) => choose(slotId, index)} />
```
-->
<script lang="ts">
      import MixedFraction from './MixedFraction.svelte';
      import BrandedName from './BrandedName.svelte';
      import { formatNdc } from '#lib/catalog/ndc.ts';
      import type { Rational } from '#lib/medication/rational.ts';
      import { readable, type Combination } from '#lib/compounds/generic-components.ts';
      import { configPrep } from '#lib/compounds/compound-configs.ts';
      import type { ConsensusStep } from '#lib/compounds/vial-prep-consensus.ts';

      interface Entry {
            slotId: string;
            label: string;
            doseUnit: string;
            dose: Rational;
            /** Configurations, best first. */
            configs: Combination[];
            /** Index of the configuration in use. */
            chosen: number;
            /** Reconstitution steps to match vial sizes against. */
            steps: ConsensusStep[];
            /** Where `steps` came from: the compound's adopted step, the labels' consensus, or nowhere. */
            stepSource: 'adopted' | 'labels' | null;
            /** Package title and NDC by package id, for naming the vials. */
            packages: Record<string, { title: string; ndc: string }>;
      }

      interface Props {
            /** One entry per active line that has a dose and at least one configuration. */
            entries: Entry[];
            /** Read-only: show the configuration in use without "Use this". @default false */
            locked?: boolean;
            /** The user picked configuration `index` for the line `slotId`. */
            onchoose: (slotId: string, index: number) => void;
      }
      let { entries, locked = false, onchoose }: Props = $props();

      const fmt = (value: number) => String(Number(value.toFixed(2)));
      const mass = (mg: number) => (mg >= 1000 ? `${fmt(mg / 1000)} g` : `${fmt(mg)} mg`);
</script>

{#if entries.length}
      <section class="configs" aria-labelledby="configs-heading">
            <header>
                  <h2 id="configs-heading">Vial configurations</h2>
                  <span>every way to pull each dose, with its preparation</span>
            </header>
            {#each entries as entry (entry.slotId)}
                  <div class="line" id="configs-{entry.slotId}">
                        <div class="line-head">
                              <strong><BrandedName text={entry.label} /></strong>
                              <span class="dose"><MixedFraction {...readable(entry.dose, entry.doseUnit)} /></span>
                              <span class="source">
                                    {entry.stepSource === 'adopted'
                                          ? 'steps: adopted in this compound'
                                          : entry.stepSource === 'labels'
                                                ? 'steps: label consensus, not adopted'
                                                : 'no reconstitution steps on file'}
                              </span>
                        </div>
                        <div class="cards" role="radiogroup" aria-label="Vial configurations for {entry.label}">
                              {#each entry.configs as config, index}
                                    {@const prep = configPrep(config, entry.dose, entry.doseUnit, entry.steps)}
                                    {@const inUse = index === entry.chosen}
                                    <article class="card" class:in-use={inUse} role="radio" aria-checked={inUse}>
                                          <div class="card-head">
                                                <span class="rank">{index === 0 ? 'Best' : `Option ${index + 1}`}</span>
                                                <span class="meta">
                                                      {prep.vials} vial{prep.vials === 1 ? '' : 's'}
                                                      {#if config.waste.n > 0}· <MixedFraction {...readable(config.waste, entry.doseUnit)} /> over{:else}· exact{/if}
                                                </span>
                                                {#if inUse}
                                                      <span class="tag">In use</span>
                                                {:else if !locked}
                                                      <button type="button" onclick={() => onchoose(entry.slotId, index)}>Use this</button>
                                                {/if}
                                          </div>
                                          <table>
                                                <tbody>
                                                      {#each prep.picks as pick}
                                                            {@const pkg = entry.packages[pick.packageId]}
                                                            <tr>
                                                                  <th scope="row" title={pkg ? `${pkg.title} · ${formatNdc(pkg.ndc)}` : undefined}>
                                                                        {pick.count}× <MixedFraction {...readable(pick.amount, entry.doseUnit)} />
                                                                  </th>
                                                                  <td class="step">
                                                                        {#if pick.step}
                                                                              + {fmt(pick.step.diluentMl)} mL {pick.step.diluents.join(' or ') || 'diluent'}
                                                                              {#if pick.mgPerMl}→ {pick.approximate ? '≈' : ''}{fmt(pick.mgPerMl)} mg/mL{/if}
                                                                        {:else}
                                                                              <span class="missing">no step</span>
                                                                        {/if}
                                                                  </td>
                                                                  <td class="draw">
                                                                        {#if pick.drawnMl !== null}draw {fmt(pick.drawnMl)} mL{:else if pick.drawnMg !== null}draw {mass(pick.drawnMg)}{/if}
                                                                  </td>
                                                            </tr>
                                                      {/each}
                                                </tbody>
                                          </table>
                                          <div class="card-foot">
                                                {#if prep.drawnMl !== null}
                                                      Total drawn <strong>{fmt(prep.drawnMl)} mL</strong>
                                                {:else}
                                                      <span class="missing">Volume unknown until each vial size has a step</span>
                                                {/if}
                                          </div>
                                    </article>
                              {/each}
                        </div>
                  </div>
            {/each}
      </section>
{/if}

<style>
      .configs {
            margin: 0.75rem 0;
      }
      header {
            display: flex;
            align-items: baseline;
            gap: 0.6rem;
            margin-bottom: 0.3rem;
      }
      h2 {
            margin: 0;
            font-size: 0.75rem;
            font-weight: 750;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: #2a2f3a;
      }
      header span,
      .source {
            color: #8a93a2;
            font-size: 0.75rem;
      }
      .line {
            padding: 0.35rem 0;
            border-top: 1px solid #e3e7ee;
            scroll-margin-top: 4rem;
      }
      .line:target .line-head {
            background: #fff7d6;
      }
      .line-head {
            display: flex;
            align-items: baseline;
            gap: 0.5rem;
            margin-bottom: 0.3rem;
            font-size: 0.82rem;
      }
      .dose {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.78rem;
      }
      .source {
            margin-left: auto;
      }
      .cards {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
            gap: 0.4rem;
      }
      .card {
            border: 1px solid #dde2ea;
            border-radius: 4px;
            background: #fff;
            font-size: 0.78rem;
      }
      .card.in-use {
            border-color: #4b45a8;
            box-shadow: inset 3px 0 0 #4b45a8;
      }
      .card-head {
            display: flex;
            align-items: center;
            gap: 0.4rem;
            padding: 0.2rem 0.4rem;
            border-bottom: 1px solid #eef1f5;
            background: #fafbfc;
      }
      .rank {
            font-weight: 700;
      }
      .meta {
            color: #6b7585;
      }
      .card-head > :last-child {
            margin-left: auto;
      }
      .tag {
            padding: 0 0.35rem;
            border-radius: 3px;
            background: #4b45a8;
            color: #fff;
            font-size: 0.68rem;
            font-weight: 700;
      }
      .card-head button {
            padding: 0 0.4rem;
            border: 1px solid #c9d1dc;
            border-radius: 3px;
            background: #fff;
            font: inherit;
            font-size: 0.72rem;
            cursor: pointer;
      }
      .card-head button:hover {
            border-color: #4b45a8;
            color: #4b45a8;
      }
      table {
            width: 100%;
            border-collapse: collapse;
      }
      th,
      td {
            padding: 0.15rem 0.4rem;
            text-align: left;
            font-weight: 400;
            white-space: nowrap;
      }
      th {
            font-weight: 600;
      }
      .step {
            color: #4a5567;
            white-space: normal;
      }
      .draw {
            text-align: right;
            color: #1f6f60;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      .card-foot {
            padding: 0.2rem 0.4rem;
            border-top: 1px solid #eef1f5;
            color: #4a5567;
      }
      .missing {
            color: #a3282a;
            font-style: italic;
      }
</style>
