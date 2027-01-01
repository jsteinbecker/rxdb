<!--
@component
`/compounds/[id]`: the compound builder.

`[id]` is the compound's slug (`cefazolin-2-g-in-50-ml`); a legacy UUID redirects to it, and an
action that renames the compound redirects to the new slug.

Edits one compound as a tight spreadsheet-like grid (`CompoundLineRow` per line): row number,
component, concentration, dose, volume, final concentration and the vial configuration in use.
A faded trailing row, live only in its first cell, opens `AddComponentPanel` to add the next
component ("/" from anywhere does too). Every edit recalculates what it can: each line keeps
dose = concentration × volume, a dose or volume typed with no concentration takes the drug +
route's standard concentration, the single diluent is made up to an explicit total (typing the
diluent's volume moves the total instead), and the total and final concentrations follow.
Calculated cells are tinted and marked "ƒ" (see the legend), and any cell a calculation just
changed flashes. Cells offer the formulary's standard values as chips while focused. Below the
grid, `VialConfigs` lays out every vial configuration per line with its preparation, so any
can be compared and switched to; then the pull list, what each line may be filled from
(`AllowedPicker`, under its row) and label reconstitution consensus (`VialPreparation`).
Posts to `?/add`, `?/pin`, `?/saveLines`,
`?/remove`, `?/setSaved`, `?/setRoute`, `?/setVials`, `?/adoptVialPrep`, `?/clearVialPrep`
and `?/delete`.
-->
<script lang="ts">
  import type { PageProps } from './$types';
  import { enhance } from '$app/forms';
  import { resolve } from '$app/paths';
  import {DetailHeader} from '#lib/components/detail/index.ts';
  import { Badge, Button } from '#lib/components/ui/index.ts';
  import { invalidateAll } from '$app/navigation';
  import AddComponentPanel from '#lib/components/AddComponentPanel.svelte';
  import CompoundLineRow from '#lib/components/CompoundLineRow.svelte';
  import AllowedPicker from '#lib/components/AllowedPicker.svelte';
  import VialConfigs from '#lib/components/VialConfigs.svelte';
  import QuantityField from '#lib/components/QuantityField.svelte';
  import VialPreparation from '#lib/components/VialPreparation.svelte';
  import {
    applyEdit,
    balanceDiluent,
    effectiveTotalVolume,
    finalConcentrations,
    isSafeRational,
    totalFollowingLines,
    VOLUME_UNIT,
    type Field,
    type Line
  } from "#lib/compounds/compound-builder.ts";
  import { formatRational, serializeRational, type Rational } from "#lib/medication/rational.ts";
  import { INJECTION_ROUTES } from '#lib/labels/reconstitution-terms.ts';
  import MixedFraction from '#lib/components/MixedFraction.svelte';
  import BrandedName from '#lib/components/BrandedName.svelte';
  import { formatNdc } from '#lib/catalog/ndc.ts';
  import { parseRational } from '#lib/medication/rational.ts';
  import { readable, vialCombinations, type Combination } from '#lib/compounds/generic-components.ts';
  import { fillFromStandards, reconLines } from '#lib/compounds/compound-configs.ts';
  import type { Standard } from '#lib/compounds/compound-builder.ts';

  let { data, form }: PageProps = $props();

  const compound = $derived(data.compound);
  const locked = $derived(compound.locked);

  // Editable copies; they restart from the server's whenever it sends new data.
  let lines = $derived<Line[]>(compound.lines);
  let total = $derived<Rational | null>(compound.total);
  let totalText = $derived(compound.total ? formatRational(compound.total) : '');

  // An empty compound opens straight into the search.
  let pickerOpen = $state(!data.compound.lines.length && !data.compound.locked);
  let menuFor = $state<string | null>(null); // 'header' or a slotId
  let saveForm: HTMLFormElement | undefined = $state();
  let payloadInput: HTMLInputElement | undefined = $state();
  let removeForm: HTMLFormElement | undefined = $state();
  let removeSlot: HTMLInputElement | undefined = $state();

  const sum = $derived(effectiveTotalVolume(lines, null));

  // Vials each line can draw on, and the ways its dose can be pulled from them.
  const vialsBySlot = $derived(
    new Map(
      compound.lines.map((line) => [
        line.slotId,
        line.vials.flatMap((vial) => {
          const amount = parseRational(vial.amount);
          return amount ? [{ ...vial, amount }] : [];
        })
      ])
    )
  );
  const proposals = $derived(
    new Map<string, Combination[]>(
      lines.map((line) => {
        const vials = vialsBySlot.get(line.slotId) ?? [];
        return [line.slotId, line.dose && vials.length ? vialCombinations(line.dose, line.doseUnit, vials) : []];
      })
    )
  );
  /** The proposal picked per line; the best one until someone picks another. */
  let chosen = $state<Record<string, number>>({});
  const sameCombination = (proposal: Combination, saved: { packageId: string; count: number }[]) =>
    proposal.picks.length === saved.length &&
    proposal.picks.every((pick) => saved.some((entry) => entry.packageId === pick.packageId && entry.count === pick.count));
  /** The index in use: the one just picked, else the saved pick while it still fits the dose, else the best. */
  const chosenIndex = (slotId: string) => {
    const list = proposals.get(slotId) ?? [];
    if (chosen[slotId] != null && chosen[slotId] < list.length) return chosen[slotId];
    const saved = compound.lines.find((line) => line.slotId === slotId)?.vialCounts ?? [];
    const at = saved.length ? list.findIndex((proposal) => sameCombination(proposal, saved)) : -1;
    return at >= 0 ? at : 0;
  };
  const pickedFor = (slotId: string) => (proposals.get(slotId) ?? [])[chosenIndex(slotId)] ?? null;

  let vialsForm: HTMLFormElement | undefined = $state();
  let vialsSlot: HTMLInputElement | undefined = $state();
  let vialsPicks: HTMLInputElement | undefined = $state();
  let vialsSaving = $state(false);
  /** Defaults already sent, so a refused one is not resent in a loop. */
  const sentDefaults = new Set<string>();
  function sendVials(slotId: string, proposal: Combination) {
    if (!vialsForm || !vialsSlot || !vialsPicks) return;
    vialsSlot.value = slotId;
    vialsPicks.value = JSON.stringify(proposal.picks.map(({ packageId, count }) => ({ packageId, count })));
    vialsSaving = true;
    vialsForm.requestSubmit();
  }
  function choose(slotId: string, index: number) {
    const proposal = proposals.get(slotId)?.[index];
    if (locked || !proposal || vialsSaving) return;
    chosen = { ...chosen, [slotId]: index };
    sendVials(slotId, proposal);
  }
  // The combination shown is the one stored: when a line's saved pick is
  // missing or no longer fits its dose, store the one in use, one line at a
  // time and never while the lines themselves are still saving.
  $effect(() => {
    if (locked || vialsSaving || saving) return;
    for (const line of compound.lines) {
      const pick = pickedFor(line.slotId);
      if (!pick || sameCombination(pick, line.vialCounts ?? [])) continue;
      const key = `${line.slotId}:${JSON.stringify(pick.picks.map(({ packageId, count }) => [packageId, count]))}`;
      if (sentDefaults.has(key)) continue;
      sentDefaults.add(key);
      sendVials(line.slotId, pick);
      return;
    }
  });
  /** Everything to pull from stock, line by line. */
  const pullList = $derived(
    lines.flatMap((line) => {
      const pick = pickedFor(line.slotId);
      const vials = vialsBySlot.get(line.slotId) ?? [];
      return pick
        ? pick.picks.map((entry) => ({
            line,
            count: entry.count,
            amount: entry.amount,
            vial: vials.find((vial) => vial.packageId === entry.packageId)
          }))
        : [];
    })
  );
  const rows = $derived(finalConcentrations(lines, total));
  const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

  // Saves go one at a time: a commit made while one is in flight is sent, as
  // the latest snapshot, when that one lands — so the server always ends on the
  // newest state, whatever order the requests would have arrived in.
  let saving = $state(false);
  let dirty = false;

  function save() {
    if (saving) {
      dirty = true;
      return;
    }
    if (!saveForm || !payloadInput) return;
    const text = (value: Rational | null) => (value ? serializeRational(value) : null);
    payloadInput.value = JSON.stringify({
      total: text(total),
      lines: lines.map((line) => ({
        slotId: line.slotId,
        conc: text(line.conc),
        dose: text(line.dose),
        volume: text(line.volume)
      }))
    });
    saving = true;
    dirty = false;
    saveForm.requestSubmit();
  }

  const serial = (value: Rational | null) => (value ? serializeRational(value) : '');
  /** Per line, the fields the builder worked out; empty when every value was typed. */
  let calculated = $state<Record<string, Field[]>>({});
  /** Before any edit this visit, a line with all three values reads as conc and dose typed, volume worked out. */
  const calculatedFor = (line: Line): Field[] =>
    line.slotId in calculated
      ? calculated[line.slotId]
      : line.role === 'active' && line.conc && line.dose && line.volume
        ? ['volume']
        : [];

  /** The formulary's standard values per line, parsed. */
  const standardsBySlot = $derived(
    new Map<string, Standard[]>(
      compound.lines.map((line) => [
        line.slotId,
        (line.standards ?? []).flatMap((entry) => {
          const value = parseRational(entry.value);
          return value ? [{ ...entry, value }] : [];
        })
      ])
    )
  );

  /**
   * Cells that just changed because of a calculation, so they can flash. Every
   * calculated cell's value is snapshotted; one that differs from the last
   * snapshot, and that the user did not just type into, flashes for a moment.
   */
  type FlashCell = Field | 'final' | 'total';
  let flashing = $state<Record<string, FlashCell[]>>({});
  let lastTyped: string | null = null;
  let snapshot = new Map<string, string>();
  const calculatedCells = $derived(
    new Map(
      lines.flatMap((line) => {
        const row = rows.find((entry) => entry.slotId === line.slotId);
        const cells: [string, string][] = (['conc', 'dose', 'volume'] as const).map((field) => [
          `${line.slotId}:${field}`,
          serial(line[field])
        ]);
        cells.push([`${line.slotId}:final`, serial(row?.amount ?? null)]);
        return cells;
      }).concat([['total', serial(sum)]])
    )
  );
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  $effect(() => {
    const now = calculatedCells;
    const changed = [...now].filter(([key, value]) => snapshot.has(key) && snapshot.get(key) !== value && key !== lastTyped);
    snapshot = now;
    lastTyped = null;
    if (!changed.length) return;
    const next = { ...flashing };
    for (const [key] of changed) {
      const [slotId, cell] = (key.includes(':') ? key.split(':') : ['total', 'total']) as [string, FlashCell];
      next[slotId] = [...new Set([...(next[slotId] ?? []), cell])];
      clearTimeout(timers.get(key));
      timers.set(
        key,
        setTimeout(() => {
          flashing = { ...flashing, [slotId]: (flashing[slotId] ?? []).filter((entry) => entry !== cell) };
        }, 1600)
      );
    }
    flashing = next;
  });
  /** Whether the edit was taken; false when it cannot be held exactly, so the box restores. */
  function commit(slotId: string, field: Field, value: Rational | null): boolean {
    const at = lines.findIndex((line) => line.slotId === slotId);
    if (at < 0 || locked) return false;
    const prev = lines[at];
    let next = applyEdit(prev, field, value);
    if (!next) return false;
    lastTyped = `${slotId}:${field}`;
    // A dose or volume with no concentration yet takes the formulary's standard one.
    const filled = field !== 'conc' ? fillFromStandards(next, standardsBySlot.get(slotId) ?? []) : null;
    if (filled) next = filled;
    // The field just typed is the user's; whatever moved with it is calculated.
    const moved = (['conc', 'dose', 'volume'] as const).filter(
      (key) => key !== field && serial(prev[key]) !== serial(next[key])
    );
    const kept = calculatedFor(prev).filter((key) => key !== field && !moved.includes(key) && next[key]);
    calculated = { ...calculated, [slotId]: [...new Set([...moved, ...kept])] };
    const edited = lines.map((line, index) => (index === at ? next : line));
    if (prev.role === 'diluent') {
      // The diluent was typed: an explicit total follows it instead of undoing it.
      setTotal(totalFollowingLines(edited, total));
      lines = edited;
    } else lines = rebalance(edited);
    save();
    return true;
  }

  /** The single diluent made up to the total ("q.s."), flagged as calculated when it moves. */
  function rebalance(next: Line[]): Line[] {
    const balanced = balanceDiluent(next, total);
    const moved = balanced.find((line, index) => line !== next[index]);
    if (moved) calculated = { ...calculated, [moved.slotId]: ['volume'] };
    return balanced;
  }

  function setTotal(value: Rational | null) {
    total = value;
    totalText = value ? formatRational(value) : '';
  }

  function commitTotal(value: Rational | null): boolean {
    if (locked || (value && !isSafeRational(value))) return false;
    total = value;
    lines = rebalance(lines);
    save();
    return true;
  }

  /** What VialConfigs shows: every active line with a dose and somewhere to pull it from. */
  const configEntries = $derived(
    lines.flatMap((line) => {
      const configs = proposals.get(line.slotId) ?? [];
      if (line.role !== 'active' || !line.dose || !configs.length) return [];
      const prep = data.vialPrep.find((entry) => entry.slotIds.includes(line.slotId));
      const labelSteps = prep && prep.consensus.status !== 'not-needed' ? prep.consensus.steps : [];
      const steps = prep?.adopted ? [prep.adopted.step] : labelSteps;
      return [
        {
          slotId: line.slotId,
          label: line.label,
          doseUnit: line.doseUnit,
          dose: line.dose,
          configs,
          chosen: chosenIndex(line.slotId),
          steps,
          stepSource: prep?.adopted ? ('adopted' as const) : steps.length ? ('labels' as const) : null,
          packages: Object.fromEntries((vialsBySlot.get(line.slotId) ?? []).map((vial) => [vial.packageId, { title: vial.title, ndc: vial.ndc }]))
        }
      ];
    })
  );

  function showConfigs(slotId: string) {
    document.getElementById(`configs-${slotId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function remove(slotId: string) {
    menuFor = null;
    if (!removeForm || !removeSlot) return;
    removeSlot.value = slotId;
    removeForm.requestSubmit();
  }
</script>

<svelte:head>
  <title>{compound.name} · Compounds · RxDB</title>
</svelte:head>

<svelte:window
  onclick={(event) => {
    if (menuFor && !(event.target as Element).closest('.row-menu')) menuFor = null;
  }}
  onkeydown={(event) => {
    if (event.key === 'Escape') menuFor = null;
    // "/" opens the search from anywhere outside a text box.
    const target = event.target;
    const typing = target instanceof Element && target.closest('input, textarea, select, [contenteditable]');
    if (event.key === '/' && !locked && !typing) {
      event.preventDefault();
      pickerOpen = true;
    }
  }}
/>

<main>
  <DetailHeader eyebrow="Compound" title={compound.name}>
    {#snippet meta()}
      <span>{plural(compound.lines.length, 'component')}</span>
      {#if locked}<span><Badge tone="success">Finalized</Badge></span>{/if}
      {#if locked}<span class="route">Route <strong>{compound.route ?? '—'}</strong></span>{/if}
    {/snippet}
    {#snippet actions()}
          {#if !locked}
        <form method="POST" action="?/setRoute" use:enhance class="route">
          <label>
            Route
            <select
            name="route"
            required
            class:unset={!compound.route}
            value={compound.route ?? ''}
            onchange={(event) => event.currentTarget.form?.requestSubmit()}
            >
            <option value="" disabled>Choose…</option>
            {#each INJECTION_ROUTES as route}<option value={route}>{route}</option>{/each}
            </select>
          </label>
        </form>
          {/if}
          {#if locked}
            <form method="POST" action="?/setSaved" use:enhance>
              <input type="hidden" name="saved" value="false" />
              <Button title="Reopen this compound so it can be changed">Unlock to edit</Button>
            </form>
          {:else}
            <Button type="button" onclick={() => (pickerOpen = !pickerOpen)}>
              {pickerOpen ? '× Done adding' : '+ Component'}
            </Button>
            <form method="POST" action="?/setSaved" use:enhance>
              <input type="hidden" name="saved" value="true" />
              <Button
                variant="primary"
                disabled={!compound.lines.length || !compound.route}
                title={compound.route ? 'Lock this compound as finished; edits already save automatically' : 'Choose a route first'}>Finalize</Button
              >
            </form>
            <div class="row-menu" class:open={menuFor === 'header'}>
              <button
                type="button"
                class="menu-trigger"
                aria-label="Compound options"
                aria-haspopup="menu"
                aria-expanded={menuFor === 'header'}
                onclick={() => (menuFor = menuFor === 'header' ? null : 'header')}>⋯</button
              >
              {#if menuFor === 'header'}
                <div class="menu" role="menu">
                  <form
                    method="POST"
                    action="?/delete"
                    use:enhance={({ cancel }) => {
                      if (!confirm(`Delete "${compound.name}" and its components?`)) cancel();
                    }}
                  >
                    <button role="menuitem">Delete compound</button>
                  </form>
                </div>
              {/if}
            </div>
          {/if}
    {/snippet}
    {#snippet notices()}
      {#if form?.message}<p class="notice" role="alert">{form.message}</p>{/if}
    {/snippet}
  </DetailHeader>


  <!-- Hidden helpers: one form saves every line, one removes a component. -->
  <form
    bind:this={saveForm}
    method="POST"
    action="?/saveLines"
    use:enhance={() =>
      async ({ result, update }) => {
        await update({ reset: false, invalidateAll: false });
        saving = false;
        // A refused save (locked or deleted elsewhere) means the page is stale: reload it.
        if (result.type !== 'success') await invalidateAll();
        else if (dirty) save();
      }}
    hidden
  >
    <input bind:this={payloadInput} type="hidden" name="payload" />
  </form>
  <form bind:this={vialsForm} method="POST" action="?/setVials" use:enhance={() => async ({ update }) => {
      await update({ reset: false });
      vialsSaving = false;
    }} hidden>
    <input bind:this={vialsSlot} type="hidden" name="slotId" />
    <input bind:this={vialsPicks} type="hidden" name="picks" />
  </form>
  <form bind:this={removeForm} method="POST" action="?/remove" use:enhance hidden>
    <input bind:this={removeSlot} type="hidden" name="slotId" />
  </form>

  <section class="sheet" aria-labelledby="components-heading">
    <header class="sheet-head">
      <h2 id="components-heading">Components</h2>
      <span>{plural(lines.length, 'line')} · {locked ? 'finalized, read-only' : 'changes save automatically'}</span>
      <span class="legend" aria-label="Legend">
        <span class="key typed">12</span> typed
        <span class="key calc"><i>ƒ</i>12</span> calculated
        <span class="key flash">12</span> just recalculated
      </span>
    </header>
    <div class="grid" role="table" aria-labelledby="components-heading">
      <div class="cols" role="row">
        <span role="columnheader"><span class="sr-only">Row</span></span>
        <span role="columnheader">Component</span>
        <span role="columnheader">Conc</span>
        <span role="columnheader">Dose</span>
        <span role="columnheader">Volume</span>
        <span role="columnheader">Final conc</span>
        <span role="columnheader">Vials</span>
        <span role="columnheader"><span class="sr-only">Options</span></span>
      </div>
      {#each lines as line, index (line.slotId)}
        {@const stored = compound.lines.find((entry) => entry.slotId === line.slotId)}
        <CompoundLineRow
          {line}
          index={index + 1}
          {locked}
          menuOpen={menuFor === line.slotId}
          oncommit={(field, value) => commit(line.slotId, field, value)}
          ontoggleMenu={() => (menuFor = menuFor === line.slotId ? null : line.slotId)}
          onremove={() => remove(line.slotId)}
          final={rows.find((row) => row.slotId === line.slotId) ?? null}
          vialCount={new Set((vialsBySlot.get(line.slotId) ?? []).map((vial) => `${vial.amount.n}/${vial.amount.d}`)).size}
          configs={proposals.get(line.slotId) ?? []}
          chosen={chosenIndex(line.slotId)}
          onshowConfigs={() => showConfigs(line.slotId)}
          calculated={[...calculatedFor(line), 'final' as const]}
          flashing={(flashing[line.slotId] ?? []).filter((cell) => cell !== 'total')}
          standards={locked ? [] : (standardsBySlot.get(line.slotId) ?? [])}
          dosableHref={stored?.component ? resolve('/formulary/dosables/[id]', { id: stored.component.slug }) : null}
        />
        {@const prep = data.vialPrep.find(entry => entry.slotIds.includes(line.slotId))}
        {#if line.role === 'active' && prep}
          {@const options = reconLines(prep.consensus, prep.adoptedCurrent ? prep.adopted?.step : null)}
          {#each options as option, i}
            <div class="pin-row recon" role="row">
              <span role="cell"></span>
              <span role="cell">
                <strong>Reconstitution diluent</strong>
                {#if options.length > 1} · Option {i + 1} of {options.length}{/if}
                · {option}
              </span>
            </div>
          {/each}
        {/if}
        {#if stored?.component && stored.pinOptions.length}
          <div class="pin-row" role="row">
            <span role="cell"></span>
            <span role="cell">
              <AllowedPicker
                slotId={line.slotId}
                label={stored.label}
                options={stored.pinOptions}
                formularyItemId={stored.formularyItemId}
                restriction={stored.restriction}
                {locked}
              />
            </span>
          </div>
        {/if}
      {/each}
      {#if !locked}
        <div class="add-row" class:open={pickerOpen} role="row">
          <span class="num" role="cell">{lines.length + 1}</span>
          <span role="cell" class="add-cell">
            <button type="button" onclick={() => (pickerOpen = !pickerOpen)} aria-expanded={pickerOpen}>
              {pickerOpen ? '× Done adding' : '+ Add component…'}<kbd>/</kbd>
            </button>
          </span>
        </div>
        {#if pickerOpen}
          <div class="picker">
            <AddComponentPanel
              candidates={data.candidates}
              used={compound.lines.flatMap((line) => line.packageIds)}
              route={compound.route}
              unplaced={data.unplaced}
              onclose={() => (pickerOpen = false)}
            />
          </div>
        {/if}
      {/if}
      <div class="totals" role="row">
        <span class="summary" role="cell">
          {sum ? `${formatRational(sum)} ${VOLUME_UNIT} from components` : lines.length ? 'Enter volumes to total them' : 'No components yet'}
        </span>
        <span class="total-cell" class:calc={!total} class:flash={(flashing.total ?? []).length > 0} role="cell">
          <span class="caption">Total</span>
          {#if !total && sum}<i class="mark" aria-hidden="true">ƒ</i>{/if}
          {#if locked}
            <strong>{total ? formatRational(total) : sum ? formatRational(sum) : '—'} {VOLUME_UNIT}</strong>
          {:else}
            <span class="total-entry">
              <QuantityField
                bind:value={totalText}
                unit={VOLUME_UNIT}
                variant="field"
                showUnit={false}
                exclusiveMin
                min={0}
                ariaLabel="Total volume{total ? '' : ' (calculated as the sum)'}"
                placeholder={sum ? formatRational(sum) : ''}
                oncommit={(quantity) =>
                  !quantity && totalText.trim()
                    ? (totalText = total ? formatRational(total) : '')
                    : commitTotal(quantity?.rational ?? null) ||
                      (totalText = total ? formatRational(total) : '')}
              />
              <span class="unit" aria-hidden="true">{VOLUME_UNIT}</span>
            </span>
          {/if}
        </span>
      </div>
    </div>
  </section>

  {#if lines.length}
    <VialConfigs entries={configEntries} {locked} onchoose={choose} />

    {#if pullList.length}
      <section class="card pull" aria-labelledby="pull-heading">
        <header class="card-head">
          <h2 id="pull-heading">Pull from stock</h2>
          <span>{plural(pullList.reduce((count, entry) => count + entry.count, 0), 'vial')}</span>
        </header>
        <ul>
          {#each pullList as entry}
            <li>
              <strong class="qty">{entry.count} ×</strong>
              <span class="what">
                <MixedFraction {...readable(entry.amount, entry.line.doseUnit)} />
                {#if entry.vial}<span class="muted"><BrandedName text={entry.vial.title} /> · {formatNdc(entry.vial.ndc)}</span>{/if}
              </span>
              <span class="for">for {entry.line.label}</span>
            </li>
          {/each}
        </ul>
        <p class="footnote">Any equivalent vial of the same strength on the formulary may be used.</p>
      </section>
    {/if}

    <VialPreparation items={data.vialPrep} {locked} route={compound.route} />
  {/if}
</main>

<style>
  .notice {
    color: #a3282a;
  }
  .empty {
    margin: 2rem 0;
    color: #5c6777;
  }
  .card {
    margin: 1rem 0;
    border: 1px solid #dfe3ec;
    border-left: 4px solid #4b45a8;
    border-radius: 10px;
    background: #fff;
    overflow: visible;
  }
  .route {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: #6b7585;
    font-size: 0.85rem;
  }
  .pull ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .pull li {
    display: grid;
    grid-template-columns: 3.5rem 1fr auto;
    align-items: baseline;
    gap: 0.75rem;
    padding: 0.55rem 1rem;
    border-top: 1px solid #eef1f5;
  }
  .pull .qty {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .pull .what {
    display: flex;
    gap: 0.6rem;
    align-items: baseline;
    font-weight: 600;
  }
  .pull .muted,
  .pull .for,
  .footnote {
    color: #7a8494;
    font-size: 0.82rem;
    font-weight: 400;
  }
  .footnote {
    margin: 0;
    padding: 0.5rem 1rem 0.7rem;
  }
  .route select.unset {
    border-color: #c0392b;
  }
  .card-head {
    display: flex;
    align-items: baseline;
    gap: 0.9rem;
    padding: 0.75rem 1rem;
    background: #f7f7fc;
    border-bottom: 1px solid #e3e7ee;
    border-radius: 6px 10px 0 0;
  }
  .card-head h2 {
    margin: 0;
    font-size: 0.85rem;
    font-weight: 750;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #2a2f3a;
  }
  .card-head span {
    color: #7a8494;
    font-size: 0.9rem;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .caption {
    color: #5c6777;
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .unit {
    color: #5c6777;
    font-size: 0.8rem;
  }
  .row-menu {
    position: relative;
  }
  .menu-trigger {
    border: 0;
    background: transparent;
    font-size: 1.3rem;
    line-height: 1;
    padding: 0.2rem 0.5rem;
    border-radius: 6px;
    cursor: pointer;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 5;
    min-width: 11rem;
    padding: 0.25rem;
    border: 1px solid #c9d1dc;
    border-radius: 8px;
    background: #fff;
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.12);
  }
  .menu button {
    display: block;
    width: 100%;
    padding: 0.45rem 0.6rem;
    border: 0;
    background: transparent;
    text-align: left;
    font: inherit;
    color: #a3282a;
    cursor: pointer;
    border-radius: 6px;
  }
  .menu button:hover {
    background: #fbeeee;
  }
  /* The component grid: a tight, spreadsheet-like sheet. */
  .sheet {
    --compound-cols: 2rem minmax(13rem, 2fr) minmax(7.5rem, 1fr) minmax(7rem, 1fr) minmax(6.5rem, 1fr) minmax(7rem, 1fr) minmax(8rem, 1.2fr) 1.8rem;
    --grid-line: #dde2ea;
    margin: 0.75rem 0;
  }
  .sheet-head {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    margin-bottom: 0.3rem;
  }
  .sheet-head h2 {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #2a2f3a;
  }
  .sheet-head > span {
    color: #8a93a2;
    font-size: 0.75rem;
  }
  .legend {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    margin-left: auto;
  }
  .key {
    position: relative;
    display: inline-block;
    min-width: 1.6rem;
    margin-left: 0.4rem;
    padding: 0 0.25rem;
    border: 1px solid var(--grid-line);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.68rem;
    text-align: right;
    background: #fff;
  }
  .key.calc {
    background: #eef6f4;
    color: #1f6f60;
  }
  .key.calc i,
  .mark {
    position: absolute;
    top: 0;
    left: 2px;
    color: #2f8f7b;
    font-size: 0.58rem;
    font-weight: 700;
  }
  .key.flash {
    background: #fff1b8;
    border-color: #e0b400;
  }
  .grid {
    border-top: 1px solid var(--grid-line);
    border-left: 1px solid var(--grid-line);
    background: #fff;
  }
  .cols {
    display: grid;
    grid-template-columns: var(--compound-cols);
    position: sticky;
    top: 0;
    z-index: 3;
    background: #f3f5f8;
  }
  .cols > span {
    padding: 0.2rem 0.35rem;
    border-right: 1px solid var(--grid-line);
    border-bottom: 1px solid var(--grid-line);
    color: #6b7585;
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .recon {
    background: #f5f8fd;
    color: #354f73;
    overflow-wrap: anywhere;
    cursor: default;
  }
  .pin-row {
    display: grid;
    grid-template-columns: 2rem 1fr;
    border-bottom: 1px solid var(--grid-line);
    border-right: 1px solid var(--grid-line);
    font-size: 0.78rem;
  }
  .pin-row > span:first-child {
    background: #f3f5f8;
    border-right: 1px solid var(--grid-line);
  }
  .pin-row > span:last-child {
    padding: 0.1rem 0.35rem;
  }
  /* The trailing row: faded, only its first cell live, for adding the next component. */
  .add-row {
    display: grid;
    grid-template-columns: var(--compound-cols);
    opacity: 0.55;
    transition: opacity 0.12s;
  }
  .add-row:hover,
  .add-row:focus-within,
  .add-row.open {
    opacity: 1;
  }
  .add-row .num {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 1.9rem;
    background: #f3f5f8;
    border-right: 1px solid var(--grid-line);
    border-bottom: 1px solid var(--grid-line);
    color: #8a93a2;
    font-size: 0.7rem;
  }
  .add-cell {
    border-right: 1px solid var(--grid-line);
    border-bottom: 1px dashed #c3cad6;
  }
  .add-cell button {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    width: 100%;
    height: 100%;
    padding: 0 0.35rem;
    border: 0;
    background: transparent;
    color: #4b45a8;
    font: inherit;
    font-size: 0.82rem;
    font-style: italic;
    text-align: left;
    cursor: pointer;
  }
  .add-cell kbd {
    margin-left: auto;
    padding: 0 0.25rem;
    border: 1px solid #c9d1dc;
    border-radius: 3px;
    color: #8a93a2;
    font-size: 0.65rem;
    font-style: normal;
  }
  .picker {
    padding: 0.3rem;
    border-right: 1px solid var(--grid-line);
    border-bottom: 1px solid var(--grid-line);
    background: #fafbfc;
  }
  .totals {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    height: 2rem;
    padding: 0 0 0 0.35rem;
    border-right: 1px solid var(--grid-line);
    border-bottom: 1px solid var(--grid-line);
    background: #f3f5f8;
    font-size: 0.78rem;
  }
  .summary {
    color: #6b7585;
  }
  .total-cell {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    align-self: stretch;
    min-width: 11rem;
    padding: 0 0.35rem;
    border-left: 1px solid var(--grid-line);
    background: #fff;
  }
  .total-cell.calc {
    background: #eef6f4;
  }
  .total-cell.calc :global(.overlay),
  .total-cell.calc :global(input::placeholder) {
    color: #1f6f60;
    opacity: 1;
  }
  .total-cell:focus-within {
    outline: 2px solid #4b45a8;
    outline-offset: -2px;
  }
  .total-cell.flash {
    animation: recalculated 1.6s ease-out;
  }
  @keyframes recalculated {
    0%,
    25% {
      background: #fff1b8;
    }
  }
  .total-cell .caption {
    color: #4b45a8;
  }
  .total-entry {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 0.25rem;
    align-self: stretch;
  }
</style>
