<!--
@component
PackageDetail's reconstitution (or, for a dual-chamber pack, activation) section.

For a ready-to-use liquid it draws the filled container (a vial for injectables, a bottle otherwise) at
its concentration. Otherwise it renders the diagram, each label row's diluent, volume and concentration, and its edit menu. Citation
marks, pencils and number formatting are the parent's snippets; the open row menu is shared
with the parent so one menu is open at a time.
-->
<script lang="ts">
      import type { Snippet } from 'svelte';
      import type { StagedPackage } from '../../catalog/types';
      import type { SourceId } from './format.ts';
      import { nextAddedRowId } from '#lib/curation/property-override-fields.ts';
      import { liquidConcentration } from '#lib/catalog/package-title.ts';
      import { dualChamber } from '#lib/labels/dual-chamber.ts';
      import { isOralDryFillForm } from '#lib/medication/ingredient-content.ts';
      import ReconstitutionDiagram from '#lib/components/ReconstitutionDiagram.svelte';
      import DualChamberDiagram from '#lib/components/DualChamberDiagram.svelte';

      type Step = StagedPackage['reconstitution'][number];
      interface Props {
            /** The package being shown. */
            item: StagedPackage;
            /** Lay the section out as a detail-page card (the NDC page's grid). */
            cards: boolean;
            /** Whether override editing is on (shows row menus and the add row). */
            editing: boolean;
            /** The dual-chamber container, when the pack is one; switches to "activation". */
            chambers: ReturnType<typeof dualChamber>;
            /** The package's resolved volume. */
            volume: StagedPackage['resolvedVolume'];
            /** The concentration of a ready-to-use liquid, when the package is one. */
            liquid: ReturnType<typeof liquidConcentration> | null;
            /** Inputs for `ReconstitutionDiagram` (diluent, drug content in mg, vial capacity in mL); null hides it. */
            diagram: { diluentName: string | null; contentMg: number | null; capacityMl: number | null } | null;
            /** A step's final volume (mL) and concentration (mg/mL), calculated when the label leaves them out. */
            calculated: (step: Step) => { finalVolumeMl: number | null; mgPerMl: number | null };
            /** A substance's display name. */
            substance: (name: string) => string;
            /** Id of the open row menu, shared with the parent so one menu is open at a time. Bindable. */
            rowMenu: string | null;
            /** Closes the menu and starts editing these override keys. */
            openFromMenu: (keys: string[]) => void;
            /** Called with the override keys to edit. */
            onedit?: (keys: string[]) => void;
            /** Renders a value's citation and edit pencil: receives the override keys, the field's label and the fallback source. */
            edit: Snippet<[string[], string, (SourceId | null)?]>;
            /** Renders the numbered citation mark for a source (`spl`, `rxnav`…). */
            src: Snippet<[SourceId]>;
            /** Renders a quantity: receives the value and its unit. */
            qty: Snippet<[number, string]>;
            /** Renders a calculated value's chip: receives the value, its unit and the formula shown on hover. */
            calcChip: Snippet<[number, string, string]>;
      }
      let {
            item,
            cards,
            editing,
            chambers,
            volume,
            liquid,
            diagram,
            calculated,
            substance,
            rowMenu = $bindable(),
            openFromMenu,
            onedit,
            edit,
            src,
            qty,
            calcChip
      }: Props = $props();

      /** mg/mL from a "50 mg/mL" style concentration; null for units, mEq and other non-mass amounts. */
      const MG_PER = { g: 1000, mg: 1, mcg: 0.001, µg: 0.001, ug: 0.001 } as Record<string, number>;
      function mgPerMlOf(concentration: string): number | null {
            const m = concentration.match(/^([\d.]+)\s*([a-zµ]+)\/mL$/i);
            const factor = m ? MG_PER[m[2].toLowerCase()] : undefined;
            return m && factor ? Number(m[1]) * factor : null;
      }
</script>

