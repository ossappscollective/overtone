import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import type { Track } from '../model/types';
import { track } from '../testkit';
import { PlaylistLinkStore } from './playlistLink';
import { type RemotePlaylistPort, exportPlaylist, exportReport, exportSummary, importPlaylist, pullPlaylist, syncPlaylist, syncSummary } from './playlistLinkSync';
import { PlaylistStore } from './PlaylistStore';

const idOf = (item: Track) => item.refs.find((ref) => ref.source === 'tidal')?.id ?? '';

function fakeTidal(catalog: Track[] = [], lists: Record<string, Track[]> = {}) {
    const calls: string[] = [];
    const remote = new Map(Object.entries(lists).map(([id, tracks]) => [id, [...tracks]]));
    const port: RemotePlaylistPort = {
        source: 'tidal',
        async create(title) {
            calls.push(`create ${title}`);
            remote.set('remote-1', []);
            return 'remote-1';
        },
        async tracks(id) {
            return [...(remote.get(id) ?? [])];
        },
        async add(id, tracks) {
            calls.push(`add ${tracks.map((item) => item.title).join(',')}`);
            const list = remote.get(id) ?? [];
            for (const item of tracks) {
                if (list.some((held) => idOf(held) === idOf(item))) {
                    throw new Error('duplicate');
                }
                list.push(item);
            }
        },
        async removeAt(id, index) {
            calls.push(`remove ${index}`);
            remote.get(id)?.splice(index, 1);
        },
        async move(id, from, to) {
            calls.push(`move ${from}>${to}`);
            const list = remote.get(id) ?? [];
            list.splice(to, 0, ...list.splice(from, 1));
        },
        async search(query) {
            calls.push(`search ${query}`);
            return catalog;
        }
    };
    return { port, calls, remote };
}

async function setup(fake = fakeTidal()) {
    const db = createNodeSqlitePort();
    await migrate(db);
    let counter = 0;
    const playlists = new PlaylistStore(db, Date.now, () => `p${++counter}`);
    const links = new PlaylistLinkStore(db);
    return { ...fake, playlists, links, deps: { port: fake.port, links, playlists } };
}

const titles = async (store: PlaylistStore, id: string) => (await store.entries(id)).map((entry) => entry.track.title);

