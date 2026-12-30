import { describe, expect, it } from 'vitest';
import { track as makeTrack } from '../testkit';
import { SqlDownloadStore } from './DownloadStore';
import { MemoryFiles, migratedPort } from './testkit';
import { isInside, relocateDownloads } from './relocate';

async function setup() {
    const port = await migratedPort();
    const store = new SqlDownloadStore(port);
    const files = new MemoryFiles();
    return { port, store, files };
}

async function finish(store: SqlDownloadStore, files: MemoryFiles, id: string, path: string) {
    const track = { ...makeTrack('youtube', `Song ${id}`, 'Band'), refs: [{ source: 'youtube' as const, id }] };
    await store.queue('youtube', id, track);
    files.files.set(path, Uint8Array.from([1, 2, 3]));
    await store.complete('youtube', id, track, { path, bytes: 3, tagsWritten: true, mtimeMs: 1 });
}

describe('relocateDownloads', () => {
    it('moves each file to the same place under the new root and updates both records', async () => {
        const { port, store, files } = await setup();
        await finish(store, files, 'a', '/old/Band/Record/one.m4a');
        await finish(store, files, 'b', '/old/Band/Record/two.m4a');
        const result = await relocateDownloads(await store.list(), '/old', '/new', files, store);
        expect(result).toEqual({ moved: 2, outside: 0, failed: 0 });
        expect([...files.files.keys()].sort()).toEqual(['/new/Band/Record/one.m4a', '/new/Band/Record/two.m4a']);
        expect((await port.all('SELECT path FROM download ORDER BY path')).map((row) => row.path)).toEqual(['/new/Band/Record/one.m4a', '/new/Band/Record/two.m4a']);
        expect((await port.all('SELECT path FROM local_track ORDER BY path')).map((row) => row.path)).toEqual(['/new/Band/Record/one.m4a', '/new/Band/Record/two.m4a']);
    });

    it('records the address the port says the file got', async () => {
        const { port, store, files } = await setup();
        await finish(store, files, 'a', '/old/one.m4a');
        files.redirect = (to) => `content://tree${to}`;
        await relocateDownloads(await store.list(), '/old', '/new', files, store);
        expect(await port.all('SELECT path FROM download')).toEqual([{ path: 'content://tree/new/one.m4a' }]);
    });

    it('leaves a file that cannot move where it is, with its record, and goes on', async () => {
        const { port, store, files } = await setup();
        await finish(store, files, 'a', '/old/one.m4a');
        await finish(store, files, 'b', '/old/two.m4a');
        files.files.delete('/old/one.m4a');
        const result = await relocateDownloads(await store.list(), '/old', '/new', files, store);
        expect(result).toEqual({ moved: 1, outside: 0, failed: 1 });
        expect(await port.all("SELECT path FROM download WHERE source_id = 'a'")).toEqual([{ path: '/old/one.m4a' }]);
    });

    it('does not touch files outside the old root, and reports progress', async () => {
        const { store, files } = await setup();
        await finish(store, files, 'a', '/elsewhere/one.m4a');
        await finish(store, files, 'b', '/old/two.m4a');
        const seen: [number, number][] = [];
        const result = await relocateDownloads(await store.list(), '/old', '/new', files, store, (done, total) => seen.push([done, total]));
        expect(result).toEqual({ moved: 1, outside: 1, failed: 0 });
        expect(files.files.has('/elsewhere/one.m4a')).toBe(true);
        expect(seen).toEqual([[1, 2], [2, 2]]);
    });
});

describe('isInside', () => {
    it('is true below the folder and false for the folder or a sibling that shares its prefix', () => {
        expect(isInside('/old/a.m4a', '/old')).toBe(true);
        expect(isInside('/old/a.m4a', '/old/')).toBe(true);
        expect(isInside('/old', '/old')).toBe(false);
        expect(isInside('/older/a.m4a', '/old')).toBe(false);
    });
});
