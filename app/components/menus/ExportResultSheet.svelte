<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import type { ExportReport } from '~/core/library/playlistLinkSync';
    import { windowInset } from '~/variables';
    import { stableId } from '../common/listKeys';

    /** What an export to Tidal did: the one line (`N added, M skipped`), and the songs it could not send with the reason. */
    const { details, name, skipped, summary, title }: ExportReport = $props();
</script>

<gesturerootview>
    <gridlayout class="mpSheet" padding={`8 16 ${$windowInset.bottom}`} rows="auto,auto,*">
        <gridlayout columns="*,auto" height={48} marginTop={8}>
            <label class="mpSheetTitle" text={title} verticalAlignment="middle" />
            <label class="mpSheetAction" accessibilityLabel="Done" col={1} ontap={() => closeBottomSheet()} padding="12" text="Done" verticalAlignment="middle" />
        </gridlayout>
        <stacklayout class="mpSheetStrip" marginTop={4} padding="12 14" row={1}>
            <label class="mpSheetRowTitle" lineBreak="end" maxLines={1} text={name} />
            <label class="mpSheetRowSub" text={summary} />
            {#if details}
                <label class="mpSheetRowSub" text={details} />
            {/if}
        </stacklayout>
        {#if skipped.length}
            <CollectionView items={skipped} itemIdGenerator={(item) => stableId(`skipped:${item.key}`)} marginTop={8} row={2}>
                {#snippet children({ item })}
                    <stacklayout class="mpSheetRow" accessibilityLabel={`${item.title}, ${item.subtitle}`} accessible={true} verticalAlignment="middle">
                        <label class="mpSheetRowTitle" lineBreak="end" maxLines={1} text={item.title} />
                        <label class="mpSheetRowSub" lineBreak="end" maxLines={1} text={item.subtitle} />
                    </stacklayout>
                {/snippet}
            </CollectionView>
        {:else}
            <label class="mpSheetRowSub" marginTop={16} row={2} text="Every song is on Tidal." />
        {/if}
    </gridlayout>
</gesturerootview>