describe('exportPlaylist', () => {
    it('creates the Tidal playlist, adds the matches in order, lists what it skipped, and remembers the link', async () => {
        const known = track('tidal', 'Known', 'A');
        const viaIsrc = track('youtube', 'By isrc', 'B', { isrc: 'GBAAA1100001' });
        const missing = track('local', 'Missing', 'C');
        const found = track('tidal', 'By isrc', 'B', { isrc: 'GBAAA1100001' });
        const ctx = await setup(fakeTidal([found]));
        const { id } = await ctx.playlists.create({ name: 'Night drive' });
        await ctx.playlists.add(id, [known, viaIsrc, missing]);

        const result = await exportPlaylist(ctx.deps, id, { batchSize: 1 });

        expect(result).toMatchObject({ remoteId: 'remote-1', created: true, added: 2, alreadyThere: 0, removed: 0 });
        expect(result.skipped).toEqual([{ track: missing, reason: 'not-on-source' }]);
        expect(ctx.calls.filter((call) => !call.startsWith('search'))).toEqual(['create Night drive', 'add Known', 'add By isrc']);
        expect((await ctx.links.get(id, 'tidal'))?.remoteId).toBe('remote-1');
        expect((await ctx.links.get(id, 'tidal'))?.lastSyncedAt).toBeDefined();
        expect(exportSummary(result)).toBe('2 added, 1 skipped');
    });

    it('is a diff the second time: adds the new song, never removes what was added elsewhere, searches nothing it already sent', async () => {
        const first = track('tidal', 'First', 'A');
        const elsewhere = track('tidal', 'Added on Tidal', 'Z');
        const second = track('tidal', 'Second', 'A');
        const ctx = await setup();
        const { id } = await ctx.playlists.create({ name: 'Mix' });
        await ctx.playlists.add(id, [first]);
        await exportPlaylist(ctx.deps, id);
        ctx.remote.get('remote-1')?.push(elsewhere);
        await ctx.playlists.add(id, [second]);
        ctx.calls.length = 0;

        const result = await exportPlaylist(ctx.deps, id);

        expect(result).toMatchObject({ created: false, added: 1, alreadyThere: 1, removed: 0 });
        expect(ctx.calls).toEqual(['add Second']);
        expect(ctx.remote.get('remote-1')?.map((item) => item.title)).toEqual(['First', 'Added on Tidal', 'Second']);
    });

    it('does not search for a song the remote playlist already holds under another source ref', async () => {
        const remoteCopy = track('tidal', 'Song', 'Artist', { isrc: 'GBAAA1100001' });
        const ctx = await setup(fakeTidal([], { 'remote-1': [remoteCopy] }));
        const { id } = await ctx.playlists.create({ name: 'Mix' });
        await ctx.playlists.add(id, [track('youtube', 'Song', 'Artist', { isrc: 'GBAAA1100001' })]);
        await ctx.links.set({ playlistId: id, source: 'tidal', remoteId: 'remote-1' });
        const result = await exportPlaylist(ctx.deps, id);
        expect(result).toMatchObject({ added: 0, alreadyThere: 1 });
        expect(ctx.calls).toEqual([]);
    });

    it('adds a song held twice locally once', async () => {
        const song = track('tidal', 'Twice', 'A');
        const ctx = await setup();
        const { id } = await ctx.playlists.create({ name: 'Dupes' });
        await ctx.playlists.add(id, [song, song], { allowDuplicates: true });
        expect(await exportPlaylist(ctx.deps, id)).toMatchObject({ added: 1 });
    });

    it('mirror exactly removes the songs only the remote holds and rewrites the order', async () => {
        const [first, second, third] = [track('tidal', 'First', 'A'), track('tidal', 'Second', 'A'), track('tidal', 'Third', 'A')];
        const stranger = track('tidal', 'Stranger', 'Z');
        const ctx = await setup(fakeTidal([], { 'remote-1': [third, stranger, first] }));
        const { id } = await ctx.playlists.create({ name: 'Mirror' });
        await ctx.playlists.add(id, [first, second, third]);
        await ctx.links.set({ playlistId: id, source: 'tidal', remoteId: 'remote-1' });

        const result = await exportPlaylist(ctx.deps, id, { mirror: true });

        expect(result).toMatchObject({ added: 1, removed: 1 });
        expect(ctx.remote.get('remote-1')?.map((item) => item.title)).toEqual(['First', 'Second', 'Third']);
    });

    it('reports progress per song', async () => {
        const ctx = await setup(fakeTidal([]));
        const { id } = await ctx.playlists.create({ name: 'P' });
        await ctx.playlists.add(id, [track('local', 'A', 'X'), track('local', 'B', 'X')]);
        const seen: number[] = [];
        await exportPlaylist(ctx.deps, id, { onProgress: (done) => seen.push(done) });
        expect(seen).toEqual([1, 2]);
    });
});

describe('a remote playlist that was deleted', () => {
    const gone = new Error('404');

    async function linkedToMissing() {
        const ctx = await setup();
        ctx.port.tracks = async () => {
            throw gone;
        };
        ctx.port.isMissing = (error) => error === gone;
        const { id } = await ctx.playlists.create({ name: 'Orphan' });
        await ctx.playlists.add(id, [track('tidal', 'Song', 'A')]);
        await ctx.links.set({ playlistId: id, source: 'tidal', remoteId: 'deleted' });
        return { ...ctx, id };
    }

    it('is replaced by a new one on export', async () => {
        const ctx = await linkedToMissing();
        ctx.port.tracks = async (id) => (id === 'deleted' ? Promise.reject(gone) : []);
        const result = await exportPlaylist(ctx.deps, ctx.id);
        expect(result).toMatchObject({ created: true, remoteId: 'remote-1', added: 1 });
        expect((await ctx.links.get(ctx.id, 'tidal'))?.remoteId).toBe('remote-1');
    });

    it('drops the link on pull and says so', async () => {
        const ctx = await linkedToMissing();
        await expect(pullPlaylist(ctx.deps, ctx.id)).rejects.toThrow(/no longer exists/);
        expect(await ctx.links.get(ctx.id, 'tidal')).toBeUndefined();
    });
});

