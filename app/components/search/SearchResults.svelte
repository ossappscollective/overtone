<script lang="ts">
    import { ARTWORK_RADIUS, isAndroid, isIOS } from '~/utils/platform';
    import type { Entity, Track } from '~/core/model/types';
    import type { UnifiedSearchResults } from '~/core/unify/fusion';
    import AlbumCard from '../common/AlbumCard.svelte';
    import ArtistCircle from '../common/ArtistCircle.svelte';
    import Artwork from '../common/Artwork.svelte';
    import Button from '../common/Button.svelte';
    import { openEntityMenu } from '../common/entityMenu';
    import MixCard from '../common/MixCard.svelte';
    import RowGroup from '../common/RowGroup.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import SourceBadges from '../common/SourceBadges.svelte';
    import TrackRow from '../common/TrackRow.svelte';
    import VideoSearchSection from '../video/VideoSearchSection.svelte';

    interface Props {
        results: UnifiedSearchResults;
        onOpen: (entity: Entity) => void;
        onPlayTop: (entity: Entity, shuffle: boolean) => void;
        onShowAllSongs: () => void;
        /** The search text: Tidal videos are searched on their own. */
        term?: string;
    }
    const { onOpen, onPlayTop, onShowAllSongs, results, term = '' }: Props = $props();

    const SONGS_SHOWN = 5;
    const top = $derived(results.top);
    const topTitle = $derived(top ? (top.kind === 'artist' ? top.name : top.title) : '');
    const topKind = $derived(top ? (top.kind === 'artist' ? 'Artist' : top.kind === 'album' ? 'Album' : 'Song') : '');
    const topSub = $derived(top && top.kind !== 'artist' ? top.artists.map((artist) => artist.name).join(', ') : '');
    const songs = $derived(results.tracks.slice(0, SONGS_SHOWN));
</script>

<stacklayout>
    {#if top}
        <gridlayout class="mpTopCard" accessibilityLabel={`Top result: ${topTitle}, ${topKind}`} accessible={true} columns="auto,*" ontap={() => onOpen(top)}>
            <Artwork class={top.kind === 'artist' && isAndroid ? 'mpCookieArtist' : ''} artwork={top.artwork} radius={top.kind === 'artist' ? (isAndroid ? 0 : undefined) : ARTWORK_RADIUS.card} round={top.kind === 'artist' && isIOS} size={84} />
            <stacklayout col={1} marginLeft={16} verticalAlignment="middle">
                <label class="mpTopName" lineBreak="end" maxLines={2} text={topTitle} />
                <stacklayout marginTop={4} orientation="horizontal">
                    <SourceBadges marginRight={6} refs={top.refs} size={16} />
                    <label class="mpTopKind" text={topSub ? `${topKind} · ${topSub}` : topKind} verticalAlignment="middle" />
                </stacklayout>
                <gridlayout columns="auto,auto" marginTop={10}>
                    <Button compact={true} icon="ph-fill-play" onTap={() => onPlayTop(top, false)} text="Play" />
                    <Button col={1} compact={true} icon="ph-shuffle" marginLeft={8} onTap={() => onPlayTop(top, true)} text="Shuffle" variant="tonal" />
                </gridlayout>
            </stacklayout>
        </gridlayout>
    {/if}

    {#if songs.length}
        <SectionHeader onTap={results.tracks.length > SONGS_SHOWN ? onShowAllSongs : undefined} title="Songs" />
        <RowGroup items={songs}>
            {#snippet row(track: Track, segment)}
                <TrackRow onLongPress={(event) => void openEntityMenu(event.object as never, track)} onTap={() => onOpen(track)} {segment} {track} />
            {/snippet}
        </RowGroup>
    {/if}

    {#if results.albums.length}
        <SectionHeader title="Albums" />
        <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
            <stacklayout orientation="horizontal" padding="0 14">
                {#each results.albums.slice(0, 12) as album}
                    <AlbumCard {album} onLongPress={(event) => void openEntityMenu(event.object as never, album)} onTap={() => onOpen(album)} size={112} />
                {/each}
            </stacklayout>
        </scrollview>
    {/if}

    {#if results.artists.length}
        <SectionHeader title="Artists" />
        <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
            <stacklayout orientation="horizontal" padding="0 12">
                {#each results.artists.slice(0, 12) as artist}
                    <ArtistCircle {artist} onTap={() => onOpen(artist)} />
                {/each}
            </stacklayout>
        </scrollview>
    {/if}

    {#if results.playlists.length}
        <SectionHeader title="Playlists" />
        <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
            <stacklayout orientation="horizontal" padding="0 14">
                {#each results.playlists.slice(0, 12) as playlist}
                    <MixCard artwork={playlist.artwork} onTap={() => onOpen(playlist)} size={136} subtitle={playlist.owner} title={playlist.title} />
                {/each}
            </stacklayout>
        </scrollview>
    {/if}

    <VideoSearchSection {term} />
</stacklayout>
