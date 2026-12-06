<!--
@component
PackageDetail's "Status and regulatory" section.

Shows directory and label presence, catalog eligibility, formulary membership, RxNav
status and the product's regulatory facts.
Citation marks and edit pencils are the parent's snippets.
-->
<script lang="ts">
      import type { Snippet } from 'svelte';
      import type { StagedPackage } from '../../catalog/types';
      import { date, flag, type SourceId } from './format.ts';
      import { resolve } from '$app/paths';
      import RxCui from '#lib/components/RxCui.svelte';

      interface Props {
            /** The package being shown. */
            item: StagedPackage;
            /** Lay the section out as a detail-page card (the NDC page's grid). */
            cards: boolean;
            /** The formulary items this package belongs to, linked. */
            formularyItems?: { id: string; displayName: string }[];
            /** The curated set expected to hold this package, if any; inactive statuses get a note. */
            curatedSet: { key: string; name: string } | null;
            /** The upcoming discontinuation (date and days left), if any. */
            discontinuing: { date: string | null; days: number } | null;
            /** RxNav's marketing status for the NDC ("ACTIVE"…). */
            rxnavMarketingStatus: string | null;
            /** Renders a ✓ when the argument is true. */
            ok: Snippet<[boolean | null | undefined]>;
            /** Renders the numbered citation mark for a source (`spl`, `rxnav`…). */
            src: Snippet<[SourceId]>;
            /** Renders a value's citation and edit pencil: receives the override keys, the field's label and the fallback source. */
            edit: Snippet<[string[], string, (SourceId | null)?]>;
            /** Renders the "expected: curated in …" note. */
            curatedNote: Snippet;
      }
      let {
            item,
            cards,
            formularyItems,
            curatedSet,
            discontinuing,
            rxnavMarketingStatus,
            ok,
            src,
            edit,
            curatedNote
      }: Props = $props();
      const d = $derived(item.details);
</script>

