import { beforeEach, describe, expect, it, vi } from 'vitest';
import { migrate } from '~/core/db/migrations';
import { createNodeSqlitePort } from '~/core/db/nodeSqlitePort';
import { LocalLibraryStore } from '~/sources/local/LocalLibraryStore';
import type { ScannedFile } from '~/sources/local/types';
import type { EnumerateOptions } from './LocalDevice';

const mocks = vi.hoisted(() => ({ store: undefined as unknown, device: undefined as unknown, folder: undefined as unknown }));

vi.mock('./store', () => ({ localStore: new Proxy({}, { get: (_target, key) => (mocks.store as Record<string, unknown>)[key as string] }) }));
vi.mock('./LocalDevice', () => ({
    DEVICE_LIBRARY_LABEL: 'This device',
    artworkDirectory: () => '/covers',
    folderLabel: (folder: string) => folder,
    enumerateDeviceAudio: (options: EnumerateOptions) => (mocks.device as (options: EnumerateOptions) => Promise<unknown>)(options),
    enumerateFolder: (folder: string, options: EnumerateOptions) => (mocks.folder as (folder: string, options: EnumerateOptions) => Promise<unknown>)(folder, options)
}));

const { runScanJob } = await import('./scanJob');

function file(path: string): ScannedFile {
    return { path, title: path, artist: 'Band', album: 'Album', durationMs: 1000, sizeBytes: 1, mtimeMs: 1 };
}

beforeEach(async () => {
    const port = createNodeSqlitePort();
    await migrate(port);
    mocks.store = new LocalLibraryStore(port);
});

describe('runScanJob', () => {
    it('scans the device then the folders, counts what was saved and reports progress', async () => {
        mocks.device = async (options: EnumerateOptions) => {
            options.report(2);
            await options.emit([file('content://1'), file('content://2')]);
            return { seen: new Set(['content://1', 'content://2']), prefix: '' };
        };
        mocks.folder = async (folder: string, options: EnumerateOptions) => {
            options.report(1);
            await options.emit([file(`${folder}/a.mp3`)]);
            return { seen: new Set([`${folder}/a.mp3`]), prefix: folder };
        };
        const published: { visited: number; label?: string }[] = [];
        const result = await runScanJob({ device: true, folders: ['/music'] }, (state) => published.push({ visited: state.visited, label: state.label }));
        expect(result).toMatchObject({ status: 'done', added: 3, updated: 0, removed: 0, visited: 3 });
        expect(published.map((state) => state.label)).toContain('/music');
        expect(Math.max(...published.map((state) => state.visited))).toBe(3);
    });

    it('removes what a folder no longer has, only under that folder', async () => {
        mocks.device = async () => ({ seen: new Set<string>(), prefix: '' });
        let present = ['/music/a.mp3', '/music/b.mp3'];
        mocks.folder = async (folder: string, options: EnumerateOptions) => {
            await options.emit(present.map(file));
            return { seen: new Set(present), prefix: folder };
        };
        await runScanJob({ device: false, folders: ['/music'] }, () => undefined);
        present = ['/music/a.mp3'];
        const second = await runScanJob({ device: false, folders: ['/music'] }, () => undefined);
        expect(second.removed).toBe(1);
        expect((await (mocks.store as LocalLibraryStore).tracks()).map((track) => track.title)).toEqual(['/music/a.mp3']);
    });

    it('fails with a hint when there is nothing to scan', async () => {
        const result = await runScanJob({ device: false, folders: [] }, () => undefined);
        expect(result.status).toBe('error');
        expect(result.error).toMatch(/pick a folder/);
    });

    it('turns an enumeration failure into an error state instead of throwing', async () => {
        mocks.folder = async () => {
            throw new Error('permission revoked');
        };
        const result = await runScanJob({ device: false, folders: ['/music'] }, () => undefined);
        expect(result).toMatchObject({ status: 'error', error: 'permission revoked' });
    });
});
