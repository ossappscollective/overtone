import { type MenuItem, showMenu } from '@nativescript-community/ui-menu';
import { navigate } from '@shared/utils/svelte/ui';
import type { View } from '@nativescript/core';
import { get } from 'svelte/store';
import { isArtistBlocked, isTrackBlocked } from '~/core/content/content';
import type { Album, Artist, Entity, Track } from '~/core/model/types';
import { downloads, hub, player, playTracks } from '~/services/app';
import { favourites, playlists } from '~/services/library';
import { share } from '~/services/share';
import { loadArtistMix } from '~/services/tidal/details';
import { blockArtist, blockedContent, blockTrack, unblockArtist, unblockTrack } from '~/services/tidal/tidalSettings';
import { isIOS } from '~/utils/platform';
import { openPlaylist } from '../home/openEntity';
import { openAddToPlaylist, openCredits, openImage, openPlayFrom, openSimilar } from '../menus/sheets';
import { closePlayer } from '../player/playerSheet';
import { shareText } from '../menus/shareLink';
import { showToast } from './toast';

export interface EntityMenuContext {
    /** The row is an item of a playlist of the user: adds "Remove from playlist". `onRemoved` reloads the page; `remove` replaces the local store for a playlist a source owns. */
    playlist?: { id: string; position: number; onRemoved?: () => void; remove?: () => Promise<void> };
    /** Whether the entity is a favourite, when the caller knows (`openEntityMenu` looks it up): the menu then offers to change it. */
    liked?: boolean;
}

const MAX_GO_TO_ARTISTS = 4;

async function tracksOf(entity: Entity): Promise<Track[]> {
    switch (entity.kind) {
        case 'track':
            return [entity];
        case 'album':
            return (await hub.album(entity)).tracks;
        case 'playlist':
            return (await hub.playlist(entity)).tracks;
        case 'artist':
            return (await hub.artist(entity)).topTracks;
        default:
            return [];
    }
}

export const artistOf = (entity: Entity): Artist | undefined => {
    const lite = entity.kind === 'track' || entity.kind === 'album' ? entity.artists[0] : undefined;
    return entity.kind === 'artist' ? entity : lite ? { kind: 'artist', name: lite.name, refs: lite.refs, artwork: undefined } : undefined;
};

/** Each artist of a track or an album, as an artist to open. */
export const artistsOf = (entity: Entity): Artist[] =>
    entity.kind === 'artist' ? [entity] : entity.kind === 'track' || entity.kind === 'album' ? entity.artists.slice(0, MAX_GO_TO_ARTISTS).map((lite) => ({ kind: 'artist' as const, name: lite.name, refs: lite.refs, artwork: undefined })) : [];

const hasTidal = (entity: Entity) => entity.refs.some((ref) => ref.source === 'tidal');

export const albumOf = (track: Track): Album | undefined => (track.album ? { kind: 'album', title: track.album.title, artists: track.artists, refs: track.album.refs, upc: track.album.upc, artwork: track.artwork } : undefined);

/** SF Symbols for the iOS menu. The Android menu has no glyphs: its popup takes drawables, not the icon font. */
const ICON: Record<string, string> = {
    playNext: 'text.line.first.and.arrowtriangle.forward',
    queue: 'text.badge.plus',
    addToPlaylist: 'plus',
    playFrom: 'dot.radiowaves.left.and.right',
    radio: 'dot.radiowaves.left.and.right',
    goArtist: 'person',
    goAlbum: 'opticaldisc',
    download: 'arrow.down.circle',
    removeDownload: 'trash',
    share: 'square.and.arrow.up',
    removeFromPlaylist: 'xmark',
    blockArtist: 'nosign',
    unblockArtist: 'checkmark.circle',
    blockTrack: 'nosign',
    unblockTrack: 'checkmark.circle',
    credits: 'list.bullet.rectangle',
    similar: 'sparkles',
    cover: 'photo',
    artistMix: 'music.note.list',
    downloadAlbums: 'arrow.down.circle',
    favourite: 'heart'
};