<section class:detail-section={cards}>
      <h4>Status and regulatory</h4>
      <dl>
            <dt>FDA NDC directory</dt>
            <dd>
                  {@render ok(item.listed === true)}{item.listed === true
                        ? 'Exact NDC found'
                        : item.listed === false
                              ? 'No exact NDC entry found'
                              : 'Unknown'}{#if item.listed !== true && d?.product}
                        <span class="muted">· product found via {d.packaging?.siblings.length
                              ? `sibling NDC${d.packaging.siblings.length === 1 ? '' : 's'} ${d.packaging.siblings.map((s) => s.ndc).join(', ')}`
                              : `product code ${item.productCode ?? item.ndc.slice(0, 9)}`}</span>
                  {/if}{@render edit(['listed'], 'FDA NDC directory', 'ndc')}
            </dd>
            <dt>DailyMed SPL</dt>
            <dd>
                  {@render ok(item.splPresent === true || Boolean(d?.spl?.siblingNdc))}{d?.spl?.siblingNdc && item.splPresent !== true
                        ? `Found via sibling NDC ${d.spl.siblingNdc}`
                        : flag(item.splPresent, 'Found', 'Not found')}{@render edit(['splPresent'], 'DailyMed SPL', 'spl')}
            </dd>
            <dt>Catalog eligibility</dt>
            <dd class:bad={item.exclusionReason} class:warn={discontinuing}>
                  {@render ok(!item.exclusionReason && !discontinuing)}{item.exclusionReason === 'manual' ? `Excluded: ${item.manualExclusion}` : (item.exclusionReason ?? 'Eligible')}
                  {#if discontinuing}
                        · discontinuing {discontinuing.date} ({discontinuing.days} day{discontinuing.days === 1
                        ? ''
                        : 's'})
                  {/if}{@render src('catalog')}
            </dd>
            <dt>Formulary</dt>
            <dd class:key={!cards}>
                  {#if formularyItems}
                        {@render ok(formularyItems.length > 0)}{#if formularyItems.length}On formulary as
                              {#each formularyItems as formularyItem, index (formularyItem.id)}{index ? ', ' : ''}<a
                                    href={resolve('/formulary/items/[id]', {id: formularyItem.id})}
                              >{formularyItem.displayName}</a>{/each}{:else}Not on formulary{/if}
                  {:else}
                        {@render ok(item.loaded)}{item.loaded ? 'Loaded as its own item' : 'Not loaded as its own item'}
                  {/if}{@render src('catalog')}
            </dd>
            {#if item.splInactivated != null}
                  <dt>SPL inactivated</dt>
                  <dd class:bad={item.splInactivated}>{item.splInactivated ? 'Yes' : 'No'}{@render src('spl')}</dd>
            {/if}
            <dt>RxNav NDC status</dt>
            <dd>{@render ok(item.rxcuiStatus?.toUpperCase() === 'ACTIVE')}{item.rxcuiStatus ?? '—'}{#if curatedSet && item.rxcuiStatus?.toUpperCase() !== 'ACTIVE'}{@render curatedNote()}{/if}{@render edit(['rxcuiStatus'], 'RxNav NDC status', 'rxnav')}</dd>
            <dt>RxNav marketing status</dt>
            <dd>{@render ok(rxnavMarketingStatus?.toUpperCase() === 'ACTIVE')}{rxnavMarketingStatus ?? '—'}{#if curatedSet && rxnavMarketingStatus?.toUpperCase() !== 'ACTIVE'}{@render curatedNote()}{/if}{@render src('rxnav')}</dd>
            <dt class="group">Species</dt>
            <dd class="group">
                  {flag(item.isVeterinary, 'Veterinary', 'Human')}{@render edit(['isVeterinary'], 'species', 'ndc')}
            </dd>
            <dt>Product type</dt>
            <dd class:empty={!d?.product?.productType}>
                  {d?.product?.productType ?? '—'}{@render edit(['details.product.productType'], 'product type', 'ndc')}
            </dd>
            <dt>Marketing category</dt>
            <dd class:empty={!d?.product?.marketingCategory}>
                  {d?.product?.marketingCategory ?? '—'}{@render edit(['details.product.marketingCategory'], 'marketing category', 'ndc')}
            </dd>
            <dt>Application</dt>
            <dd class:empty={!d?.product?.applicationNumber}>
                  <span class="mono">{d?.product?.applicationNumber ?? '—'}</span>{@render edit(['details.product.applicationNumber'], 'application', 'ndc')}
            </dd>
            <dt>DEA schedule</dt>
            <dd>
                  {d?.product?.deaSchedule ?? 'None'}{@render edit(['details.product.deaSchedule'], 'DEA schedule', 'ndc')}
            </dd>
            <dt>Marketing</dt>
            <dd>
                  {date(d?.packaging?.marketingStartDate ?? d?.product?.marketingStartDate) ?? '?'} →
                  {date(item.marketingEndDate) ?? 'present'}{@render edit(['marketingEndDate'], 'marketing end date', 'ndc')}
            </dd>
            <dt>Listing expires</dt>
            <dd class:empty={!d?.product?.listingExpirationDate}>{date(d?.product?.listingExpirationDate) ?? '—'}{@render src('ndc')}</dd>
            <dt>Sample</dt>
            <dd>
                  {d?.packaging?.sample === true ? 'Yes' : d?.packaging?.sample === false ? 'No' : '—'}{@render src('ndc')}
            </dd>
            {#if d?.product?.rxcuis.length}
                  <dt>openFDA RxCUIs</dt>
                  <dd>{#each d.product.rxcuis as id, i (id)}{i ? '; ' : ''}<RxCui rxcui={id} />{/each}{@render src('ndc')}</dd>
            {/if}
            {#if d?.product?.uniis.length}
                  <dt>UNIIs</dt>
                  <dd class="mono">
                        {#each d.product.uniis as unii, i (unii)}{i ? ', ' : ''}<a
                              href={resolve('/formulary/unii/[unii]', { unii })}>{unii}</a
                        >{/each}{@render src('ndc')}
                  </dd>
            {/if}
      </dl>
</section>