describe('pullPlaylist and syncPlaylist', () => {
    it('adds what the remote playlist gained, not what the local one has under another ref', async () => {
        const mine = track('youtube', 'Mine', 'A', { isrc: 'GBAAA1100001' });
        const mineOnTidal = track('tidal', 'Mine', 'A', { isrc: 'GBAAA1100001' });
        const gained = track('tidal', 'Gained', 'B');
        const ctx = await setup(fakeTidal([], { 'remote-1': [mineOnTidal, gained] }));
        const { id } = await ctx.playlists.create({ name: 'Linked' });
        await ctx.playlists.add(id, [mine]);
        await ctx.links.set({ playlistId: id, source: 'tidal', remoteId: 'remote-1' });

        expect(await pullPlaylist(ctx.deps, id)).toEqual({ added: 1 });
        expect(await titles(ctx.playlists, id)).toEqual(['Mine', 'Gained']);
        expect((await ctx.links.get(id, 'tidal'))?.lastSyncedAt).toBeDefined();
    });

    it('sync pulls then pushes, in one pass', async () => {
        const gained = track('tidal', 'Gained', 'B');
        const local = track('tidal', 'Local only', 'A');
        const ctx = await setup(fakeTidal([], { 'remote-1': [gained] }));
        const { id } = await ctx.playlists.create({ name: 'Both' });
        await ctx.playlists.add(id, [local]);
        await ctx.links.set({ playlistId: id, source: 'tidal', remoteId: 'remote-1' });

        const { pulled, pushed } = await syncPlaylist(ctx.deps, id);

        expect(pulled.added).toBe(1);
        expect(pushed).toMatchObject({ added: 1, removed: 0 });
        expect(await titles(ctx.playlists, id)).toEqual(['Local only', 'Gained']);
        expect(ctx.remote.get('remote-1')?.map((item) => item.title)).toEqual(['Gained', 'Local only']);
    });

    it('refuses a playlist with no link', async () => {
        const ctx = await setup();
        const { id } = await ctx.playlists.create({ name: 'Plain' });
        await expect(pullPlaylist(ctx.deps, id)).rejects.toThrow(/not linked/i);
    });
});

describe('importPlaylist', () => {
    const remote = (tracks: Track[]) => ({ source: 'tidal' as const, remoteId: 'uuid-9', title: 'From Tidal', description: 'desc', owner: 'Someone', tracks });

    it('makes a local copy with every ref, duplicates included, and links it when asked', async () => {
        const song = track('tidal', 'One', 'A');
        const ctx = await setup();
        const result = await importPlaylist(ctx.deps, remote([song, song, track('tidal', 'Two', 'B')]), { link: true });
        expect(result.added).toBe(3);
        expect(await titles(ctx.playlists, result.playlistId)).toEqual(['One', 'One', 'Two']);
        expect(await ctx.playlists.get(result.playlistId)).toMatchObject({ name: 'From Tidal', description: 'desc' });
        expect(await ctx.links.get(result.playlistId, 'tidal')).toMatchObject({ remoteId: 'uuid-9' });
    });

    it('leaves the copy unlinked without link', async () => {
        const ctx = await setup();
        const result = await importPlaylist(ctx.deps, remote([track('tidal', 'One', 'A')]), { link: false });
        expect(await ctx.links.get(result.playlistId, 'tidal')).toBeUndefined();
    });
});

describe('exportSummary', () => {
    it('says what was added and skipped, and stays quiet about nothing skipped', () => {
        expect(exportSummary({ added: 0, skipped: [] })).toBe('0 added, 0 skipped');
        expect(exportSummary({ added: 1, skipped: [] })).toBe('1 added, 0 skipped');
    });
});

describe('syncSummary', () => {
    const pushed = (added: number, skipped = 0) => ({ remoteId: 'r', created: false, added, alreadyThere: 0, removed: 0, skipped: Array.from({ length: skipped }, () => ({ track: track('local', 'x', 'y'), reason: 'not-on-source' as const })) });

    it('names each direction that moved, and the skipped ones', () => {
        expect(syncSummary({ pulled: { added: 2 }, pushed: pushed(1, 1) })).toBe('2 added here, 1 added to Tidal, 1 skipped');
        expect(syncSummary({ pulled: { added: 0 }, pushed: pushed(3) })).toBe('3 added to Tidal');
    });

    it('says when nothing changed', () => {
        expect(syncSummary({ pulled: { added: 0 }, pushed: pushed(0) })).toBe('Already in sync');
    });
});

describe('exportReport', () => {
    const result = { remoteId: 'r', created: true, added: 2, alreadyThere: 1, removed: 3, skipped: [{ track: track('local', 'Gone', 'Band'), reason: 'not-on-source' as const }, { track: track('local', 'Twin', 'Band'), reason: 'ambiguous' as const }] };

    it('names the playlist, the one line, the extra counts and each skipped song with its reason', () => {
        const report = exportReport('Night drive', result);
        expect(report).toMatchObject({ title: 'Exported to Tidal', name: 'Night drive', summary: '2 added, 2 skipped', details: '1 already there · 3 removed' });
        expect(report.skipped.map((row) => [row.title, row.subtitle])).toEqual([
            ['Gone', 'Band · Not on Tidal'],
            ['Twin', 'Band · Several matches']
        ]);
    });

    it('says updated for a playlist that existed', () => {
        expect(exportReport('P', { ...result, created: false, alreadyThere: 0, removed: 0 })).toMatchObject({ title: 'Updated on Tidal', details: '' });
    });
});
