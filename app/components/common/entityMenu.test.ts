import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Album, Artist, Playlist, Track } from '~/core/model/types';

const mocks = vi.hoisted(() => ({
    playNext: vi.fn(),
    append: vi.fn(),
    enqueue: vi.fn(),
    remove: vi.fn(),
    removeFromPlaylist: vi.fn(),
    openAddToPlaylist: vi.fn(),
    openPlayFrom: vi.fn(),
    navigate: vi.fn(),
    closePlayer: vi.fn(),
    order: [] as string[],
    share: vi.fn(),
    showMenu: vi.fn(),
    downloaded: false,
    blockArtist: vi.fn(),
    blockTrack: vi.fn(),
    unblockArtist: vi.fn(),
    unblockTrack: vi.fn(),
    openCredits: vi.fn(),
    openSimilar: vi.fn(),
    openImage: vi.fn(),
    openPlaylist: vi.fn(),
    loadArtistMix: vi.fn(),
    toggleLike: vi.fn(),
    isLiked: vi.fn(),
    showToast: vi.fn(),
    topTracks: [] as Track[]
}));

vi.mock('@nativescript-community/ui-menu', () => ({ showMenu: mocks.showMenu }));
vi.mock('@shared/utils/svelte/ui', () => ({ navigate: mocks.navigate }));
vi.mock('~/services/share', () => ({ share: mocks.share }));
vi.mock('~/services/library', () => ({ playlists: { remove: mocks.removeFromPlaylist }, favourites: { toggle: mocks.toggleLike, isLiked: mocks.isLiked } }));
vi.mock('~/services/tidal/details', () => ({ loadArtistMix: mocks.loadArtistMix }));
vi.mock('../home/openEntity', () => ({ openPlaylist: mocks.openPlaylist }));
vi.mock('~/services/app', () => ({
    hub: {
        album: async () => ({ tracks: [song('From album')] }),
        playlist: async () => ({ tracks: [] }),
        radio: async () => [],
        artist: async () => ({ topTracks: mocks.topTracks, albums: [albumOf('Harbour Lights', '5'), albumOf('Single', '6')], appearsOn: [albumOf('Compilation', '7')] })
    },
    player: { queue: { playNext: mocks.playNext, append: mocks.append } },
    playTracks: vi.fn(),
    downloads: { isDownloaded: () => mocks.downloaded, keyOf: () => 'key', enqueue: mocks.enqueue, remove: mocks.remove }
}));
vi.mock('~/services/tidal/tidalSettings', async () => {
    const { writable } = await import('svelte/store');
    return { blockedContent: writable([]), blockArtist: mocks.blockArtist, blockTrack: mocks.blockTrack, unblockArtist: mocks.unblockArtist, unblockTrack: mocks.unblockTrack };
});
vi.mock('./toast', () => ({ showToast: mocks.showToast }));
vi.mock('../player/playerSheet', () => ({ closePlayer: mocks.closePlayer }));
vi.mock('../ArtistPage.svelte', () => ({ default: {} }));
vi.mock('../AlbumPage.svelte', () => ({ default: {} }));
vi.mock('../menus/sheets', () => ({ openAddToPlaylist: mocks.openAddToPlaylist, openPlayFrom: mocks.openPlayFrom, openCredits: mocks.openCredits, openSimilar: mocks.openSimilar, openImage: mocks.openImage }));

import { get } from 'svelte/store';
import { artistEntry } from '~/core/content/content';
import { blockedContent } from '~/services/tidal/tidalSettings';
import { entityMenuItems, openEntityMenu, runEntityAction } from './entityMenu';

function albumOf(title: string, id: string): Album {
    return { kind: 'album', title, artists: [{ name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] }], refs: [{ source: 'tidal', id }] };
}

function song(title: string): Track {
    return { kind: 'track', title, artists: [{ name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] }], album: { title: 'Harbour Lights', refs: [{ source: 'tidal', id: '5' }] }, durationMs: 1000, refs: [{ source: 'tidal', id: '1' }] };
}
const idsOf = (entity: Parameters<typeof entityMenuItems>[0], context?: Parameters<typeof entityMenuItems>[1]) => entityMenuItems(entity, context).flatMap((item) => (item.separator ? [] : [String(item.id)]));

