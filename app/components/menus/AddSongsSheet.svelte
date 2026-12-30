<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { onMount } from 'svelte';
    import { identityOf, IdentityIndex } from '~/core/library/identity';
    import type { Track } from '~/core/model/types';
    import { favourites, playlists } from '~/services/library';
    import { windowInset } from '~/variables';
    import EmptyState from '../common/EmptyState.svelte';
    import { stableId } from '../common/listKeys';
    import { showToast } from '../common/toast';
    import TrackRow from '../common/TrackRow.svelte';

    /** "Add songs" of a playlist: the songs of the library (liked) that it does not hold yet, one tap adds one. */
    const { playlistId }: { playlistId: string } = $props();
    let candidates = $state.raw<Track[]>([]);
    let loaded = $state(false);

    async function load() {
        const index = new IdentityIndex<number>();
        (await playlists.entries(playlistId)).forEach((entry) => index.add(entry.position, identityOf(entry.track), entry.track.refs));
        candidates = (await favourites.list('track')).map((item) => item.entity).filter((track) => !index.find(identityOf(track), track.refs).length);
        loaded = true;
    }

    async function add(track: Track) {
        const { added } = await playlists.add(playlistId, [track]);
        candidates = candidates.filter((candidate) => candidate !== track);
        if (added.length) {
            void showToast(`Added ${track.title}`);
        }
    }

    onMount(() => void load());
</script>

<gesturerootview>
    <gridlayout class="mpSheet" padding={`8 0 ${$windowInset.bottom}`} rows="auto,*">
        <gridlayout columns="*,auto" height={48} margin="8 16 0">
            <label class="mpSheetTitle" text="Add songs" verticalAlignment="middle" />
            <label class="mpSheetAction" accessibilityLabel="Done" col={1} ontap={() => closeBottomSheet()} padding="12" text="Done" verticalAlignment="middle" />
        </gridlayout>
        <CollectionView items={candidates} itemIdGenerator={(item) => stableId(`song:${item.refs[0]?.source}:${item.refs[0]?.id}`)} row={1}>
            {#snippet children({ item })}
                <TrackRow onTap={() => add(item)} track={item} />
            {/snippet}
        </CollectionView>
        {#if loaded && !candidates.length}
            <EmptyState icon="ph-heart" row={1} text="Songs you like show up here to add them." title="Nothing to add" />
        {/if}
    </gridlayout>
</gesturerootview>
