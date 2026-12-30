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
    unblockTrack: vi.fn()
}));

vi.mock('@nativescript-community/ui-menu', () => ({ showMenu: mocks.showMenu }));
vi.mock('@shared/utils/svelte/ui', () => ({ navigate: mocks.navigate }));
vi.mock('~/services/share', () => ({ share: mocks.share }));
vi.mock('~/services/library', () => ({ playlists: { remove: mocks.removeFromPlaylist } }));
vi.mock('~/services/app', () => ({
    hub: { album: async () => ({ tracks: [song('From album')] }), playlist: async () => ({ tracks: [] }), radio: async () => [] },
    player: { queue: { playNext: mocks.playNext, append: mocks.append } },
    playTracks: vi.fn(),
    downloads: { isDownloaded: () => mocks.downloaded, keyOf: () => 'key', enqueue: mocks.enqueue, remove: mocks.remove }
}));
vi.mock('~/services/tidal/tidalSettings', async () => {
    const { writable } = await import('svelte/store');
    return { blockedContent: writable([]), blockArtist: mocks.blockArtist, blockTrack: mocks.blockTrack, unblockArtist: mocks.unblockArtist, unblockTrack: mocks.unblockTrack };
});
vi.mock('./toast', () => ({ showToast: vi.fn() }));
vi.mock('../player/playerSheet', () => ({ closePlayer: mocks.closePlayer }));
vi.mock('../ArtistPage.svelte', () => ({ default: {} }));
vi.mock('../AlbumPage.svelte', () => ({ default: {} }));
vi.mock('../menus/sheets', () => ({ openAddToPlaylist: mocks.openAddToPlaylist, openPlayFrom: mocks.openPlayFrom }));

import { get } from 'svelte/store';
import { artistEntry } from '~/core/content/content';
import { blockedContent } from '~/services/tidal/tidalSettings';
import { entityMenuItems, runEntityAction } from './entityMenu';

function song(title: string): Track {
    return { kind: 'track', title, artists: [{ name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] }], album: { title: 'Harbour Lights', refs: [{ source: 'tidal', id: '5' }] }, durationMs: 1000, refs: [{ source: 'tidal', id: '1' }] };
}
const idsOf = (entity: Parameters<typeof entityMenuItems>[0], context?: Parameters<typeof entityMenuItems>[1]) => entityMenuItems(entity, context).flatMap((item) => (item.separator ? [] : [String(item.id)]));

beforeEach(() => {
    vi.clearAllMocks();
    mocks.downloaded = false;
    blockedContent.set([]);
    mocks.order.length = 0;
    mocks.closePlayer.mockImplementation(async () => void mocks.order.push('closePlayer'));
    mocks.navigate.mockImplementation(() => void mocks.order.push('navigate'));
});

describe('entityMenuItems', () => {
    it('lists the items of a track in the order of the design', () => {
        expect(idsOf(song('A'))).toEqual(['playNext', 'queue', 'addToPlaylist', 'playFrom', 'goArtist', 'goAlbum', 'download', 'share', 'blockArtist', 'blockTrack']);
    });

    it('groups them with separators: queue, navigation, file, block', () => {
        expect(entityMenuItems(song('A')).filter((item) => item.separator)).toHaveLength(3);
    });

    it('offers to take a block back instead of blocking again', () => {
        blockedContent.set([artistEntry(song('A').artists[0])]);
        expect(idsOf(song('A'))).toEqual(['playNext', 'queue', 'addToPlaylist', 'playFrom', 'goArtist', 'goAlbum', 'download', 'share', 'unblockArtist', 'blockTrack']);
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
        expect(idsOf(album)).toEqual(['playNext', 'queue', 'addToPlaylist', 'goArtist', 'download', 'share']);
    });

    it('has radio and share for an artist and nothing that needs tracks', () => {
        const artist: Artist = { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] };
        expect(idsOf(artist)).toEqual(['radio', 'share', 'blockArtist']);
    });

    it('does not offer to add a playlist to a playlist', () => {
        const playlist: Playlist = { kind: 'playlist', title: 'Night drive', refs: [{ source: 'tidal', id: 'abc' }] };
        expect(idsOf(playlist)).toEqual(['playNext', 'queue', 'download', 'share']);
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

    it('closes the full-screen player before it opens an artist or an album page', async () => {
        await runEntityAction('goArtist', song('A'));
        await runEntityAction('goAlbum', song('A'));
        expect(mocks.order).toEqual(['closePlayer', 'navigate', 'closePlayer', 'navigate']);
    });
});
