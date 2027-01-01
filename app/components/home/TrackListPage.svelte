<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import { availabilityOf, type TrackAvailability } from '~/core/library/availability';
    import type { LikeState } from '~/core/library/LikeSync';
    import type { Track } from '~/core/model/types';
    import { TOKEN_NUMBERS } from '~/tokens';
    import { currentRealTheme } from '~/helpers/theme';
    import { tokenColors } from '~/helpers/tokens';
    import { downloads, player, playerState, playTracks } from '~/services/app';
    import { enabledSources, likeStatesOf, likeSyncVersion } from '~/services/library';
    import { isSameTrack } from '../albumRows';
    import AppScreen from '../common/AppScreen.svelte';
    import EmptyState from '../common/EmptyState.svelte';
    import { openEntityMenu } from '../common/entityMenu';
    import { stableId } from '../common/listKeys';
    import { listOffset } from '../common/heroOffset';
    import { drawUnderPadding, heroListBottom, pageBottom } from '../common/pageInsets';
    import { type Segment, segmentOf } from '../common/segment';
    import Skeleton from '../common/Skeleton.svelte';
    import { showToast } from '../common/toast';
    import TrackRow from '../common/TrackRow.svelte';
    import { firstCovers, listSummary } from '../detail/format';
    import ListHeader from '../detail/ListHeader.svelte';
    import { tintGradient } from '../detail/tint';
    import { openPlayFrom } from '../menus/sheets';
    import MiniPlayer from '../player/MiniPlayer.svelte';

    type Row = { type: 'header'; key: string } | { type: 'track'; key: string; track: Track; availability: TrackAvailability; segment: Segment; syncState?: LikeState };

    interface Props {
        title: string;
        load: () => Promise<Track[]>;
        /** Liked songs: each song shows a small mark when its like is not on Tidal (see `likeStatesOf`). */
        markSync?: boolean;
        /** A gradient tile with this glyph instead of the collage of covers. Written as a literal `ph-name`. */
        icon?: string;
    }
    const { icon = undefined, load, markSync = false, title }: Props = $props();

    let tracks = $state.raw<Track[] | undefined>();
    let syncStates = $state.raw<(LikeState | undefined)[]>([]);
    let error = $state<string | undefined>();
    let scrollOffset = $state(0);

    const covers = $derived(firstCovers(tracks ?? []));
    const sources = $derived([...new Set((tracks ?? []).flatMap((track) => track.refs.map((ref) => ref.source)))]);
    const meta = $derived(listSummary(tracks?.length ?? 0, (tracks ?? []).reduce((sum, track) => sum + track.durationMs, 0)));
    const tintAlpha = $derived(TOKEN_NUMBERS[$currentRealTheme === 'dark' || $currentRealTheme === 'black' ? 'dark' : 'light'].tintAlpha);
    const gradient = $derived(tintGradient($tokenColors.background, $tokenColors.tint, tintAlpha));
    const rows = $derived.by<Row[]>(() => {
        const enabled = enabledSources();
        const all = tracks ?? [];
        return [{ type: 'header', key: 'header' }, ...all.map((track, index): Row => ({ type: 'track', key: `t:${index}:${track.refs[0]?.id}`, track, availability: availabilityOf(track, enabled), segment: segmentOf(index, all.length), syncState: syncStates[index] }))];
    });
    const playable = $derived(rows.flatMap((row) => (row.type === 'track' && row.availability.playable ? [row.track] : [])));

    $effect(() => {
        void $likeSyncVersion;
        const shown = tracks;
        if (!markSync || !shown?.length) {
            return;
        }
        let stale = false;
        likeStatesOf(shown)
            .then((states) => !stale && (syncStates = states))
            .catch(() => undefined);
        return () => (stale = true);
    });

    async function play(shuffle: boolean, from?: Track) {
        if (playable.length) {
            player.setShuffle(shuffle);
            await playTracks(playable, from ? Math.max(0, playable.indexOf(from)) : 0, { kind: 'library', title });
        }
    }

    async function download() {
        await downloads.enqueue(playable, { kind: 'playlist', playlist: title });
        void showToast(`Downloading ${playable.length} songs`);
    }

    async function run() {
        error = undefined;
        try {
            tracks = await load();
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        }
    }
    onMount(run);
</script>

<AppScreen bottom={false} hero={true} heroHeight={300} onBack={() => goBack()} rows="*,auto" {scrollOffset} {title}>
    <gridlayout height={520} isUserInteractionEnabled={false} verticalAlignment="top" backgroundImage={gradient} />
    <CollectionView clipChildren={false}
        onscroll={(event) => (scrollOffset = listOffset(event, 300))}
        iosOverflowSafeArea={true}
        paddingBottom={$heroListBottom}
        onloaded={drawUnderPadding}
        items={rows}
        itemIdGenerator={(item) => stableId(`tracks:${title}:${item.key}`)}
        itemTemplateSelector={(row: Row) => row.type}>
        {#snippet template_header()}
            <ListHeader actions={[{ icon: 'ph-download-simple', label: 'Download', onTap: download }]} {covers} {icon} disabled={!playable.length} {meta} onPlay={() => play(false)} onShuffle={() => play(true)} {sources} {title} />
        {/snippet}
        {#snippet template_track({ item })}
            {#if item.type === 'track'}
                <TrackRow
                    onLongPress={(event) => void openEntityMenu(event.object as never, item.track)}
                    onMore={(event) => void openEntityMenu(event.object as never, item.track)}
                    onTap={() => play(false, item.track)}
                    playing={isSameTrack(item.track, $playerState.track)}
                    segment={item.segment}
                    subtitle={item.availability.playable ? undefined : item.availability.message}
                    syncState={item.syncState}
                    track={item.track}
                    unavailable={!item.availability.playable}
                    {...item.availability.playable ? {} : { ontap: () => openPlayFrom(item.track) }} />
            {/if}
        {/snippet}
    </CollectionView>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={run} text={error} title="Could not load this list" />
    {:else if !tracks}
        <Skeleton marginTop={420} rows={3} verticalAlignment="top" />
    {:else if !tracks.length}
        <EmptyState icon="ph-music-notes-simple" marginTop={420} title="Nothing here yet" verticalAlignment="top" />
    {/if}
    <gridlayout paddingBottom={$pageBottom?.miniPlayer ?? 0} verticalAlignment="bottom"><MiniPlayer /></gridlayout>
</AppScreen>
