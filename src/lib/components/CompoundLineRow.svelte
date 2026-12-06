<!--
@component
One component line of the compound builder.

Shows its concentration, amount and volume as
quantity fields, and a row menu to remove it. Diluent lines show only a volume.
`standards` puts one-click chips under the field they fill (the drug + route's
standard and alternative concentration, the label's, a diluent's bag volume);
clicking one commits it like a typed value. `locked` shows the values read-only.

Usage:
```svelte
<CompoundLineRow {line} {locked} menuOpen={menuFor === line.slotId}
	standards={line.standards}
	oncommit={(field, value) => commit(line, field, value)}
	ontoggleMenu={() => toggleMenu(line.slotId)} onremove={() => remove(line)} />
```
-->
<script lang="ts">
      import QuantityField from './QuantityField.svelte';
      import BrandedName from '#lib/components/BrandedName.svelte';
      import MixedFraction from './MixedFraction.svelte';
      import {formatRational, type Rational} from "#lib/medication/rational.ts";
      import {type Field, type Line, type Standard, VOLUME_UNIT} from "#lib/compounds/compound-builder.ts";
      import {readable, type Combination} from "#lib/compounds/generic-components.ts";

      interface Props {
            /** The line to show and edit. */
            line: Line;
            /** Show values read-only, without the row menu. @default false */
            locked?: boolean;
            /** Whether this row's menu is the one open. @default false */
            menuOpen?: boolean;
            /** A field was committed; false means it was refused and the box should show the old value. */
            oncommit: (field: Field, value: Rational | null) => boolean;
            /** Open or close this row's menu. */
            ontoggleMenu: () => void;
            /** Remove the line from the compound. */
            onremove: () => void;
            /** Ways to pull the dose from the line's vials, best first. @default [] */
            proposals?: Combination[];
            /** Index of the proposal in use. @default 0 */
            chosen?: number;
            /** Called with the index of the proposal the user picks. */
            onchoose?: (index: number) => void;
            /** How many dry-fill vial strengths the line can draw on. @default 0 */
            vialCount?: number;
            /** The field the builder worked out from the other two, shown apart from typed ones. @default null */
            calculated?: Field | null;
            /** Values the formulary already holds for this line, best first; each shows as a chip under its field. @default [] */
            standards?: Standard[];
            /** Link to the line's dosable component (drug + route) page, when it names one. @default null */
            dosableHref?: string | null;
      }
      let {
            line,
            locked = false,
            menuOpen = false,
            oncommit,
            ontoggleMenu,
            onremove,
            proposals = [],
            chosen = 0,
            onchoose,
            vialCount = 0,
            calculated = null,
            standards = [],
            dosableHref = null
      }: Props = $props();

      const show = (value: Rational | null) => (value ? formatRational(value) : '');

      /**
       * Each box shows its line value; it follows the line whenever the line
       * changes (a solved Vol, a reload) and is the user's own text while typing.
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
       * An empty box clears the value; text that does not read as a positive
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
</script>

<div class="line" class:diluent={isDiluent} class:has-vials={!isDiluent && vialCount > 0} role="row">
      <div class="cell identity" role="cell">
            <span class="label"><BrandedName text={line.label} /></span>
            <span class="sub">
                  {#if isDiluent}Diluent
                  {:else if vialCount > 1}Generic · {vialCount} vial strengths
                  {:else}Active{/if}
            </span>
      </div>

      {#snippet entry(field: Field, caption: string, value: Rational | null, unit: string, text: string, setText: (next: string) => void)}
            <div
                  class="cell field"
                  class:calc={calculated === field}
                  role="cell"
                  data-caption={caption}
                  title={calculated === field ? 'Calculated from the other two values' : undefined}
            >
                  {#if locked}
                        {#if value}
                              <strong><MixedFraction {value} {unit}/></strong>
                        {:else}<span class="blank">—</span>
                        {/if}
                  {:else}
                        <span class="affix">
                        <QuantityField
                              bind:value={() => text, setText}
                              {unit}
                              variant="field"
                              showUnit={false}
                              exclusiveMin
                              min={0}
                              ariaLabel="{caption}, {line.label}{calculated === field ? ' (calculated)' : ''}"
                              placeholder="—"
                              oncommit={(quantity) => commit(field, quantity, text, () => setText(show(value)))}
                        />
                        <span class="unit" aria-hidden="true">{unit}</span>
                        </span>
                        {#if calculated === field && value}<span class="calc-tag">calculated</span>{/if}
                        {@const offered = standards.filter((entry) => entry.field === field && !(value && entry.value.n * value.d === value.n * entry.value.d))}
                        {#if offered.length}
                              <span class="standards">
                                    {#each offered as entry}
                                          <button
                                                type="button"
                                                class="standard"
                                                title={entry.note ?? `Use the ${entry.source.toLowerCase()} value`}
                                                onclick={() => oncommit(field, entry.value)}
                                          >{entry.source} {formatRational(entry.value)}</button>
                                    {/each}
                              </span>
                        {/if}
                  {/if}
            </div>
      {/snippet}

      {#if isDiluent}
            <div class="cell field empty" role="cell" data-caption="Conc"><span class="blank">—</span></div>
            <div class="cell field empty" role="cell" data-caption="Dose"><span class="blank">—</span></div>
      {:else}
            {@render entry('conc', 'Conc', line.conc, concUnit, concText, (next) => (concText = next))}
            {@render entry('dose', 'Dose', line.dose, line.doseUnit, doseText, (next) => (doseText = next))}
      {/if}
      {@render entry('volume', 'Vol', line.volume, VOLUME_UNIT, volumeText, (next) => (volumeText = next))}

      <div class="cell menu-cell" role="cell">
            {#if !locked || dosableHref}
                  <div class="row-menu" class:open={menuOpen}>
                        <button
                              type="button"
                              class="menu-trigger"
                              aria-label="Options for {line.label}"
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              onclick={ontoggleMenu}>⋯
                        </button
                        >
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

      {#if !isDiluent && vialCount > 0}
            <div class="vials" role="cell">
                  <span class="caption">Pull</span>
                  {#if !line.dose}
                        <span class="hint">Enter a dose to see which vials make it up.</span>
                  {:else if !proposals.length}
                        <span class="hint warn">No combination of up to 6 vials reaches this dose.</span>
                  {:else}
                        <div class="choices" role="radiogroup" aria-label="Vials for {line.label}">
                              {#each proposals as proposal, index}
                                    <button
                                          type="button"
                                          role="radio"
                                          aria-checked={index === chosen}
                                          class:chosen={index === chosen}
                                          disabled={locked && index !== chosen}
                                          onclick={() => onchoose?.(index)}
                                    >
                                          {#each proposal.picks as pick, at}{#if at}<span class="plus">+</span>{/if}<span class="pick">{pick.count} × <MixedFraction {...readable(pick.amount, line.doseUnit)} /></span>{/each}
                                          {#if proposal.waste.n > 0}<span class="waste">· <MixedFraction {...readable(proposal.waste, line.doseUnit)} /> left over</span>{/if}
                                    </button>
                              {/each}
                        </div>
                  {/if}
            </div>
      {/if}
</div>

<style>
      .calc :global(input) {
            color: #6b7585;
            font-style: italic;
            background: #f7f8fb;
      }
      .standards {
            display: flex;
            flex-wrap: wrap;
            gap: 0.25rem;
            margin-top: 0.2rem;
      }
      .standard {
            padding: 0.05rem 0.4rem;
            border: 1px solid #c9d3e3;
            border-radius: 999px;
            background: #f4f7fc;
            color: #3464a5;
            font: inherit;
            font-size: 0.7rem;
            cursor: pointer;
      }
      .standard:hover {
            background: #e6eefa;
      }
      .calc-tag {
            display: block;
            margin-top: 0.15rem;
            color: #7a8494;
            font-size: 0.68rem;
            letter-spacing: 0.04em;
            text-transform: uppercase;
      }
      /* Columns come from the enclosing table (--compound-cols). */
      .line {
            display: grid;
            grid-template-columns: var(--compound-cols);
            border-top: 1px solid #e3e7ee;
      }

      .cell {
            display: flex;
            align-items: center;
            gap: 0.35rem;
            min-width: 0;
            padding: 0.7rem 1rem;
            border-left: 1px solid #e3e7ee;
      }

      .identity {
            flex-direction: column;
            align-items: flex-start;
            justify-content: center;
            gap: 0.15rem;
            border-left: 0;
            font-weight: 600;
            font-size: 1.05rem;
      }

      .sub {
            color: #7a8494;
            font-size: 0.8rem;
            font-weight: 400;
            letter-spacing: 0.02em;
      }

      .diluent .identity .sub {
            color: #3464a5;
            font-weight: 650;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            font-size: 0.7rem;
      }

      .field strong {
            font-size: 1.05rem;
      }

      .empty,
      .diluent .cell:not(.identity) {
            background: #fafbfd;
      }

      .blank {
            color: #a3acb9;
      }

      .menu-cell {
            justify-content: center;
            padding: 0.4rem;
      }

      .field :global(.entry) {
            min-width: 4.5rem;
            height: 2.2rem;
      }

      .field :global(input) {
            text-align: right;
            border: 1px solid #d5dbe4;
            border-radius: 8px;
            background: #fff;
            padding: 0 0.5rem;
            font-variant-numeric: tabular-nums;
            font-size: 1rem;
      }

      .field :global(input:focus) {
            border-color: #4b45a8;
            outline: 2px solid rgb(75 69 168 / 0.15);
      }

      /* Narrow screens: each line stacks, cells name themselves. */
      @media (max-width: 720px) {
            .line {
                  grid-template-columns: 1fr 1fr 1fr auto;
            }
            .identity {
                  grid-column: 1 / 4;
            }
            .menu-cell {
                  grid-column: 4;
                  grid-row: 1;
            }
            .field {
                  flex-wrap: wrap;
                  border-top: 1px solid #eef1f5;
            }
            .field:nth-child(2) {
                  border-left: 0;
            }
            .field::before {
                  content: attr(data-caption);
                  flex-basis: 100%;
                  color: #5c6777;
                  font-size: 0.65rem;
                  font-weight: 700;
                  text-transform: uppercase;
                  letter-spacing: 0.1em;
            }
      }

      /* The box holds the value and its unit side by side: the unit takes its
         own width, so the typeset value (drawn over the input) never runs
         under it. */
      .affix {
            display: flex;
            align-items: center;
            width: 100%;
            height: 2.2rem;
            border: 1px solid #d5dbe4;
            border-radius: 8px;
            background: #fff;
      }

      .affix:focus-within {
            border-color: #4b45a8;
            outline: 2px solid rgb(75 69 168 / 0.15);
      }

      .affix :global(.entry) {
            flex: 1;
            height: 100%;
      }

      .field .affix :global(input),
      .field .affix :global(input:focus) {
            border: none;
            border-radius: 8px 0 0 8px;
            background: transparent;
            outline: none;
            padding: 0 0.35rem 0 0.5rem;
      }

      .affix :global(.overlay) {
            padding: 0 0.35rem 0 0.5rem;
      }

      .affix .unit {
            flex: none;
            padding-right: 0.55rem;
            pointer-events: none;
            color: #7a8494;
            font-size: 0.78rem;
            white-space: nowrap;
      }

      .vials {
            grid-column: 1 / -1;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 0.6rem;
            padding: 0.5rem 1rem 0.7rem;
            background: #fbfbfe;
      }

      .vials .caption {
            color: #4b45a8;
            font-size: 0.68rem;
            font-weight: 750;
            letter-spacing: 0.12em;
            text-transform: uppercase;
      }

      .hint {
            color: #7a8494;
            font-size: 0.85rem;
      }

      .hint.warn {
            color: #9a5b00;
      }

      .choices {
            display: flex;
            flex-wrap: wrap;
            gap: 0.4rem;
      }

      .choices button {
            display: inline-flex;
            align-items: baseline;
            gap: 0.3rem;
            padding: 0.3rem 0.7rem;
            border: 1px solid #d5dbe4;
            border-radius: 999px;
            background: #fff;
            font: inherit;
            font-size: 0.9rem;
            cursor: pointer;
      }

      .choices button.chosen {
            border-color: #4b45a8;
            background: #ecebf8;
            color: #2f2a80;
            font-weight: 650;
      }

      .choices button:disabled {
            display: none;
      }

      .plus,
      .waste {
            color: #7a8494;
            font-weight: 400;
      }

      .row-menu {
            position: relative;
      }

      .menu-trigger {
            border: 0;
            background: transparent;
            font-size: 1.2rem;
            line-height: 1;
            padding: 0.2rem 0.5rem;
            border-radius: 6px;
            cursor: pointer;
      }

      .menu-trigger:hover,
      .open .menu-trigger {
            background: #eef2f8;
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

      .menu a,
      .menu button {
            display: block;
            box-sizing: border-box;
            text-decoration: none;
            width: 100%;
            padding: 0.45rem 0.6rem;
            border: 0;
            background: transparent;
            text-align: left;
            font: inherit;
            color: var(--color-ink);
            cursor: pointer;
            border-radius: 6px;
      }

      .menu a:hover {
            background: var(--color-accent-soft);
      }

      .menu .danger {
            color: #a3282a;
      }

      .menu .danger:hover {
            background: #fbeeee;
      }
</style>
