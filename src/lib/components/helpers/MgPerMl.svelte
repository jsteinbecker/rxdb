<!--
@component
A concentration in mg/mL, with the unit typeset as a stacked fraction and read aloud
as "milligrams per milliliter".

The stack is centred on the x-height, set semibold at half the surrounding size with a
10px floor, so it stays readable in small text as well as headings.
-->
<script lang="ts">
      interface Props {
            /** The number of milligrams per milliliter, already formatted or raw. */
            value: string | number;
      }
      let { value }: Props = $props();
</script>

<span class="concentration">
  {value}<span class="unit" aria-label="milligrams per milliliter">
    <span>mg</span>
    <span class="denominator">mL</span>
  </span>
</span>

<style>
      .concentration {
            display: inline-block;
            white-space: nowrap;
      }

      /* Sized with a floor so the stack stays legible in body text and small
         headings: half the parent's size, never below 10px. Semibold and a
         touch of tracking keep the small glyphs from thinning out, and
         `middle` puts the bar at the parent's x-height centre, where a
         fraction bar belongs, instead of hanging from the cap line. */
      .unit {
            display: inline-flex;
            flex-direction: column;
            align-items: stretch;
            margin-inline-start: 0.2em;
            vertical-align: middle;
            font-size: max(0.55em, 10px);
            font-weight: 600;
            letter-spacing: 0.02em;
            line-height: 1.05;
            text-align: center;
      }

      .unit > span {
            padding-inline: 0.12em;
      }

      /* At least one device pixel, so the bar never rounds away. */
      .denominator {
            border-top: max(1px, 0.08em) solid currentColor;
            margin-top: 0.08em;
            padding-top: 0.06em;
      }
</style>