beforeEach(() => {
    vi.clearAllMocks();
    mocks.downloaded = false;
    mocks.topTracks.splice(0, mocks.topTracks.length, song('Top 1'), song('Top 2'));
    blockedContent.set([]);
    mocks.order.length = 0;
    mocks.closePlayer.mockImplementation(async () => void mocks.order.push('closePlayer'));
    mocks.navigate.mockImplementation(() => void mocks.order.push('navigate'));
});

describe('entityMenuItems', () => {
    it('lists the items of a track in the order of the design', () => {
        expect(idsOf(song('A'))).toEqual(['playNext', 'queue', 'addToPlaylist', 'playFrom', 'goArtist', 'goAlbum', 'credits', 'similar', 'download', 'share', 'blockArtist', 'blockTrack']);
    });

    it('groups them with separators: queue, navigation, details, file, block', () => {
        expect(entityMenuItems(song('A')).filter((item) => item.separator)).toHaveLength(4);
    });

    it('has no credits and no similar songs for a track Tidal does not know', () => {
        const local: Track = { ...song('A'), refs: [{ source: 'local', id: '/music/a.flac' }] };
        expect(idsOf(local)).not.toContain('credits');
        expect(idsOf(local)).not.toContain('similar');
    });

    it('offers the cover when the track has one', () => {
        expect(idsOf({ ...song('A'), artwork: { url: 'https://img/1.jpg' } })).toContain('cover');
        expect(idsOf(song('A'))).not.toContain('cover');
    });

    it('has one "Go to" item per artist when a track has several', () => {
        const track: Track = { ...song('A'), artists: [...song('A').artists, { name: 'Guest', refs: [{ source: 'tidal', id: '10' }] }] };
        const items = entityMenuItems(track).filter((item) => String(item.id).startsWith('goArtist'));
        expect(items.map((item) => [item.id, item.title])).toEqual([
            ['goArtist:0', 'Go to Night Ferry'],
            ['goArtist:1', 'Go to Guest']
        ]);
    });

    it('offers to favourite or unfavourite once the page knows the state', () => {
        expect(idsOf(song('A'))).not.toContain('favourite');
        expect(idsOf(song('A'), { liked: false })).toContain('favourite');
        const items = entityMenuItems(song('A'), { liked: true });
        expect(items.find((item) => item.id === 'favourite')?.title).toBe('Remove from favourites');
    });

    it('offers to take a block back instead of blocking again', () => {
        blockedContent.set([artistEntry(song('A').artists[0])]);
        expect(idsOf(song('A'))).toEqual(['playNext', 'queue', 'addToPlaylist', 'playFrom', 'goArtist', 'goAlbum', 'credits', 'similar', 'download', 'share', 'unblockArtist', 'blockTrack']);
    });

    it('only offers the destructive item inside a playlist of the user', () => {
        expect(idsOf(song('A'))).not.toContain('removeFromPlaylist');
        const items = entityMenuItems(song('A'), { playlist: { id: 'pl-1', position: 3 } });
        const remove = items.find((item) => item.id === 'removeFromPlaylist');
        expect(remove).toMatchObject({ destructive: true, title: 'Remove from playlist' });
        expect(items[items.length - 1]).toBe(remove);
    });

    it('offers to remove a download of a downloaded track', () => {
        mocks.downloaded = true;
        expect(idsOf(song('A'))).toContain('removeDownload');
        expect(idsOf(song('A'))).not.toContain('download');
    });

    it('has no "Play from" and no "Go to album" for an album', () => {
        const album: Album = { kind: 'album', title: 'Harbour Lights', artists: [{ name: 'Night Ferry', refs: [] }], refs: [{ source: 'tidal', id: '5' }] };
        expect(idsOf(album)).toEqual(['playNext', 'queue', 'addToPlaylist', 'goArtist', 'credits', 'download', 'share']);
    });

    it('has radio, the artist mix and all albums to download for an artist', () => {
        const artist: Artist = { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] };
        expect(idsOf(artist)).toEqual(['playNext', 'queue', 'radio', 'artistMix', 'downloadAlbums', 'share', 'blockArtist']);
        expect(idsOf({ ...artist, artwork: { url: 'https://img/9.jpg' } })).toContain('cover');
    });

    it('has no artist mix for an artist Tidal does not know', () => {
        const artist: Artist = { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'local', id: 'x' }] };
        expect(idsOf(artist)).toEqual(['playNext', 'queue', 'radio', 'downloadAlbums', 'share', 'blockArtist']);
    });

    it('offers to add a playlist to a playlist', () => {
        const playlist: Playlist = { kind: 'playlist', title: 'Night drive', refs: [{ source: 'tidal', id: 'abc' }] };
        expect(idsOf(playlist)).toEqual(['playNext', 'queue', 'addToPlaylist', 'download', 'share']);
    });

    it('runs the action of the item that was picked', async () => {
        const items = entityMenuItems(song('A'));
        items.find((item) => item.id === 'playNext')?.onSelect?.(items[0]);
        await vi.waitFor(() => expect(mocks.playNext).toHaveBeenCalledOnce());
    });
});

