<!--
@component
One row of the compound builder's grid (`CompoundGrid` columns): a component line as spreadsheet cells.

Cells are the row number, the component, concentration, dose and volume (editable quantity
cells), the final concentration in the total volume, and the vial configuration in use. A
cell the builder worked out (named in `calculated`) is tinted and marked "ƒ"; a cell whose
value a calculation just changed (named in `flashing`) briefly highlights. Diluent rows
leave concentration and dose blank. The formulary's standard values for a cell (`standards`)
open as one-click chips while that cell has focus. `locked` shows the values read-only.

Usage:
```svelte
<CompoundLineRow {line} index={1} {locked} calculated={['volume']} flashing={['volume', 'final']}
	final={rows[0]} configs={proposals} chosen={0} standards={line.standards}
	oncommit={(field, value) => commit(line.slotId, field, value)}
	onshowConfigs={() => scrollToConfigs(line.slotId)}
	menuOpen={false} ontoggleMenu={toggle} onremove={remove} />
```
-->
<script lang="ts">
      import QuantityField from './QuantityField.svelte';
      import BrandedName from '#lib/components/BrandedName.svelte';
      import MixedFraction from './MixedFraction.svelte';
      import {formatRational, type Rational} from "#lib/medication/rational.ts";
      import {type Field, type FinalRow, type Line, type Standard, VOLUME_UNIT} from "#lib/compounds/compound-builder.ts";
      import {readable, type Combination} from "#lib/compounds/generic-components.ts";

      /** A cell that can be calculated: one of the line's fields, or its final concentration. */
      type Cell = Field | 'final';

      interface Props {
            /** The line to show and edit. */
            line: Line;
            /** 1-based row number shown in the leading cell. */
            index: number;
            /** Show values read-only, without the row menu. @default false */
            locked?: boolean;
            /** Whether this row's menu is the one open. @default false */
            menuOpen?: boolean;
            /** A field was committed; false means it was refused and the cell should show the old value. */
            oncommit: (field: Field, value: Rational | null) => boolean;
            /** Open or close this row's menu. */
            ontoggleMenu: () => void;
            /** Remove the line from the compound. */
            onremove: () => void;
            /** The line's final concentration (or a diluent's volume) in the total. @default null */
            final?: FinalRow | null;
            /** Ways to pull the dose from the line's vials, best first. @default [] */
            configs?: Combination[];
            /** Index of the configuration in use. @default 0 */
            chosen?: number;
            /** How many dry-fill vial strengths the line can draw on. @default 0 */
            vialCount?: number;
            /** Jump to this line's configurations and their preparation. */
            onshowConfigs?: () => void;
            /** Cells the builder worked out rather than the user typing them. @default [] */
            calculated?: Cell[];
            /** Cells a calculation changed a moment ago; each briefly highlights. @default [] */
            flashing?: Cell[];
            /** Values the formulary already holds for this line, best first; each shows as a chip on its cell's focus. @default [] */
            standards?: Standard[];
            /** Link to the line's dosable component (drug + route) page, when it names one. @default null */
            dosableHref?: string | null;
      }
      let {
            line,
            index,
            locked = false,
            menuOpen = false,
            oncommit,
            ontoggleMenu,
            onremove,
            final = null,
            configs = [],
            chosen = 0,
            vialCount = 0,
            onshowConfigs,
            calculated = [],
            flashing = [],
            standards = [],
            dosableHref = null
      }: Props = $props();

      const show = (value: Rational | null) => (value ? formatRational(value) : '');

      /**
       * Each cell shows its line value; it follows the line whenever the line
       * changes (a solved volume, a reload) and is the user's own text while typing.
       */
      let concText = $state('');
      let doseText = $state('');
      let volumeText = $state('');
      $effect(() => {
            concText = show(line.conc);
      });
      $effect(() => {
            doseText = show(line.dose);
      });
      $effect(() => {
            volumeText = show(line.volume);
      });

      /**
       * An empty cell clears the value; text that does not read as a positive
       * quantity is a half-finished or mistyped entry, so the last good value
       * comes back instead of wiping what was saved.
       */
      function commit(
            field: Field,
            quantity: { rational: Rational } | null,
            text: string,
            restore: () => void
      ) {
            if (!quantity && text.trim()) return restore();
            if (!oncommit(field, quantity?.rational ?? null)) restore();
      }

      const concUnit = $derived(`${line.doseUnit}/${VOLUME_UNIT}`);
      const isDiluent = $derived(line.role === 'diluent');
      const inUse = $derived(configs[chosen] ?? null);
</script>

