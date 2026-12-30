<!--
@component
`/formulary/ndc/[ndc]`: one package (NDC).

Renders `PackageDetail` in the detail page template, with the override panel, ingredient
correction, reinterpret, class rule and local concept dialogs. Posts overrides, exclusion
and quarantine changes, dosing measures, class rules and local concepts to this page's
actions (`?/override`, `?/exclude`, `?/releaseQuarantine`, `?/setDosingMeasure`,
`?/pharmClassRule`, `?/localConceptSave`, `?/apply` and others).
-->
<script lang="ts">
      import type { PageProps } from './$types';
      import {resolve} from '$app/paths';
      import {tick} from 'svelte';
      import {afterNavigate, replaceState} from '$app/navigation';
      import {page} from '$app/state';
      import {formatNdc} from "#lib/catalog/ndc.ts";
      import {DetailHeader} from '#lib/components/detail/index.ts';
      import {Button} from '#lib/components/ui/index.ts';
      import {splitBrand} from '#lib/medication/brand-name.ts';
      import MgPerMl from '#lib/components/helpers/MgPerMl.svelte';
      import {enhance} from '$app/forms';
      import PackageDetail from '#lib/components/PackageDetail.svelte';
      import ReinterpretDialog from '#lib/components/ReinterpretDialog.svelte';
      import IngredientCorrectionDialog from '#lib/components/IngredientCorrectionDialog.svelte';
      import DosingMeasureForm from '#lib/components/DosingMeasureForm.svelte';
      import PharmClassRuleDialog from '#lib/components/PharmClassRuleDialog.svelte';
      import LocalConceptDialog from '#lib/components/LocalConceptDialog.svelte';
      import PropertyOverridePanel from '#lib/components/PropertyOverridePanel.svelte';
      import {labelProductName, packageTitle, rxNormPackageTitle} from "#lib/catalog/package-title.ts";
      import {styledName} from "#lib/client/strength-display.svelte.ts";
      import {QUARANTINE_LABELS, quarantineReason} from '#lib/catalog/quarantine.ts';
      import {nextAddedRowId} from '#lib/curation/property-override-fields.ts';

      let { data, form }: PageProps = $props();

      let fromFormulary = $state(false);
      let reinterpret: ReinterpretDialog;
      let correction: IngredientCorrectionDialog;
      let pharmClassRule: PharmClassRuleDialog;
      let localConcept: LocalConceptDialog | undefined = $state();
      // Streamed from the load; the dialog renders once it arrives. The last good value
      // is kept while a reload's new promise is pending, so an open dialog doesn't vanish.
      let localConceptEditor = $state<Awaited<typeof data.localConceptEditor>>(null);
      $effect(() => {
            let current = true;
            data.localConceptEditor.then((editor) => {
                  if (current && editor) localConceptEditor = editor;
            });
            return () => {
                  current = false;
            };
      });

      /** Waits for the streamed editor data, then opens the local concept dialog. */
      async function withLocalConceptDialog(run: (dialog: LocalConceptDialog) => void) {
            const editor = await data.localConceptEditor;
            if (!editor) {
                  alert('Could not load the local concept editor. Reload the page to try again.');
                  return;
            }
            localConceptEditor = editor;
            await tick();
            if (localConcept) run(localConcept);
      }
      let editKeys = $state<string[]>([]);
      let excludeDialog: HTMLDialogElement;
      let releaseDialog: HTMLDialogElement;
      const quarantine = $derived(quarantineReason(data.item));
      let actionsMenu: HTMLElement;

      // The local concepts list links here with ?localConcept=edit to open the editor directly.
      // On a hard load afterNavigate fires during hydration, before the router has started, and
      // replaceState throws until then; so the URL cleanup is deferred to a macrotask.
      afterNavigate(({from, to}) => {
            fromFormulary = from?.url.pathname === '/formulary';
            const local = data.item.localConcept;
            if (to?.url.searchParams.get('localConcept') === 'edit' && local) {
                  void withLocalConceptDialog((dialog) => dialog.open('edit'));
                  // Drop the param so a reload or a non-JS post doesn't reopen the dialog.
                  const url = new URL(to.url);
                  url.searchParams.delete('localConcept');
                  setTimeout(() => {
                        try {
                              replaceState(url, page.state);
                        } catch {
                              /* router not ready; leaving the param is harmless */
                        }
                  }, 0);
            }
      });

      function back(event: MouseEvent) {
            if (!fromFormulary) return;
            event.preventDefault();
            history.back();
      }

      const item = $derived(data.item);
      // A package on exactly one formulary item follows that item's own strength style.
      const itemStyle = $derived(data.formularyItems.length === 1 ? data.formularyItems[0].strengthStyle : null);
      const displayTitle = $derived(styledName(rxNormPackageTitle(item) ?? '', itemStyle) || null);
      const labelName = $derived(labelProductName(item));
      // The header is usually the formulary item's own RxNorm name; it isn't repeated.
      // The brand moves from a superheading to the meta line, where the label name says it anyway.
      const heading = $derived(splitBrand(styledName(packageTitle(item), itemStyle)));
