<!--
@component
A package's coded pill appearances, for PackageDetail.

One card per appearance (a `PillMockup` with the label's photo when one is known), plus
Drugs.com lookups for the NDC and each imprint. Non-solid dose forms show the appearance
text only.

Usage:
```svelte
<PackageAppearance {appearances} doseForm={item.doseForm} ndc={item.ndc} {pillMedia} {labelPhotoOf} />
```
-->
<script lang="ts">
      import PillMockup from '#lib/components/PillMockup.svelte';
      import {appearanceText, isSolidDoseForm, type PillAppearance} from '#lib/labels/spl-characteristics.ts';
      import {drugsComImprint, drugsComImprintUrl, drugsComNdcUrl} from '#lib/catalog/drugs-com.ts';
      import {pillImageKey, type PillMedia, type PillPhotoRef, pillPhotoUrl} from '#lib/imprints/pill-image-layout.ts';

      interface Props {
            /** The pill appearances coded on the label, one card each. */
            appearances: PillAppearance[];
            /** The package's dose form ("TABLET, FILM COATED"); non-solid forms show text only. */
            doseForm: string | null;
            /** The package's NDC, for the Drugs.com lookup links. */
            ndc: string;
            /** Looked-up pill photos keyed by appearance; a promise renders when it resolves. */
            pillMedia?: PillMedia | Promise<PillMedia>;
            /** The photo the snapshot itself names, used before (or without) a lookup. */
            labelPhotoOf: (appearance: PillAppearance) => PillPhotoRef | null;
      }
      let {
            appearances,
            doseForm,
            ndc,
            pillMedia,
            labelPhotoOf
      }: Props = $props();
</script>

<div class="appearance-grid">
      {#if isSolidDoseForm(doseForm)}
            {#await pillMedia}
                  {#each appearances as appearance, i (appearance.productCode ?? i)}
                        <figure class="appearance-card">
                              <PillMockup {appearance} doseForm={doseForm}/>
                              <figcaption>{appearanceText(appearance)}</figcaption>
                        </figure>
                  {/each}
            {:then media}
                  {#each appearances as appearance, i (appearance.productCode ?? i)}
                        {@const photo = media?.photos[i] ?? labelPhotoOf(appearance)}
                        <figure class="appearance-card">
                              <PillMockup
                                    {appearance}
                                    doseForm={doseForm}
                                    layout={photo
                                          ? (media?.layouts[pillImageKey(photo.setId, photo.image)] ?? null)
                                          : null}
                                    photoUrl={photo ? pillPhotoUrl(photo) : null}
                              />
                              <figcaption>{appearanceText(appearance)}</figcaption>
                        </figure>
                  {/each}
            {:catch}
                  {#each appearances as appearance, i (appearance.productCode ?? i)}
                        {@const photo = labelPhotoOf(appearance)}
                        <figure class="appearance-card">
                              <PillMockup
                                    {appearance}
                                    doseForm={doseForm}
                                    photoUrl={photo ? pillPhotoUrl(photo) : null}
                              />
                              <figcaption>{appearanceText(appearance)}</figcaption>
                        </figure>
                  {/each}
            {/await}
      {:else}
            {#each appearances as appearance, i (appearance.productCode ?? i)}
                  <figure class="appearance-card text-only">
                        <figcaption>{appearanceText(appearance)}</figcaption>
                  </figure>
            {/each}
      {/if}
</div>
{#if drugsComNdcUrl(ndc)}
      <p class="pill-links">
            <span class="pill-links-label">Look up on Drugs.com</span>
            <a href={drugsComNdcUrl(ndc)} target="_blank" rel="noopener noreferrer">This NDC</a>
            {#each [...new Set(appearances
                  .map((a) => drugsComImprint(a.imprint))
                  .filter((x) => !!x))] as imprint (imprint)}
                  <a href={drugsComImprintUrl(imprint)} target="_blank" rel="noopener noreferrer"
                  >Imprint “{imprint}”</a>
            {/each}
      </p>
{/if}

<style>
    .appearance-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 0.75rem;
          margin: 0;
    }

    /* Pill picture beside its description, so the card is one short row. */
    .appearance-card {
          display: flex;
          align-items: center;
          gap: 0.85rem;
          margin: 0;
          padding: 0.5rem 0.75rem 0.5rem 0.5rem;
          max-width: 30rem;
          border: 1px solid var(--color-border);
          border-radius: var(--radius-md);
    }

    .appearance-card > :global(:first-child) {
          flex: 0 0 auto;
          max-width: 11rem;
    }

    .appearance-card.text-only {
          align-items: flex-start;
          max-width: none;
    }

    .appearance-card figcaption {
          font-size: var(--text-sm);
          line-height: 1.35;
    }

    .pill-links {
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          gap: 0.25rem 0.75rem;
          font-size: var(--text-xs);
          color: var(--color-ink-muted);
          margin: 0;
    }

    .pill-links-label {
          font-weight: 600;
    }
</style>