<section class:detail-section={cards} class="wide">
      <h4>{chambers ? 'Activation, concentration' : liquid && !item.reconstitution.length ? 'Concentration' : 'Reconstitution, concentration'} and volume{@render src('spl')}</h4>
      {#if liquid}
            <!-- Nothing to reconstitute: the container already holds its final concentration. -->
            <p class="resolved-summary">
                  <strong>Ready to use, no reconstitution.</strong>
                  {liquid.volumeMl} mL at {liquid.actives.map((a) => `${substance(a.name)} ${a.concentration}`).join(' / ')}:
                  {liquid.actives.map((a) => a.total).join(' / ')} in the container.
            </p>
            {@const single = liquid.actives.length === 1 ? liquid.actives[0] : null}
            {@const mgPerMl = single ? mgPerMlOf(single.concentration) : null}
            <ReconstitutionDiagram
                  ready
                  finalVolumeMl={liquid.volumeMl}
                  diluentMl={null}
                  concentrationMgPerMl={mgPerMl}
                  container={/INJECT|INFUS/i.test(item.doseForm ?? '') ? 'vial' : 'bottle'}
            />
      {/if}
      {#if chambers}
            <!-- Powder and diluent share one container behind a seal: no vial is
                 drawn up, so the vial diagram and "diluent to add" do not apply. -->
            <p class="resolved-summary">
                  <strong>{chambers.system ? `${chambers.system} dual-chamber ${chambers.container}` : `Dual-chamber ${chambers.container}`}.</strong>
                  The diluent chamber holds {chambers.diluentMl != null ? `${chambers.diluentMl} mL of ` : ''}{chambers.diluent ?? 'diluent'};
                  break the seal to mix it with the drug chamber, then give the whole {chambers.container}. Nothing is drawn up or added.
            </p>
            <DualChamberDiagram
                  system={chambers.system}
                  container={chambers.container}
                  contentMg={diagram?.contentMg ?? null}
                  diluentName={chambers.diluent}
                  diluentMl={chambers.diluentMl ?? volume?.diluentMl ?? null}
                  finalVolumeMl={volume?.finalVolumeMl ?? null}
                  concentrationMgPerMl={volume?.concentrationMgPerMl ?? null}
            />
            <p class="muted">Label: “{chambers.evidence}”</p>
      {/if}
      {#if volume && (!chambers || editing)}
            <!-- The diagram labels every resolved value, so the numbers are written out
                 only when there is nothing to draw. While editing, a drawn diagram keeps
                 just a row of labelled override buttons. -->
            {@const drawn = !!chambers || (!!diagram && ((volume.finalVolumeMl ?? 0) > 0 || (volume.diluentMl ?? 0) > 0))}
            {@const displacementKnown = volume.powderDisplacementMl != null || (volume.finalVolumeMl != null && volume.diluentMl != null)}
            {@const anyKnown = volume.finalVolumeMl !== null || volume.concentrationMgPerMl !== null || volume.diluentMl !== null}
            {@const anyMissing = volume.finalVolumeMl === null || volume.concentrationMgPerMl === null || volume.diluentMl === null || !displacementKnown || volume.meaning === 'unknown'}
            {#if !drawn && (anyKnown || !editing)}
            <!-- Only resolved values get a slot; on the detail cards, what's missing is
                 listed once in the muted override line below instead of as dashes. -->
            <p class="resolved-summary">
                  {#if volume.finalVolumeMl !== null || !cards}<span class="stat"><strong>Resolved volume:</strong>
                  {#if volume.finalVolumeMl === null}Unresolved{:else}{@render qty(volume.finalVolumeMl, 'mL')} final{/if}{@render edit(
                  ['resolvedVolume.finalVolumeMl'],
                  'resolved volume'
            )}</span>{/if}
                  {#if volume.concentrationMgPerMl !== null || (editing && !cards)}
                        <span class="stat"><strong>Resolved concentration:</strong>
                        {#if volume.concentrationMgPerMl === null}— mg/mL{:else}{@render qty(volume.concentrationMgPerMl, 'mg/mL')}{/if}{@render edit(
                        ['resolvedVolume.concentrationMgPerMl'],
                        'resolved concentration'
                  )}</span>{/if}
                  {#if volume.diluentMl !== null || (editing && !cards)}
                        <span class="stat"><strong>Diluent added:</strong>
                        {#if volume.diluentMl === null}— mL{:else}{@render qty(volume.diluentMl, 'mL')}{/if}{@render edit(
                        ['resolvedVolume.diluentMl'],
                        'diluent added'
                  )}</span>{/if}
                  {#if displacementKnown || (editing && !cards)}
                        {@const displacement = volume.powderDisplacementMl ??
                        (volume.finalVolumeMl != null && volume.diluentMl != null
                              ? Math.max(0, volume.finalVolumeMl - volume.diluentMl)
                              : null)}
                        <span class="stat"><strong>Powder displacement:</strong>
                        {#if displacement === null}— mL{:else}{@render qty(displacement, 'mL')}{/if}{@render edit(
                        ['resolvedVolume.powderDisplacementMl'],
                        'powder displacement'
                  )}</span>{/if}
            </p>
            {/if}
            {#if diagram && !chambers}
                  <ReconstitutionDiagram
                        finalVolumeMl={volume.finalVolumeMl}
                        diluentMl={volume.diluentMl}
                        powderDisplacementMl={volume.powderDisplacementMl}
                        concentrationMgPerMl={volume.concentrationMgPerMl}
                        diluentName={diagram.diluentName}
                        contentMg={diagram.contentMg}
                        capacityMl={diagram.capacityMl}
                        container={isOralDryFillForm(item.doseForm) ? 'bottle' : 'vial'}
                  />
            {/if}
            {#if volume.concentrationConflict}
            <p class="muted">
                  The label states about {@render qty(volume.concentrationConflict.statedMgPerMl, 'mg/mL')},
                  but withdraws {@render qty(volume.concentrationConflict.withdrawnMl, 'mL')} for the vial;
                  the concentration here is taken from the volume.
            </p>
            {/if}
            {#if editing && (drawn || (cards && anyMissing))}
            <p class="muted resolved-summary">
                  {#if drawn}
                  Override resolved: final volume{@render edit(['resolvedVolume.finalVolumeMl'], 'resolved volume')}
                  · concentration{@render edit(['resolvedVolume.concentrationMgPerMl'], 'resolved concentration')}
                  · diluent added{@render edit(['resolvedVolume.diluentMl'], 'diluent added')}
                  · powder displacement{@render edit(['resolvedVolume.powderDisplacementMl'], 'powder displacement')}
                  · package volume meaning ({volume.meaning}){@render edit(['resolvedVolume.meaning'], 'package volume meaning')}
                  {:else}
                  {@const missing = [
                        volume.finalVolumeMl === null && (['final volume', 'resolvedVolume.finalVolumeMl']),
                        volume.concentrationMgPerMl === null && (['concentration', 'resolvedVolume.concentrationMgPerMl']),
                        volume.diluentMl === null && (['diluent added', 'resolvedVolume.diluentMl']),
                        !displacementKnown && (['powder displacement', 'resolvedVolume.powderDisplacementMl']),
                        volume.meaning === 'unknown' && (['package volume meaning', 'resolvedVolume.meaning'])
                  ].filter((entry): entry is [string, string] => !!entry)}
                  Not resolved:
                  {#each missing as [label, key], i (key)}{i ? ' · ' : ' '}{label}{@render edit([key], label)}{/each}
                  {/if}
            </p>
            {:else if (!drawn || volume.meaning !== 'final') && !(cards && volume.meaning === 'unknown')}
            <!-- "Final" is already the diagram's top label; other meanings still need saying. -->
            <p class="muted">
                  Package volume meaning: {volume.meaning}.{@render edit(
                  ['resolvedVolume.meaning'],
                  'package volume meaning'
            )}
            </p>
            {/if}
      {/if}
      {#if item.reconstitution.length}
            <div class="table-wrap">
                  <table class="data-table">
                        <thead
                        >
                        <tr
                        >
                              <th>Route</th>
                              <th>{chambers ? 'Drug chamber' : 'Vial content'}</th>
                              <th>{chambers ? 'Diluent chamber' : 'Diluent to add'}</th>
                              <th>Diluent</th>
                              <th
                              >Stated final volume
                              </th
                              >
                              <th>Stated concentration</th>
                              {#if editing}
                                    <th
                                    ><span class="visually-hidden">Row actions</span></th
                                    >
                              {/if}
                        </tr
                        >
                        </thead
                        >
                        <tbody>
                        {#each item.reconstitution as step, i (i)}
                              {@const calc = calculated(step)}
                              {@const rowKey = `reconstitution.${step.id ?? i}`}
                              <tr>
                                    <td
                                    >{#if step.routes?.length}{step.routes.join(', ')}{:else}<span class="empty">Not stated</span>{/if}{@render edit(
                                          [`${rowKey}.routes`],
                                          'routes'
                                    )}
                                          {#if step.id && step.id === volume?.rowId}
                                                <span class="muted">(default)</span>{/if}
                                    </td
                                    >
                                    <td
                                    >{#if step.vialMassMg === null}<span class="empty">Not stated</span>{:else}{@render qty(step.vialMassMg, 'mg')}{/if}{@render edit(
                                          [`${rowKey}.vialMassMg`],
                                          'vial content'
                                    )}</td
                                    >
                                    <td
                                    >{@render qty(step.diluentMl, 'mL')}{@render edit(
                                          [`${rowKey}.diluentMl`],
                                          'diluent to add'
                                    )}</td
                                    >
                                    <td
                                    >{#if step.diluents?.length || chambers?.diluent}{step.diluents?.length ? step.diluents.join(' or ') : chambers?.diluent}{:else}<span class="empty">Not stated</span>{/if}{@render edit(
                                          [`${rowKey}.diluents`],
                                          'diluent'
                                    )}</td
                                    >
                                    <td
                                    >
                                          {#if step.finalVolumeMl != null}{@render qty(step.finalVolumeMl, 'mL')}
                                          {:else if calc.finalVolumeMl != null}{@render calcChip(
                                                calc.finalVolumeMl, 'mL',
                                                `Calculated: ${step.vialMassMg} mg ÷ ${step.concentrations[0].mgPerMl} mg/mL`
                                          )}{:else}<span class="empty">Not stated</span>
                                          {/if}{@render edit(
                                          [`${rowKey}.finalVolumeMl`],
                                          'final volume'
                                    )}</td
                                    >
                                    <td
                                    >
                                          {#each step.concentrations as concentration, c (c)}
                                                <div>
                                                      {@render qty(concentration.mgPerMl, 'mg/mL')}{concentration.name
                                                      ? ` ${concentration.name.toLowerCase()}`
                                                      : ''}{@render edit(
                                                      [`${rowKey}.concentrations.${c}.mgPerMl`],
                                                      'concentration'
                                                )}
                                                </div>
                                          {:else}
                                                {#if calc.mgPerMl != null}{@render calcChip(
                                                      calc.mgPerMl, 'mg/mL',
                                                      `Calculated: ${step.vialMassMg} mg ÷ ${step.finalVolumeMl} mL`
                                                )}{:else}<span class="empty">Not stated</span>
                                                {/if}
                                          {/each}
                                    </td
                                    >
                                    {#if editing}
                                          <td class="row-actions">
                                                <button
                                                      class="row-menu-trigger"
                                                      type="button"
                                                      aria-label={`Actions for reconstitution ${i + 1}`}
                                                      aria-haspopup="menu"
                                                      aria-expanded={rowMenu === rowKey}
                                                      onclick={() => (rowMenu = rowMenu === rowKey ? null : rowKey)}>
                                                      ⋯
                                                </button
                                                >
                                                {#if rowMenu === rowKey}
                                                      <div class="row-menu" role="menu">
                                                            <button
                                                                  type="button"
                                                                  role="menuitem"
                                                                  onclick={() =>
															openFromMenu([
																`${rowKey}.concentrations.${step.concentrations.length}.mgPerMl`
															])}>Add a concentration
                                                            </button
                                                            >
                                                            <button
                                                                  type="button"
                                                                  role="menuitem"
                                                                  onclick={() => openFromMenu([`${rowKey}.removed`])}>
                                                                  Remove row
                                                            </button
                                                            >
                                                      </div>
                                                {/if}
                                          </td>
                                    {/if}
                              </tr>
                        {/each}
                        </tbody>
                  </table>
            </div>
      {/if}
      {#if editing}
            <button
                  class="add-row"
                  type="button"
                  onclick={() => onedit?.([`reconstitution.${nextAddedRowId(item)}.diluentMl`])}
            >+ Add reconstitution row
            </button
            >
      {/if}
</section>