const TITLE: Record<string, string> = {
    playNext: 'Play next',
    queue: 'Add to queue',
    addToPlaylist: 'Add to playlist',
    playFrom: 'Play from…',
    radio: 'Start radio',
    goArtist: 'Go to artist',
    goAlbum: 'Go to album',
    download: 'Download',
    removeDownload: 'Remove download',
    share: 'Share',
    removeFromPlaylist: 'Remove from playlist',
    blockArtist: 'Block artist',
    unblockArtist: 'Unblock artist',
    blockTrack: 'Block track',
    unblockTrack: 'Unblock track',
    credits: 'Credits',
    similar: 'Similar songs',
    cover: 'Show cover',
    artistMix: 'Artist mix',
    downloadAlbums: 'Download all albums',
    favourite: 'Add to favourites'
};

/** The items of the long press / "..." menu of an entity (docs/design/SCREENS.md, Context menu). Each item runs its own action when picked. */
export function entityMenuItems(entity: Entity, context: EntityMenuContext = {}): MenuItem[] {
    const item = (id: string, extra: Partial<MenuItem> = {}): MenuItem => ({ id, title: TITLE[id.split(':')[0]], icon: isIOS ? `sys://${ICON[id.split(':')[0]]}` : undefined, onSelect: () => void runEntityAction(id, entity, context), ...extra });
    const downloaded = entity.kind === 'track' && downloads.isDownloaded(entity);
    const blocked = get(blockedContent);
    const primaryArtist = artistOf(entity);
    // the player skips what is blocked, whatever the source
    const blocks = [...(primaryArtist ? [item(isArtistBlocked(primaryArtist, blocked) ? 'unblockArtist' : 'blockArtist')] : []), ...(entity.kind === 'track' ? [item(isTrackBlocked(entity, blocked) ? 'unblockTrack' : 'blockTrack')] : [])];
    const groups: MenuItem[][] = [];
    const cover = entity.artwork ? [item('cover', { title: entity.kind === 'artist' ? 'Show picture' : TITLE.cover })] : [];
    if (entity.kind === 'artist') {
        groups.push([item('playNext'), item('queue')], [item('radio'), ...(hasTidal(entity) ? [item('artistMix')] : [])], [item('downloadAlbums'), ...cover, item('share')], blocks);
        return groups.flatMap((group, index) => (index ? [{ separator: true }, ...group] : group));
    }
    const favourite = context.liked === undefined ? [] : [item('favourite', context.liked ? { title: 'Remove from favourites', icon: isIOS ? 'sys://heart.slash' : undefined } : {})];
    groups.push([item('playNext'), item('queue'), item('addToPlaylist'), ...favourite, ...(entity.kind === 'track' ? [item('playFrom')] : [])]);
    const artists = artistsOf(entity);
    const places = [...artists.map((artist, index) => (artists.length > 1 ? item(`goArtist:${index}`, { title: `Go to ${artist.name}` }) : item('goArtist'))), ...(entity.kind === 'track' && entity.album ? [item('goAlbum')] : [])];
    if (places.length) {
        groups.push(places);
    }
    const details = [...(entity.kind !== 'playlist' && hasTidal(entity) ? [item('credits')] : []), ...(entity.kind === 'track' && hasTidal(entity) ? [item('similar')] : []), ...cover];
    if (details.length) {
        groups.push(details);
    }
    groups.push([downloaded ? item('removeDownload', { destructive: true }) : item('download'), item('share')]);
    if (entity.kind === 'track') {
        groups.push(blocks);
    }
    if (context.playlist) {
        groups.push([item('removeFromPlaylist', { destructive: true })]);
    }
    return groups.flatMap((group, index) => (index ? [{ separator: true }, ...group] : group));
}

