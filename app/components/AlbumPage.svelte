<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import { onDestroy, onMount } from 'svelte';
    import type { Album, AlbumPage } from '~/core/model/types';
    import { TOKEN_NUMBERS } from '~/tokens';
    import { SOURCE_LABEL } from '~/core/library/availability';
    import { formatDuration, qualityLabel } from '~/core/ui/quality';
    import { sortRefs } from '~/core/unify/priority';
    import { currentRealTheme } from '~/helpers/theme';
    import { tokenColors } from '~/helpers/tokens';
    import { downloads, hub, player, playerState, playTracks } from '~/services/app';
    import { favourites } from '~/services/library';
    import { currentPriority } from '~/services/settings';
    import { isIOS } from '~/utils/platform';
    import { albumRows, isSameTrack, sourceCodeOf } from './albumRows';
    import Artwork from './common/Artwork.svelte';
    import AppScreen from './common/AppScreen.svelte';
    import EmptyState from './common/EmptyState.svelte';
    import { openEntityMenu, entityMenuItems } from './common/entityMenu';
    import { stableId } from './common/listKeys';
    import QualityPill from './common/QualityPill.svelte';
    import { heroCoverTop, listOffset } from './common/heroOffset';
    import { drawUnderPadding, heroListBottom, pageBottom } from './common/pageInsets';
    import { type Segment, segmentOf } from './common/segment';
    import Skeleton from './common/Skeleton.svelte';
    import SourceBadge from './common/SourceBadge.svelte';
    import TrackRow from './common/TrackRow.svelte';
    import ActionRow from './detail/ActionRow.svelte';
    import { tintGradient } from './detail/tint';
    import { openImage } from './menus/sheets';
    import MiniPlayer from './player/MiniPlayer.svelte';
    import { showToast } from './common/toast';
    import { ARTWORK_RADIUS } from '~/utils/platform';

    const { album }: { album: Album } = $props();

    type Row = { type: 'header'; key: string } | { type: 'disc'; key: string; disc: number } | { type: 'track'; key: string; index: number; number: number; track: AlbumPage['tracks'][number]; code: string; segment: Segment };

    let page = $state.raw<AlbumPage | undefined>();
    let error = $state<string | undefined>();
    let refreshing = $state(false);
    let liked = $state(false);
    let coverColor = $state<string | undefined>();
    let scrollOffset = $state(0);
    let controller = new AbortController();

    const shown = $derived(page?.album ?? album);
    const priority = currentPriority();
    const tracks = $derived(page?.tracks ?? []);
    const tintAlpha = $derived(TOKEN_NUMBERS[$currentRealTheme === 'dark' || $currentRealTheme === 'black' ? 'dark' : 'light'].tintAlpha);
    const gradient = $derived(tintGradient($tokenColors.background, coverColor ?? $tokenColors.tint, tintAlpha));
    const totalMs = $derived(tracks.reduce((sum, track) => sum + track.durationMs, 0));
    const artistName = $derived(shown.artists.map((artist) => artist.name).join(', '));
    const typeLabel = $derived(shown.type === 'single' ? 'Single' : shown.type === 'ep' ? 'EP' : shown.type === 'compilation' ? 'Compilation' : 'Album');
    const details = $derived([typeLabel, shown.releaseDate?.slice(0, 4), tracks.length ? `${tracks.length} songs` : '', totalMs ? `${Math.max(1, Math.round(totalMs / 60000))} min` : ''].filter(Boolean).join(' · '));
    const sources = $derived(sortRefs(shown.refs, priority).map((ref) => ref.source));
    const bestSource = $derived(sources[0]);
    const quality = $derived(qualityLabel(tracks.flatMap((track) => track.refs).find((ref) => ref.source === bestSource && ref.quality)?.quality));
    const others = $derived(sources.slice(1));

    const rows = $derived.by<Row[]>(() => {
        const list: Row[] = [{ type: 'header', key: 'header' }];
        const built = albumRows(tracks);
        const counts = new Map<number, number>();
        let group = 0;
        built.forEach((row) => (row.type === 'disc' ? group++ : counts.set(group, (counts.get(group) ?? 0) + 1)));
        group = 0;
        let within = 0;
        for (const row of built) {
            if (row.type === 'disc') {
                group++;
                within = 0;
                list.push(row);
            } else {
                list.push({ ...row, code: sourceCodeOf(row.track, priority), segment: segmentOf(within++, counts.get(group) ?? 1) });
            }
        }
        return list;
    });

    async function load() {
        controller.abort();
        controller = new AbortController();
        const { signal } = controller;
        error = undefined;
        try {
            page = await hub.album(album, signal);
            liked = await favourites.isLiked(page.album);
        } catch (caught) {
            if (signal.aborted) {
                return;
            }
            error = caught instanceof Error ? caught.message : String(caught);
        } finally {
            refreshing = false;
        }
    }

    function refresh() {
        refreshing = true;
        return load();
    }

    async function play(shuffle: boolean) {
        if (tracks.length) {
            player.setShuffle(shuffle);
            await playTracks(tracks, 0, { kind: 'album', title: shown.title });
        }
    }

    async function toggleLike() {
        liked = await favourites.toggle(shown);
    }

    async function download() {
        if (tracks.length) {
            await downloads.enqueue(tracks);
            void showToast(`Downloading ${tracks.length} songs`);
        }
    }

    async function openArtist() {
        const lead = shown.artists[0];
        if (lead) {
            const ArtistPage = (await import('./ArtistPage.svelte')).default;
            navigate({ page: ArtistPage, props: { artist: { kind: 'artist', name: lead.name, refs: lead.refs } } });
        }
    }

    onDestroy(() => controller.abort());
    onMount(load);

    const selectTemplate = (row: Row) => row.type;
    const names = (list: string[]) => list.map((source) => SOURCE_LABEL[source as keyof typeof SOURCE_LABEL]).join(', ');
