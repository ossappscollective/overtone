<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import { onDestroy, onMount } from 'svelte';
    import type { Album, Artist, ArtistPage, Track, Video } from '~/core/model/types';
    import { artworkUrl } from '~/core/model/artwork';
    import { hub, player, playerState, playTracks } from '~/services/app';
    import { favourites } from '~/services/library';
    import { loadArtistVideos } from '~/services/video/videos';
    import { isSameTrack } from './albumRows';
    import AlbumCard from './common/AlbumCard.svelte';
    import AppScreen from './common/AppScreen.svelte';
    import ArtistCircle from './common/ArtistCircle.svelte';
    import ButtonGroup from './common/ButtonGroup.svelte';
    import EmptyState from './common/EmptyState.svelte';
    import { entityMenuItems, openEntityMenu } from './common/entityMenu';
    import Icon from './common/Icon.svelte';
    import { stableId } from './common/listKeys';
    import { listOffset } from './common/heroOffset';
    import { drawUnderPadding, heroListBottom, pageBottom } from './common/pageInsets';
    import { type Segment, segmentOf } from './common/segment';
    import SectionHeader from './common/SectionHeader.svelte';
    import Skeleton from './common/Skeleton.svelte';
    import SourceBadges from './common/SourceBadges.svelte';
    import { showToast } from './common/toast';
    import TrackRow from './common/TrackRow.svelte';
    import { openImage } from './menus/sheets';
    import MiniPlayer from './player/MiniPlayer.svelte';
    import VideoCards from './video/VideoCards.svelte';

    const { artist }: { artist: Artist } = $props();
    const TOP_SONGS = 5;

    type Row =
        | { type: 'hero'; key: string }
        | { type: 'header'; key: string; title: string; onTap?: () => void; actionText?: string }
        | { type: 'track'; key: string; track: Track; number: number; segment: Segment }
        | { type: 'albums'; key: string; items: Album[] }
        | { type: 'artists'; key: string; items: Artist[] }
        | { type: 'videos'; key: string; items: Video[] }
        | { type: 'about'; key: string; text: string };

    let page = $state.raw<ArtistPage | undefined>();
    let videos = $state.raw<Video[]>([]);
    let error = $state<string | undefined>();
    let refreshing = $state(false);
    let following = $state(false);
    let showAllSongs = $state(false);
    let scrollOffset = $state(0);
    const HERO = 372;
    const RAIL_MAX = 12;
    const VIEW_ALL_MIN = 8;
    let controller = new AbortController();

    const shown = $derived(page?.artist ?? artist);
    const topTracks = $derived(page?.topTracks ?? []);
    const hasAbout = $derived(!!page && (!!page.bio || page.similar.length > 0));

    const rows = $derived.by<Row[]>(() => {
        const list: Row[] = [{ type: 'hero', key: 'hero' }];
        if (!page) {
            return list;
        }
        const songs = showAllSongs ? topTracks : topTracks.slice(0, TOP_SONGS);
        if (songs.length) {
            list.push({ type: 'header', key: 'h:top', title: 'Top songs', onTap: topTracks.length > TOP_SONGS ? () => (showAllSongs = !showAllSongs) : undefined, actionText: showAllSongs ? 'Show less' : 'Show all' });
            songs.forEach((track, index) => list.push({ type: 'track', key: `t:${index}:${track.refs[0]?.id}`, track, number: index + 1, segment: segmentOf(index, songs.length) }));
        }
        const rail = (key: string, title: string, items: Album[]) =>
            items.length &&
            list.push({ type: 'header', key: `h:${key}`, title, onTap: items.length > VIEW_ALL_MIN ? () => void openAll(title, items, []) : undefined, actionText: 'View all' }, { type: 'albums', key: `r:${key}`, items: items.slice(0, RAIL_MAX) });
        rail('albums', 'Albums', page.albums.filter((album) => album.type !== 'single' && album.type !== 'ep'));
        rail('singles', 'Singles and EPs', page.albums.filter((album) => album.type === 'single' || album.type === 'ep'));
        rail('appears', 'Appears on', page.appearsOn ?? []);
        if (videos.length) {
            list.push({ type: 'header', key: 'h:videos', title: 'Videos' }, { type: 'videos', key: 'videos', items: videos });
        }
        const similar = page.similar;
        if (similar.length) {
            list.push(
                { type: 'header', key: 'h:similar', title: 'Fans also like', onTap: similar.length > VIEW_ALL_MIN ? () => void openAll('Fans also like', [], similar) : openAbout, actionText: similar.length > VIEW_ALL_MIN ? 'View all' : 'Show all' },
                { type: 'artists', key: 'r:similar', items: similar.slice(0, RAIL_MAX) }
            );
        }
        if (page.bio) {
            list.push({ type: 'header', key: 'h:about', title: 'About' }, { type: 'about', key: 'about', text: page.bio });
        }
        return list;
    });

    async function load() {
        controller.abort();
        controller = new AbortController();
        const { signal } = controller;
        error = undefined;
        try {
            page = await hub.artist(artist, signal);
            following = await favourites.isLiked(page.artist);
            const tidalId = page.artist.refs.find((ref) => ref.source === 'tidal')?.id;
            videos = tidalId ? await loadArtistVideos(tidalId, signal).catch(() => []) : [];
        } catch (caught) {
            if (signal.aborted) {
                return;
            }
            error = caught instanceof Error ? caught.message : String(caught);
        } finally {
            refreshing = false;
        }
    }

    async function play(shuffle: boolean) {
        if (topTracks.length) {
            player.setShuffle(shuffle);
            await playTracks(topTracks, 0, { kind: 'artist', title: shown.name });
        }
    }

    async function radio() {
        const tracks = await hub.radio(shown).catch(() => []);
        if (tracks.length) {
            player.setShuffle(false);
            await playTracks(tracks, 0, { kind: 'artist', title: `${shown.name} radio` });
        } else {
            void showToast('No radio for this artist');
        }
    }

    async function toggleFollow() {
        following = await favourites.toggle(shown);
        void showToast(following ? `Following ${shown.name}` : `Unfollowed ${shown.name}`);
    }

    async function openAbout() {
        if (page) {
            const About = (await import('./ArtistAboutPage.svelte')).default;
            navigate({ page: About, props: { page } });
        }
    }

    async function openAll(title: string, albums: Album[], artists: Artist[]) {
        const SeeAll = (await import('./SeeAllPage.svelte')).default;
        navigate({ page: SeeAll, props: { title, albums, artists } });
    }

    async function openAlbum(album: Album) {
        const AlbumPage = (await import('./AlbumPage.svelte')).default;
        navigate({ page: AlbumPage, props: { album } });
    }

    async function openArtist(item: Artist) {
        const Self = (await import('./ArtistPage.svelte')).default;
        navigate({ page: Self, props: { artist: item } });
    }

    function refresh() {
        refreshing = true;
        return load();
    }

    onDestroy(() => controller.abort());
    onMount(load);

    const selectTemplate = (row: Row) => row.type;