export async function runEntityAction(action: string | number | undefined, entity: Entity, context: EntityMenuContext = {}): Promise<void> {
    try {
        if (typeof action === 'string' && action.startsWith('goArtist:')) {
            await goTo(artistsOf(entity)[Number(action.slice('goArtist:'.length))]);
            return;
        }
        switch (action) {
            case 'credits':
                await closePlayer();
                await openCredits(entity);
                return;
            case 'similar':
                if (entity.kind === 'track') {
                    await openSimilar(entity);
                }
                return;
            case 'cover':
                await closePlayer();
                await openImage(entity);
                return;
            case 'favourite':
                if (entity.kind !== 'playlist') {
                    const liked = await favourites.toggle(entity);
                    void showToast(liked ? 'Added to favourites' : 'Removed from favourites');
                }
                return;
            case 'artistMix': {
                const mix = await loadArtistMix(entity);
                if (mix) {
                    await closePlayer();
                    await openPlaylist(mix);
                } else {
                    void showToast('No mix for this artist');
                }
                return;
            }
            case 'downloadAlbums':
                await downloadAlbums(entity);
                return;
            case 'removeDownload': {
                const key = entity.kind === 'track' ? downloads.keyOf(entity) : undefined;
                if (key) {
                    await downloads.remove(key);
                }
                return;
            }
            case 'share':
                await share(shareText(entity));
                return;
            case 'removeFromPlaylist':
                if (context.playlist) {
                    await (context.playlist.remove?.() ?? playlists.remove(context.playlist.id, [context.playlist.position]));
                    context.playlist.onRemoved?.();
                    void showToast('Removed from playlist');
                }
                return;
            case 'blockArtist':
            case 'unblockArtist': {
                const artist = artistOf(entity);
                if (artist) {
                    (action === 'blockArtist' ? blockArtist : unblockArtist)({ name: artist.name, refs: artist.refs });
                    void showToast(`${action === 'blockArtist' ? 'Blocked' : 'Unblocked'} ${artist.name}`);
                }
                return;
            }
            case 'blockTrack':
            case 'unblockTrack':
                if (entity.kind === 'track') {
                    (action === 'blockTrack' ? blockTrack : unblockTrack)(entity);
                    void showToast(action === 'blockTrack' ? 'Track blocked' : 'Track unblocked');
                }
                return;
            case 'playFrom':
                if (entity.kind === 'track') {
                    await openPlayFrom(entity);
                }
                return;
            case 'goArtist':
            case 'goAlbum':
                await goTo(action === 'goArtist' ? artistOf(entity) : entity.kind === 'track' ? albumOf(entity) : undefined);
                return;
            case 'radio': {
                const tracks = await hub.radio(entity);
                if (tracks.length) {
                    await playTracks(tracks, 0, { kind: 'mix', title: entity.kind === 'artist' ? `${entity.name} radio` : entity.kind === 'track' ? `${entity.title} radio` : 'Radio' });
                } else {
                    void showToast('No radio for this one');
                }
                return;
            }
        }
        const tracks = await tracksOf(entity);
        if (action === 'download') {
            const { queued } = await downloads.enqueue(tracks);
            void showToast(queued ? `Downloading ${queued} ${queued === 1 ? 'song' : 'songs'}` : 'Already downloaded');
        } else if ((action === 'playNext' || action === 'queue') && !tracks.length) {
            void showToast('Nothing to add');
        } else if (action === 'playNext') {
            player.queue.playNext(tracks);
            void showToast('Playing next');
        } else if (action === 'queue') {
            player.queue.append(tracks);
            void showToast('Added to queue');
        } else if (action === 'addToPlaylist') {
            await openAddToPlaylist(tracks);
        }
    } catch (error) {
        console.error('entity action', action, error);
    }
}

/** Every album and single of an artist, not what they only appear on. */
async function downloadAlbums(entity: Entity): Promise<void> {
    if (entity.kind !== 'artist') {
        return;
    }
    const { albums } = await hub.artist(entity);
    const tracks = (await Promise.all(albums.map(async (album) => (await hub.album(album)).tracks))).flat();
    await downloads.enqueue(tracks);
    void showToast(`Downloading ${tracks.length} songs from ${albums.length} albums`);
}

/** Opens the page of an artist or album. Called from the player, it closes the full-screen sheet first so the page lands under the mini player. */
export async function goTo(target: Artist | Album | undefined): Promise<void> {
    if (!target) {
        return;
    }
    await closePlayer();
    if (target.kind === 'artist') {
        navigate({ page: (await import('../ArtistPage.svelte')).default, props: { artist: target } });
    } else {
        navigate({ page: (await import('../AlbumPage.svelte')).default, props: { album: target } });
    }
}

/** The menu of a long press on `view`. */
export async function openEntityMenu(view: View, entity: Entity, context: EntityMenuContext = {}): Promise<void> {
    const liked = context.liked ?? (entity.kind === 'track' || entity.kind === 'album' ? await favourites.isLiked(entity).catch(() => undefined) : undefined);
    const items = entityMenuItems(entity, { ...context, liked });
    if (items.length) {
        await showMenu({ anchor: view, items });
    }
}