</script>

<svelte:head>
      <title>NDC {formatNdc(item.ndc)} · RxDB</title>
</svelte:head>

<main>
      <a class="back" href={resolve('/formulary')} onclick={back}>
            <span aria-hidden="true">←</span> Formulary
      </a>
      <DetailHeader eyebrow="NDC" code={formatNdc(item.ndc)} title={heading.name}>
            {#snippet name(text: string)}
                  {#each text.split(/(\d+(?:[.,]\d+)*)\s*mg\/ml/gi) as part, i (i)}{#if i % 2 === 1}<MgPerMl value={part}/>{:else}{part}{/if}{/each}
            {/snippet}
            {#snippet meta()}
                  {#if labelName}<span>Labeled as {labelName}</span>{:else if heading.brand}<span>{heading.brand}</span>{/if}
                  {#if item.labelerName}<a href={resolve('/formulary/labeler/[code]', {code: item.ndc.slice(0, 5)})}>{item.labelerName}</a>{/if}
            {/snippet}
            {#snippet actions()}
                  {#each data.formularyItems as formularyItem (formularyItem.id)}
                        <Button
                              href={resolve('/formulary/items/[id]', {id: formularyItem.id})}
                              data-nav-title={formularyItem.displayName}
                              title={formularyItem.displayName}
                        >{data.formularyItems.length === 1 ? 'View formulary item' : formularyItem.displayName}</Button>
                  {/each}
                  <div class="menu">
                        <button class="ellipsis" popovertarget="ndc-actions" type="button" aria-label="More actions" title="More actions">⋯</button>
                        <div id="ndc-actions" class="menu-popover" popover bind:this={actionsMenu} role="menu">
                              <button role="menuitem" type="button" onclick={() => { actionsMenu.hidePopover(); reinterpret.open(); }}>
                                    Reload &amp; Reinterpret Results
                              </button>
                              {#if !item.manualExclusion}
                                    <button class="danger" role="menuitem" type="button" onclick={() => { actionsMenu.hidePopover(); excludeDialog.showModal(); }}>
                                          Exclude from formulary…
                                    </button>
                              {/if}
                        </div>
                  </div>
            {/snippet}
            {#snippet notices()}
            {#if item.manualExclusion}
                  <form class="notice exclusion" method="POST" action="?/include" use:enhance>
                        <input type="hidden" name="revision" value={item.editRevision} />
                        <span class="excluded">Excluded from formulary:</span> {item.manualExclusion}
                        <button class="link" type="submit">Include again</button>
                  </form>
            {/if}
            {#if quarantine}
                  <div class="quarantine" role="status">
                        <span class="quarantined">Quarantined:</span> {QUARANTINE_LABELS[quarantine]}.
                        <span class="quarantine-actions">
                              <button class="link" type="button" onclick={async () => { editKeys = [`reconstitution.${nextAddedRowId(item)}.diluentMl`]; await tick(); document.querySelector('.body.with-panel')?.scrollIntoView({behavior: 'smooth'}); }}>Add reconstitution row</button>
                              <button class="link" type="button" onclick={() => releaseDialog.showModal()}>Accept as is…</button>
                              <button class="link danger" type="button" onclick={() => excludeDialog.showModal()}>Exclude permanently…</button>
                        </span>
                  </div>
            {:else if item.quarantineRelease}
                  <form class="notice exclusion" method="POST" action="?/requarantine" use:enhance>
                        <input type="hidden" name="revision" value={item.editRevision} />
                        <span class="released">Accepted without reconstitution:</span> {item.quarantineRelease}
                        <button class="link" type="submit">Undo</button>
                  </form>
            {/if}
            {/snippet}
      </DetailHeader>
      <dialog bind:this={releaseDialog}>
            <form
                  method="POST"
                  action="?/releaseQuarantine"
                  use:enhance={() =>
                        async ({update}) => {
                              await update();
                              if (!form?.message) releaseDialog.close();
                        }}
            >
                  <input type="hidden" name="revision" value={item.editRevision} />
                  <h2>Accept {formatNdc(item.ndc)} as is</h2>
                  <p>It leaves the quarantine list and stays on the formulary without reconstitution instructions.</p>
                  <label>
                        Reason
                        <textarea name="reason" maxlength="500" required rows="3" value={quarantine ? QUARANTINE_LABELS[quarantine] : ''}></textarea>
                  </label>
                  {#if form?.message}<p class="error">{form.message}</p>{/if}
                  <div class="dialog-actions">
                        <button class="link" type="button" onclick={() => releaseDialog.close()}>Cancel</button>
                        <button class="action-inline" type="submit">Accept</button>
                  </div>
            </form>
      </dialog>
      <dialog bind:this={excludeDialog}>
            <form
                  method="POST"
                  action="?/exclude"
                  use:enhance={() =>
                        async ({update}) => {
                              await update();
                              if (!form?.message) excludeDialog.close();
                        }}
            >
                  <input type="hidden" name="revision" value={item.editRevision} />
                  <h2>Exclude {formatNdc(item.ndc)}</h2>
                  <p>It is unlinked from any formulary item and skipped by future loads.</p>
                  <label>
                        Reason
                        <textarea name="reason" maxlength="500" required rows="3" value={quarantine ? QUARANTINE_LABELS[quarantine] : ''}></textarea>
                  </label>
                  {#if form?.message}<p class="error">{form.message}</p>{/if}
                  <div class="dialog-actions">
                        <button class="link" type="button" onclick={() => excludeDialog.close()}>Cancel</button>
                        <button class="action-inline" type="submit">Exclude</button>
                  </div>
            </form>
      </dialog>
      <DosingMeasureForm {item} measure={data.dosingMeasure} message={form?.action === 'dosingMeasure' ? form.message : null}/>
      <div class="body" class:with-panel={editKeys.length}>
            <PackageDetail
                  {editKeys}
                  editing
                  cards
                  headerFacts
                  {item}
                  siblings={data.siblings}
                  equivalenceGroups={data.equivalenceGroups}
                  pillMedia={data.pillMedia}
                  formularyItems={data.formularyItems}
                  curatedSet={data.curatedSet}
                  onretry={() => reinterpret.open()}
                  onassignclass={() => pharmClassRule.open()}
                  onedit={(keys) => (editKeys = keys)}
                  oncorrect={(index) => { editKeys = []; correction.open(index); }}
                  localConceptScd={localConceptEditor?.target.scd?.rxcui ?? null}
                  onlocalconcept={(mode) => withLocalConceptDialog((dialog) => dialog.open(mode))}
                  onstoplocalconcept={() => withLocalConceptDialog((dialog) => dialog.confirmStop())}
            />
            {#if editKeys.length}
                  {#key editKeys}
                        <div class="panel-slot">
                              <PropertyOverridePanel
                                    {item}
                                    keys={editKeys}
                                    equivalents={data.equivalents}
                                    pillMedia={data.pillMedia}
                                    oncorrect={(index) => { editKeys = []; correction.open(index); }}
                                    onclose={() => (editKeys = [])}
                              />
                        </div>
                  {/key}
            {/if}
      </div>
      <PharmClassRuleDialog
            bind:this={pharmClassRule}
            rules={data.pharmClassRules}
            confirmRemove={data.confirmRemove}
            message={form?.action === 'pharmClassRule' || form?.action === 'pharmClassRuleDelete' ? form.message : null}
      />
      {#if localConceptEditor}
            <LocalConceptDialog
                  bind:this={localConcept}
                  editor={localConceptEditor}
                  localConcept={item.localConcept}
                  rxnormName={item.details?.rxnav?.conceptName ?? null}
                  message={form?.action === 'localConceptSave' || form?.action === 'localConceptStop' ? form.message : null}
            />
      {/if}
      <ReinterpretDialog bind:this={reinterpret} {item}/>
      <IngredientCorrectionDialog bind:this={correction} {item} equivalents={data.equivalents}/>
</main>

<svelte:window
      onkeydown={(event) => {
          if (event.key === 'Escape' && editKeys.length) editKeys = [];
        }
      }
/>

<style>
      .back {
            display: inline-flex;
            gap: 0.35rem;
            margin-bottom: var(--space-2);
            color: var(--color-ink-muted);
            font-size: var(--text-xs);
            font-weight: var(--weight-medium);
            text-decoration: none;
      }

      .back:hover {
            text-decoration: underline;
      }

      .ellipsis {
            anchor-name: --ndc-actions;
            width: 2.25rem;
            height: 2.25rem;
            border: 1px solid var(--color-border-strong);
            border-radius: var(--radius-md);
            background: var(--color-surface);
            color: var(--color-ink-muted);
            font: inherit;
            font-size: 1.2rem;
            line-height: 1;
            cursor: pointer;
      }

      .ellipsis:hover {
            background: #eef3fa;
      }

      .menu-popover {
            position-anchor: --ndc-actions;
            inset: auto;
            top: anchor(bottom);
            right: anchor(right);
            margin: 0.3rem 0 0;
            padding: 0.3rem;
            min-width: 14rem;
            border: 1px solid #c9d6e8;
            border-radius: 0.55rem;
            background: #fff;
            box-shadow: 0 8px 24px rgb(24 33 47 / 0.12);
      }

      .menu-popover button {
            display: block;
            width: 100%;
            padding: 0.5rem 0.7rem;
            border: 0;
            border-radius: 5px;
            background: none;
            color: #18212f;
            font: inherit;
            font-size: 0.85rem;
            text-align: left;
            cursor: pointer;
      }

      .menu-popover button:hover {
            background: #eef3fa;
      }

      .menu-popover .danger {
            color: #a4461a;
      }

      main:has(.with-panel) {
            --page-width: 1440px;
      }

      .with-panel {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(17rem, 22rem);
            gap: 1.5rem;
            align-items: start;
      }

      .panel-slot {
            position: sticky;
            top: calc(var(--sticky-top, 0px) + 1rem);
            margin-top: 0.75rem;
      }

      @media (max-width: 900px) {
            .with-panel {
                  grid-template-columns: minmax(0, 1fr);
            }

            /* Stays in view above the details so their label text can be highlighted. */
            .panel-slot {
                  z-index: 5;
                  top: 0;
                  order: -1;
            }

            .panel-slot :global(aside) {
                  max-height: 45vh;
            }
      }

      .link {
            padding: 0;
            border: 0;
            background: none;
            color: #3464a5;
            font: inherit;
            font-size: 0.85rem;
            cursor: pointer;
      }

      .link:hover {
            text-decoration: underline;
      }

      .exclusion .link {
            margin-left: 0.5rem;
      }

      .quarantine,
      .notice {
            margin: 0;
            padding: var(--space-2) var(--space-3);
            border-radius: var(--radius-md);
            background: var(--color-neutral-bg);
            font-size: var(--text-sm);
      }

      .quarantine {
            background: var(--color-warning-bg);
      }

      .quarantined {
            color: #8a5a00;
            font-weight: 650;
      }

      .quarantine-actions .link {
            margin-left: 0.75rem;
      }

      .link.danger {
            color: #a4461a;
      }

      .released {
            color: #3d6b3d;
            font-weight: 650;
      }

      .excluded {
            color: #a4461a;
            font-weight: 650;
      }

      dialog {
            width: min(28rem, calc(100vw - 2rem));
            border: 1px solid #c9d6e8;
            border-radius: 0.65rem;
            padding: 1.1rem 1.25rem;
      }

      dialog h2 {
            margin: 0 0 0.4rem;
            font-size: 1.15rem;
      }

      dialog p {
            margin: 0 0 0.75rem;
            color: #5c6777;
            font-size: 0.85rem;
      }

      dialog label {
            display: grid;
            gap: 0.3rem;
            font-size: 0.85rem;
      }

      dialog textarea {
            font: inherit;
      }

      dialog .error {
            margin: 0.6rem 0 0;
            color: #a4461a;
      }

      .dialog-actions {
            display: flex;
            justify-content: flex-end;
            gap: 1rem;
            margin-top: 0.9rem;
      }

      .action-inline {
            padding: 0.4rem 0.9rem;
            border: 0;
            border-radius: 7px;
            background: #a4461a;
            color: #fff;
            font: inherit;
            font-size: 0.85rem;
            font-weight: 650;
            cursor: pointer;
      }

</style>