</script>

<AppScreen bottom={false} hero={true} heroHeight={300} menu={() => entityMenuItems(shown)} onBack={() => goBack()} rows="*,auto" {scrollOffset} title={shown.title}>
    <gridlayout height={520} isUserInteractionEnabled={false} verticalAlignment="top" backgroundImage={gradient} />
    <uirefreshlayout iosOverflowSafeArea={true} {refreshing} onrefresh={refresh}>
        <CollectionView clipChildren={false} iosOverflowSafeArea={true} onscroll={(event) => (scrollOffset = listOffset(event, 300))} paddingBottom={$heroListBottom} onloaded={drawUnderPadding} items={rows} itemIdGenerator={(item) => stableId(`album:${item.key}`)} itemTemplateSelector={selectTemplate}>
            {#snippet template_header()}
                <stacklayout>
                    <Artwork album={true} artwork={shown.artwork} horizontalAlignment="center" marginTop={$heroCoverTop} ontap={() => void openImage(shown)} onTint={(color) => (coverColor = color)} radius={ARTWORK_RADIUS.cover} size={208} />
                    <label class="mpDetailTitle" horizontalAlignment="center" marginTop={20} padding="0 24" text={shown.title} textWrap={true} />
                    <label class="mpDetailLink" horizontalAlignment="center" marginTop={4} ontap={openArtist} padding="0 24" text={artistName} />
                    <label class="mpDetailMeta" horizontalAlignment="center" marginTop={4} text={details} />
                    {#if bestSource}
                        <stacklayout horizontalAlignment="center" marginTop={10} orientation="horizontal">
                            {#if sources.length > 1 || quality}
                                <SourceBadge active={true} size={18} source={bestSource} />
                            {/if}
                            {#if quality}
                                <QualityPill marginLeft={8} text={quality} />
                            {/if}
                            {#each others as source (source)}
                                <SourceBadge marginLeft={10} size={18} {source} />
                            {/each}
                            {#if others.length}
                                <label class="mpDetailNote" marginLeft={6} text={`also on ${names(others)}`} verticalAlignment="middle" />
                            {/if}
                        </stacklayout>
                    {/if}
                    <ActionRow
                        actions={[
                            { icon: 'ph-heart', activeIcon: 'ph-fill-heart', active: liked, label: liked ? 'Remove from library' : 'Add to library', onTap: toggleLike },
                            { icon: 'ph-download-simple', label: 'Download', onTap: download },
                            { icon: 'ph-dots-three', label: 'More', onTap: (event) => void openEntityMenu(event.object as never, shown, { liked }) }
                        ]}
                        disabled={!tracks.length}
                        margin="20 20 8"
                        onPlay={() => play(false)}
                        onShuffle={() => play(true)} />
                </stacklayout>
            {/snippet}
            {#snippet template_disc({ item })}
                {#if item.type === 'disc'}
                    <label class="mpSectionLabel" text={`DISC ${item.disc}`} />
                {/if}
            {/snippet}
            {#snippet template_track({ item })}
                {#if item.type === 'track'}
                    <TrackRow
                        number={item.number}
                        onLongPress={(event) => void openEntityMenu(event.object as never, item.track)}
                        onMore={(event) => void openEntityMenu(event.object as never, item.track)}
                        onTap={() => playTracks(tracks, item.index, { kind: 'album', title: shown.title })}
                        playing={isSameTrack(item.track, $playerState.track)}
                        segment={item.segment}
                        sourceCode={item.code}
                        subtitle={item.track.artists.map((artist) => artist.name).join(', ')}
                        track={item.track} />
                {/if}
            {/snippet}
        </CollectionView>
    </uirefreshlayout>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" marginTop={560} onAction={load} text={error} title="Could not load this album" verticalAlignment="top" />
    {:else if !page}
        <Skeleton rows={4} verticalAlignment="bottom" />
    {:else if !tracks.length}
        <EmptyState icon="ph-music-notes-simple" marginTop={560} title="No tracks" verticalAlignment="top" />
    {/if}
    <gridlayout paddingBottom={$pageBottom?.miniPlayer ?? 0} verticalAlignment="bottom"><MiniPlayer /></gridlayout>
</AppScreen>
