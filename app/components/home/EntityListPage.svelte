<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { LikeState } from '~/core/library/LikeSync';
    import type { Entity, Track } from '~/core/model/types';
    import { player, playTracks } from '~/services/app';
    import { likeStatesOf, likeSyncVersion } from '~/services/library';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import EmptyState from '../common/EmptyState.svelte';
    import EntityRow from '../common/EntityRow.svelte';
    import { openEntityMenu } from '../common/entityMenu';
    import { rowKey, stableId } from '../common/listKeys';
    import { drawUnderPadding, pageBottom } from '../common/safeArea';
    import { segmentOf } from '../common/segment';
    import Skeleton from '../common/Skeleton.svelte';
    import TrackRow from '../common/TrackRow.svelte';
    import { openEntity } from './openEntity';

    interface Props {
        title: string;
        load: () => Promise<Entity[]>;
        /** Liked songs: each song shows a small mark when its like is not on Tidal (see `likeStatesOf`). */
        markSync?: boolean;
    }
    const { load, markSync = false, title }: Props = $props();

    let items = $state.raw<Entity[] | undefined>();
    let error = $state<string | undefined>();
    const tracks = $derived((items ?? []).filter((entity): entity is Track => entity.kind === 'track'));
    const rows = $derived((items ?? []).map((item, index, all) => ({ item, index, count: all.length, key: `${rowKey(title, item)}:${index}`, syncState: markSync && item.kind === 'track' ? syncStates[tracks.indexOf(item)] : undefined })));

    let syncStates = $state.raw<(LikeState | undefined)[]>([]);
    $effect(() => {
        void $likeSyncVersion;
        if (!markSync || !tracks.length) {
            return;
        }
        let stale = false;
        likeStatesOf(tracks)
            .then((states) => !stale && (syncStates = states))
            .catch(() => undefined);
        return () => (stale = true);
    });

    async function play(shuffle: boolean) {
        player.setShuffle(shuffle);
        await playTracks(tracks, 0);
    }

    async function run() {
        error = undefined;
        try {
            items = await load();
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        }
    }
    onMount(run);
</script>

<AppScreen bottom={false} large={true} onBack={() => goBack()} rows="auto,*" miniPlayer={true} {title}>
    {#if tracks.length}
        <gridlayout columns="auto,auto" margin="0 20 8">
            <Button icon="ph-fill-play" onTap={() => play(false)} text="Play" />
            <Button col={1} icon="ph-shuffle" marginLeft={8} onTap={() => play(true)} text="Shuffle" variant="tonal" />
        </gridlayout>
    {/if}
    <CollectionView items={rows} itemIdGenerator={(row) => stableId(row.key)} onloaded={drawUnderPadding} paddingBottom={$pageBottom?.list ?? 0} row={1}>
        {#snippet children({ item: row })}
            {#if row.item.kind === 'track'}
                <TrackRow onLongPress={(event) => void openEntityMenu(event.object as never, row.item)} onTap={() => openEntity(row.item, tracks)} segment={segmentOf(row.index, row.count)} syncState={row.syncState} track={row.item} />
            {:else}
                <EntityRow item={row.item} ontap={() => openEntity(row.item, tracks)} />
            {/if}
        {/snippet}
    </CollectionView>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={run} row={1} text={error} title="Could not load this list" />
    {:else if !items}
        <Skeleton row={1} rows={6} verticalAlignment="top" />
    {:else if !items.length}
        <EmptyState icon="ph-music-notes-simple" row={1} title="Nothing here yet" />
    {/if}
</AppScreen>