</script>

<AppScreen bottom={false} hero={true} heroHeight={HERO} menu={() => entityMenuItems(shown)} onBack={() => goBack()} rows="*,auto" {scrollOffset} title={shown.name}>
    <uirefreshlayout iosOverflowSafeArea={true} {refreshing} onrefresh={refresh}>
        <CollectionView clipChildren={false} iosOverflowSafeArea={true} onscroll={(event) => (scrollOffset = listOffset(event, HERO))} paddingBottom={$heroListBottom} onloaded={drawUnderPadding} items={rows} itemIdGenerator={(item) => stableId(`artist:${item.key}`)} itemTemplateSelector={selectTemplate}>
            {#snippet template_hero()}
                <stacklayout>
                    <gridlayout height={HERO} ontap={() => void openImage(shown)}>
                        <image decodeWidth={1080} fadeDuration={150} src={artworkUrl(shown.artwork, 800)} stretch="aspectFill" />
                        <gridlayout class="mpHeroScrim" />
                        <stacklayout padding="0 20 12" verticalAlignment="bottom">
                            <label class="mpHeroName" lineBreak="end" maxLines={2} text={shown.name} />
                            <stacklayout orientation="horizontal" ontap={hasAbout ? openAbout : undefined}>
                                <label class="mpHeroMeta" text={page ? `${page.albums.length} releases` : ''} verticalAlignment="middle" />
                                <SourceBadges marginLeft={8} refs={shown.refs} size={16} />
                                {#if hasAbout}
                                    <Icon class="mpHeroGlyph" marginLeft={4} name="ph-caret-right" size={16} verticalAlignment="middle" />
                                {/if}
                            </stacklayout>
                        </stacklayout>
                    </gridlayout>
                    <ButtonGroup
                        buttons={[
                            { icon: 'ph-play', label: 'Play', fill: true, onTap: () => play(false) },
                            { icon: 'ph-shuffle', label: 'Shuffle', onTap: () => play(true) },
                            { icon: 'ph-radio', label: 'Radio', onTap: radio },
                            { icon: following ? 'ph-check' : 'ph-plus', label: following ? 'Following' : 'Follow', fill: following, onTap: toggleFollow }
                        ]}
                        marginTop={4} />
                </stacklayout>
            {/snippet}
            {#snippet template_header({ item })}
                {#if item.type === 'header'}
                    <SectionHeader actionText={item.actionText} onTap={item.onTap} title={item.title} />
                {/if}
            {/snippet}
            {#snippet template_track({ item })}
                {#if item.type === 'track'}
                    <TrackRow
                        number={item.number}
                        onLongPress={(event) => void openEntityMenu(event.object as never, item.track)}
                        onMore={(event) => void openEntityMenu(event.object as never, item.track)}
                        onTap={() => playTracks(topTracks, item.number - 1, { kind: 'artist', title: shown.name })}
                        playing={isSameTrack(item.track, $playerState.track)}
                        segment={item.segment}
                        subtitle={item.track.album?.title}
                        track={item.track} />
                {/if}
            {/snippet}
            {#snippet template_albums({ item })}
                {#if item.type === 'albums'}
                    <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                        <stacklayout orientation="horizontal" padding="0 14">
                            {#each item.items as album (album.refs[0].source + album.refs[0].id)}
                                <AlbumCard {album} onLongPress={(event) => void openEntityMenu(event.object as never, album)} onTap={() => openAlbum(album)} />
                            {/each}
                        </stacklayout>
                    </scrollview>
                {/if}
            {/snippet}
            {#snippet template_artists({ item })}
                {#if item.type === 'artists'}
                    <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                        <stacklayout orientation="horizontal" padding="0 12">
                            {#each item.items as similar (similar.refs[0].source + similar.refs[0].id)}
                                <stacklayout>
                                    <ArtistCircle artist={similar} onTap={() => openArtist(similar)} />
                                    <SourceBadges horizontalAlignment="center" marginTop={4} refs={similar.refs} />
                                </stacklayout>
                            {/each}
                        </stacklayout>
                    </scrollview>
                {/if}
            {/snippet}
            {#snippet template_videos({ item })}
                {#if item.type === 'videos'}
                    <VideoCards videos={item.items} />
                {/if}
            {/snippet}
            {#snippet template_about({ item })}
                {#if item.type === 'about'}
                    <stacklayout padding="0 20 16">
                        <label class="mpBioText" lineBreak="end" maxLines={3} text={item.text} textWrap={true} />
                        <label class="mpReadMore" marginTop={8} ontap={openAbout} text="Read more" />
                    </stacklayout>
                {/if}
            {/snippet}
        </CollectionView>
    </uirefreshlayout>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={load} text={error} title="Could not load this artist" />
    {:else if !page}
        <Skeleton marginTop={HERO + 80} rows={4} verticalAlignment="top" />
    {:else if !topTracks.length && !page.albums.length}
        <EmptyState icon="ph-microphone-stage" marginTop={HERO + 80} title="Nothing to show for this artist" />
    {/if}
    <gridlayout paddingBottom={$pageBottom?.miniPlayer ?? 0} verticalAlignment="bottom"><MiniPlayer /></gridlayout>
</AppScreen>