describe('runEntityAction', () => {
    it('appends the tracks of an album to the queue', async () => {
        await runEntityAction('queue', { kind: 'album', title: 'X', artists: [], refs: [{ source: 'tidal', id: '1' }] });
        expect(mocks.append).toHaveBeenCalledWith([expect.objectContaining({ title: 'From album' })]);
    });

    it('plays the top songs of an artist next and appends them to the queue', async () => {
        const artist: Artist = { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] };
        await runEntityAction('playNext', artist);
        await runEntityAction('queue', artist);
        const top = [expect.objectContaining({ title: 'Top 1' }), expect.objectContaining({ title: 'Top 2' })];
        expect(mocks.playNext).toHaveBeenCalledWith(top);
        expect(mocks.append).toHaveBeenCalledWith(top);
    });

    it('queues nothing and says so when the artist has no songs', async () => {
        mocks.topTracks.length = 0;
        await runEntityAction('queue', { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] });
        expect(mocks.append).not.toHaveBeenCalled();
        expect(mocks.showToast).toHaveBeenCalledWith('Nothing to add');
    });

    it('opens the Add to playlist sheet with the tracks', async () => {
        const track = song('A');
        await runEntityAction('addToPlaylist', track);
        expect(mocks.openAddToPlaylist).toHaveBeenCalledWith([track]);
    });

    it('opens Play from for a track', async () => {
        const track = song('A');
        await runEntityAction('playFrom', track);
        expect(mocks.openPlayFrom).toHaveBeenCalledWith(track);
    });

    it('removes the row of a playlist and tells the page to reload', async () => {
        const onRemoved = vi.fn();
        await runEntityAction('removeFromPlaylist', song('A'), { playlist: { id: 'pl-1', position: 3, onRemoved } });
        expect(mocks.removeFromPlaylist).toHaveBeenCalledWith('pl-1', [3]);
        expect(onRemoved).toHaveBeenCalledOnce();
    });

    it('uses the remover of a playlist a source owns instead of the local store', async () => {
        const onRemoved = vi.fn();
        const remove = vi.fn(async () => undefined);
        mocks.removeFromPlaylist.mockClear();
        await runEntityAction('removeFromPlaylist', song('A'), { playlist: { id: 'tidal-1', position: 2, onRemoved, remove } });
        expect(remove).toHaveBeenCalledOnce();
        expect(mocks.removeFromPlaylist).not.toHaveBeenCalled();
        expect(onRemoved).toHaveBeenCalledOnce();
    });

    it('blocks the artist of a track and the track itself', async () => {
        const track = song('A');
        await runEntityAction('blockArtist', track);
        await runEntityAction('blockTrack', track);
        expect(mocks.blockArtist).toHaveBeenCalledWith(track.artists[0]);
        expect(mocks.blockTrack).toHaveBeenCalledWith(track);
    });

    it('blocks the artist of an artist page, and takes the block back', async () => {
        const artist: Artist = { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] };
        await runEntityAction('blockArtist', artist);
        await runEntityAction('unblockArtist', artist);
        expect(mocks.blockArtist).toHaveBeenCalledWith({ name: 'Night Ferry', refs: artist.refs });
        expect(mocks.unblockArtist).toHaveBeenCalledWith({ name: 'Night Ferry', refs: artist.refs });
        expect(get(blockedContent)).toEqual([]);
    });

    it('shares the text of the entity', async () => {
        await runEntityAction('share', song('A'));
        expect(mocks.share).toHaveBeenCalledWith('A · Night Ferry\nhttps://tidal.com/browse/track/1');
    });

    it('opens the page of the artist that was picked', async () => {
        const track: Track = { ...song('A'), artists: [...song('A').artists, { name: 'Guest', refs: [{ source: 'tidal', id: '10' }] }] };
        await runEntityAction('goArtist:1', track);
        expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ props: { artist: expect.objectContaining({ name: 'Guest' }) } }));
    });

    it('opens the credits of a track or an album over the page, after the player closed', async () => {
        const track = song('A');
        mocks.openCredits.mockImplementation(async () => void mocks.order.push('credits'));
        await runEntityAction('credits', track);
        expect(mocks.order).toEqual(['closePlayer', 'credits']);
        expect(mocks.openCredits).toHaveBeenCalledWith(track);
    });

    it('opens the similar songs and the cover of the entity', async () => {
        const track = { ...song('A'), artwork: { url: 'https://img/1.jpg' } };
        await runEntityAction('similar', track);
        await runEntityAction('cover', track);
        expect(mocks.openSimilar).toHaveBeenCalledWith(track);
        expect(mocks.openImage).toHaveBeenCalledWith(track);
    });

    it('opens the artist mix as a playlist', async () => {
        const mix: Playlist = { kind: 'playlist', title: 'Artist mix', refs: [{ source: 'tidal', id: 'mix:abc' }] };
        mocks.loadArtistMix.mockResolvedValue(mix);
        await runEntityAction('artistMix', { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] });
        expect(mocks.openPlaylist).toHaveBeenCalledWith(mix);
    });

    it('does not open anything when the artist has no mix', async () => {
        mocks.loadArtistMix.mockResolvedValue(undefined);
        await runEntityAction('artistMix', { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] });
        expect(mocks.openPlaylist).not.toHaveBeenCalled();
    });

    it('downloads the albums and singles of an artist, not what it only appears on', async () => {
        await runEntityAction('downloadAlbums', { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] });
        expect(mocks.enqueue).toHaveBeenCalledOnce();
        expect(mocks.enqueue.mock.calls[0][0]).toHaveLength(2);
    });

    it('toggles the favourite of the entity', async () => {
        const track = song('A');
        await runEntityAction('favourite', track);
        expect(mocks.toggleLike).toHaveBeenCalledWith(track);
    });

    it('closes the full-screen player before it opens an artist or an album page', async () => {
        await runEntityAction('goArtist', song('A'));
        await runEntityAction('goAlbum', song('A'));
        expect(mocks.order).toEqual(['closePlayer', 'navigate', 'closePlayer', 'navigate']);
    });
});

describe('openEntityMenu', () => {
    it('asks whether a track is a favourite so the menu can say which', async () => {
        mocks.isLiked.mockResolvedValue(true);
        await openEntityMenu({} as never, song('A'));
        const items = mocks.showMenu.mock.calls[0][0].items;
        expect(items.find((item: { id?: string }) => item.id === 'favourite')?.title).toBe('Remove from favourites');
    });

    it('still opens the menu when the favourite state cannot be read', async () => {
        mocks.isLiked.mockRejectedValue(new Error('db'));
        await openEntityMenu({} as never, song('A'));
        const items = mocks.showMenu.mock.calls[0][0].items;
        expect(items.map((item: { id?: string }) => item.id)).not.toContain('favourite');
        expect(items.length).toBeGreaterThan(3);
    });
});
