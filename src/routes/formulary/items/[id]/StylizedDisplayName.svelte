<!--
@component
A formulary item's display name with each concentration unit set as a stacked fraction.

Splits the name into runs ending in a "<unit>/<volumeUnit>" pair, so "Alanine 2 mg/mL"
renders "mg" over "mL". Text without such a pair renders unchanged.

Usage:
```svelte
<StylizedDisplayName name={item.displayName} />
```
-->
<script lang="ts">
      // Splits a display name into "mixed" runs: the text leading up to each
      // "<unit>/<volumeUnit>" plus that unit as a numerator/denominator pair, e.g.
      // "Alanine 2 mg/mL" -> <span class="mixed">Alanine 2 <span class="numerator">mg</span><span class="denominator">mL</span></span>
      interface Props {
            /** The display name, e.g. "Alanine 2 mg/mL". */
            name: string;
      }
      let {name}: Props = $props();

      type Run = {text: string; numerator?: string; denominator?: string};

      // [1] strength, [2] unit, [3] volume amount, [4] volume unit
      const RATIO = /(?:(\d+(?:\.\d+)?)\s*)?([A-Za-zµμ%]+)\/(?:(\d+(?:\.\d+)?)\s*)?([A-Za-z]+)/g;

      // Reduce to a per-one-unit strength: "250 mg/5 mL" -> "50 mg/mL".
      const format = (n: number) => String(Number(n.toPrecision(4)));

      const runs = $derived.by((): Run[] => {
            const out: Run[] = [];
            let last = 0;
            for (const m of name.matchAll(RATIO)) {
                  const i = m.index ?? 0;
                  const [, strength, unit, volume, volumeUnit] = m;
                  const perOne = strength && volume ? format(Number(strength) / Number(volume)) : strength;
                  // A volume with no strength to divide stays in the denominator.
                  const denominator = !strength && volume ? `${volume} ${volumeUnit}` : volumeUnit;
                  out.push({
                        text: name.slice(last, i) + (perOne ? `${perOne} ` : ''),
                        numerator: unit,
                        denominator,
                  });
                  last = i + m[0].length;
            }
            if (last < name.length) out.push({text: name.slice(last)});
            return out;
      });
</script>

{#each runs as run, i (i)}
      {#if run.numerator}
            <span class="mixed">{run.text}<span class="numerator">{run.numerator}</span>
            <span class="denominator">{run.denominator}</span></span>
      {:else}
            {run.text}
      {/if}
{/each}

<style>
      /* Same legibility rules as MgPerMl: a 10px floor, semibold, a bar of at
         least 1px that overhangs the unit text slightly. */
      .numerator, .denominator {display: inline-block;font-size: max(0.6em, 10px);font-weight: 600;letter-spacing: 0.02em;line-height: 1.05;white-space: nowrap;}
      .numerator {width: 0;margin-inline-start: 0.2em;vertical-align: 0.6em;}
      .denominator {vertical-align: -0.2em;padding-inline: 0.12em;border-top: max(1px, 0.08em) solid currentColor;padding-top: 0.06em;}
</style>
