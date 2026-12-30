<script lang="ts">
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { untrack } from 'svelte';
    import { type LibraryCategory, effectiveFilter, isDefaultFilter, showCountLabel, sortsFor, toggleSource } from '~/core/library/libraryView';
    import { DEFAULT_LIBRARY_FILTER, type LibraryFilter, type LibraryItem, countLibrary } from '~/core/library/query';
    import type { SourceId } from '~/core/model/types';
    import { offline } from '~/services/offline';
    import { browseMode } from '~/services/settings';
    import { isAndroid } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import Button from '../common/Button.svelte';
    import Chip from '../common/Chip.svelte';
    import Icon from '../common/Icon.svelte';
    import SwitchRow from '../common/SwitchRow.svelte';

    // The sheet of the sort button of the Library: it edits a draft and hands it back with the button at the bottom, a swipe down drops it.
    interface Props {
        category: LibraryCategory;
        /** The list being filtered, for the live count. */
        items: readonly LibraryItem[];
        filter: LibraryFilter;
        /** What the filter field of the Library holds: it narrows the count but is not part of the sheet. */
        text?: string;
    }
    const { category, filter, items, text = '' }: Props = $props();

    let draft = $state<LibraryFilter>(untrack(() => ({ ...filter, sources: [...filter.sources] })));
    const SOURCES: { id: SourceId; label: string }[] = [
        { id: 'tidal', label: 'Tidal' },
        { id: 'youtube', label: 'YouTube' },
        { id: 'local', label: 'Local' }
    ];
    // a single-source scope or offline decides the sources, the chips only show it
    const locked = $derived($browseMode !== 'unified' || $offline);
    const shownSources = $derived(effectiveFilter(draft, $browseMode, $offline).sources);
    const count = $derived(countLibrary(items, { ...effectiveFilter(draft, $browseMode, $offline), text }));
</script>

<!-- a bottom sheet is not inside a page: taps need a gesture root -->
<gesturerootview>
    <stacklayout class={isAndroid ? 'mpSheet' : ''} paddingBottom={$windowInset.bottom + 16}>
        <gridlayout rows="auto" class="mpSheetTitleRow" columns="*,auto">
            <label class="mpSheetTitle" text="Sort and filter" verticalAlignment="middle" />
            <label class="mpSheetAction" col={1} isEnabled={!isDefaultFilter(draft)} ontap={() => (draft = { ...DEFAULT_LIBRARY_FILTER })} opacity={isDefaultFilter(draft) ? 0.38 : 1} text="Reset" verticalAlignment="middle" />
        </gridlayout>

        <label class="mpSectionLabel" text="Sort by" />
        {#each sortsFor(category) as sort (sort.id)}
            {@const selected = draft.sort === sort.id}
            <gridlayout rows="auto" class="mpSheetOption" accessibilityLabel={sort.label} columns="*,auto" ontap={() => (draft = { ...draft, sort: sort.id })}>
                <label class={selected ? 'mpSheetOptionText mpSheetOptionSelected' : 'mpSheetOptionText'} text={sort.label} verticalAlignment="middle" />
                {#if selected}
                    <Icon class="mpSheetOptionSelected" col={1} name="ph-check" size={22} verticalAlignment="middle" />
                {/if}
            </gridlayout>
        {/each}

        <label class="mpSectionLabel" text="Sources" />
        <stacklayout class="mpSheetChips" height={52} opacity={locked ? 0.5 : 1} orientation="horizontal">
            {#each SOURCES as source (source.id)}
                <Chip onTap={() => !locked && (draft = toggleSource(draft, source.id))} selected={shownSources.length ? shownSources.includes(source.id) : true} text={source.label} />
            {/each}
        </stacklayout>

        <label class="mpSectionLabel" text="Show" />
        <SwitchRow padding="10 20" checked={draft.downloadedOnly} onChange={(value) => (draft = { ...draft, downloadedOnly: value })} subtitle="Available offline" title="Downloaded only" />
        <SwitchRow padding="10 20" checked={draft.losslessOnly} onChange={(value) => (draft = { ...draft, losslessOnly: value })} subtitle="FLAC, ALAC and Atmos" title="Lossless only" />

        <Button margin="16 20 0" onTap={() => closeBottomSheet(draft)} text={showCountLabel(count, category)} />
    </stacklayout>
</gesturerootview>