<div class="line" class:diluent={isDiluent} role="row">
      <div class="cell num" role="rowheader">{index}</div>
      <div class="cell identity" role="cell">
            <span class="label"><BrandedName text={line.label} /></span>
            <span class="sub">
                  {#if isDiluent}Diluent
                  {:else if vialCount > 1}{vialCount} strengths
                  {:else}Active{/if}
            </span>
      </div>

      {#snippet entry(field: Field, caption: string, value: Rational | null, unit: string, text: string, setText: (next: string) => void)}
            {@const calc = calculated.includes(field)}
            <div
                  class="cell field"
                  class:calc
                  class:flash={flashing.includes(field)}
                  role="cell"
                  data-caption={caption}
                  title={calc ? 'Calculated: type over it to set it yourself' : undefined}
            >
                  {#if calc}<span class="mark" aria-hidden="true">ƒ</span>{/if}
                  {#if locked}
                        {#if value}
                              <span class="value"><MixedFraction {value} {unit}/></span>
                        {:else}<span class="blank">—</span>
                        {/if}
                  {:else}
                        <QuantityField
                              bind:value={() => text, setText}
                              {unit}
                              variant="field"
                              showUnit={false}
                              exclusiveMin
                              min={0}
                              ariaLabel="{caption}, {line.label}{calc ? ' (calculated)' : ''}"
                              placeholder=""
                              oncommit={(quantity) => commit(field, quantity, text, () => setText(show(value)))}
                        />
                        <span class="unit" aria-hidden="true">{unit}</span>
                        {@const offered = standards.filter((entry) => entry.field === field && !(value && entry.value.n * value.d === value.n * entry.value.d))}
                        {#if offered.length}
                              <span class="standards" role="group" aria-label="Formulary values for {caption}">
                                    {#each offered as entry}
                                          <button
                                                type="button"
                                                class="standard"
                                                title={entry.note ?? `Use the ${entry.source.toLowerCase()} value`}
                                                onmousedown={(event) => event.preventDefault()}
                                                onclick={() => oncommit(field, entry.value)}
                                          >{entry.source} {formatRational(entry.value)} {unit}</button>
                                    {/each}
                              </span>
                        {/if}
                  {/if}
            </div>
      {/snippet}

      {#if isDiluent}
            <div class="cell field empty" role="cell" data-caption="Conc"></div>
            <div class="cell field empty" role="cell" data-caption="Dose"></div>
      {:else}
            {@render entry('conc', 'Conc', line.conc, concUnit, concText, (next) => (concText = next))}
            {@render entry('dose', 'Dose', line.dose, line.doseUnit, doseText, (next) => (doseText = next))}
      {/if}
      {@render entry('volume', 'Vol', line.volume, VOLUME_UNIT, volumeText, (next) => (volumeText = next))}

      <div
            class="cell field calc derived"
            class:flash={flashing.includes('final')}
            role="cell"
            data-caption="Final"
            title="Calculated from the dose and the total volume"
      >
            <span class="mark" aria-hidden="true">ƒ</span>
            {#if final?.amount && !isDiluent}
                  <span class="value"><MixedFraction value={final.amount} unit={final.unit} /></span>
            {:else}<span class="blank">{isDiluent ? '' : '—'}</span>{/if}
      </div>

      <div class="cell config" role="cell" data-caption="Vials">
            {#if isDiluent || !vialCount}
                  <span class="blank"></span>
            {:else if !line.dose}
                  <span class="hint">enter a dose</span>
            {:else if !inUse}
                  <span class="hint warn">no fit</span>
            {:else}
                  <button type="button" class="config-pick" onclick={onshowConfigs} title="Compare every vial configuration and its preparation">
                        <span class="picks">
                              {#each inUse.picks as pick, at}{#if at}<span class="plus">+</span>{/if}{pick.count}×<MixedFraction {...readable(pick.amount, line.doseUnit)} />{/each}
                        </span>
                        {#if configs.length > 1}<span class="more">+{configs.length - 1}</span>{/if}
                  </button>
            {/if}
      </div>

      <div class="cell menu-cell" role="cell">
            {#if !locked || dosableHref}
                  <div class="row-menu" class:open={menuOpen}>
                        <button
                              type="button"
                              class="menu-trigger"
                              aria-label="Options for {line.label}"
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              onclick={ontoggleMenu}>⋯</button>
                        {#if menuOpen}
                              <div class="menu" role="menu">
                                    {#if dosableHref}
                                          <a role="menuitem" href={dosableHref}>Open drug and route</a>
                                    {/if}
                                    {#if !locked}
                                          <button type="button" role="menuitem" class="danger" onclick={onremove}>Remove component</button>
                                    {/if}
                              </div>
                        {/if}
                  </div>
            {/if}
      </div>
</div>

<style>
      /* Columns come from the enclosing grid (--compound-cols). */
      .line {
            display: grid;
            grid-template-columns: var(--compound-cols);
      }
      .cell {
            position: relative;
            display: flex;
            align-items: center;
            gap: 0.25rem;
            min-width: 0;
            min-height: 1.9rem;
            cursor: default;
            padding: 0 0.35rem;
            border-right: 1px solid var(--grid-line, #dde2ea);
            border-bottom: 1px solid var(--grid-line, #dde2ea);
            font-size: 0.82rem;
      }
      .num {
            justify-content: center;
            background: #f3f5f8;
            color: #8a93a2;
            font-size: 0.7rem;
            font-variant-numeric: tabular-nums;
      }
      .identity {
            gap: 0.4rem;
            font-weight: 600;
            flex-wrap: wrap;
            padding-block: 0.25rem;
      }
      .label {
            min-width: 0;
            white-space: normal;
            overflow-wrap: anywhere;
      }
      .sub {
            flex: none;
            color: #8a93a2;
            font-size: 0.68rem;
            font-weight: 500;
      }
      .diluent .sub {
            color: #3464a5;
            text-transform: uppercase;
            letter-spacing: 0.06em;
      }
      .field:focus-within {
            outline: 2px solid #4b45a8;
            outline-offset: -2px;
            z-index: 2;
      }
      .value {
            margin-left: auto;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.8rem;
      }
      .unit {
            flex: none;
            color: #8a93a2;
            font-size: 0.68rem;
      }
      /* Calculated cells: tinted, with an ƒ marker, so typed and worked-out values never look alike. */
      .calc {
            background: #eef6f4;
      }
      .calc :global(.overlay),
      .calc :global(input),
      .calc .value {
            color: #1f6f60;
      }
      .mark {
            position: absolute;
            top: 1px;
            left: 3px;
            color: #2f8f7b;
            font-size: 0.6rem;
            font-style: italic;
            font-weight: 700;
            line-height: 1;
            pointer-events: none;
      }
      .derived {
            background: #f2f7f6;
      }
      .flash {
            animation: recalculated 1.6s ease-out;
      }
      @keyframes recalculated {
            0%,
            25% {
                  background: #fff1b8;
                  box-shadow: inset 0 0 0 1px #e0b400;
            }
      }
      @media (prefers-reduced-motion: reduce) {
            .flash {
                  animation-duration: 0.01s;
            }
      }
      .empty,
      .diluent .empty {
            background: repeating-linear-gradient(135deg, #fafbfc 0 4px, #f3f5f8 4px 5px);
      }
      .blank {
            margin-left: auto;
            color: #b3bac6;
      }
      .standards {
            position: absolute;
            top: 100%;
            right: -1px;
            z-index: 6;
            display: none;
            gap: 0.2rem;
            padding: 0.2rem;
            border: 1px solid #c9d1dc;
            background: #fff;
            box-shadow: 0 4px 10px rgb(0 0 0 / 0.1);
            white-space: nowrap;
      }
      .field:focus-within .standards {
            display: flex;
      }
      .standard {
            padding: 0.05rem 0.35rem;
            border: 1px solid #c9d3e3;
            border-radius: 3px;
            background: #f4f7fc;
            color: #3464a5;
            font: inherit;
            font-size: 0.7rem;
            cursor: pointer;
      }
      .standard:hover {
            background: #e6eefa;
      }
      .config {
            font-size: 0.76rem;
      }
      .config-pick {
            display: flex;
            align-items: center;
            gap: 0.3rem;
            width: 100%;
            padding: 0;
            border: 0;
            background: transparent;
            font: inherit;
            color: #2a2f3a;
            cursor: pointer;
            text-align: left;
      }
      .config-pick:hover .picks {
            text-decoration: underline;
      }
      .picks {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
      }
      .plus {
            margin: 0 0.15rem;
            color: #8a93a2;
      }
      .more {
            flex: none;
            margin-left: auto;
            padding: 0 0.3rem;
            border-radius: 3px;
            background: #ecebf7;
            color: #4b45a8;
            font-size: 0.68rem;
            font-weight: 700;
      }
      .hint {
            color: #8a93a2;
            font-style: italic;
      }
      .hint.warn {
            color: #a3282a;
      }
      .menu-cell {
            justify-content: center;
            padding: 0;
      }
      .row-menu {
            position: relative;
      }
      .menu-trigger {
            border: 0;
            background: transparent;
            font-size: 1rem;
            line-height: 1;
            padding: 0 0.3rem;
            border-radius: 3px;
            cursor: pointer;
            color: #6b7585;
      }
      .menu {
            position: absolute;
            right: 0;
            top: 100%;
            z-index: 7;
            min-width: 11rem;
            padding: 0.2rem;
            border: 1px solid #c9d1dc;
            border-radius: 4px;
            background: #fff;
            box-shadow: 0 6px 18px rgb(0 0 0 / 0.12);
      }
      .menu a,
      .menu button {
            display: block;
            width: 100%;
            padding: 0.35rem 0.5rem;
            border: 0;
            background: transparent;
            text-align: left;
            font: inherit;
            font-size: 0.82rem;
            color: inherit;
            cursor: pointer;
            border-radius: 3px;
      }
      .menu .danger {
            color: #a3282a;
      }
      .menu a:hover,
      .menu button:hover {
            background: #f1f3f7;
      }
      @media (max-width: 720px) {
            .line {
                  grid-template-columns: 1fr 1fr;
            }
            .cell[data-caption]::before {
                  content: attr(data-caption);
                  color: #8a93a2;
                  font-size: 0.62rem;
                  text-transform: uppercase;
            }
      }
</style>
