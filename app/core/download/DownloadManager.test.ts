import { describe, expect, it, vi } from 'vitest';
import type { Track } from '../model/types';
import { track as makeTrack } from '../testkit';
import { AbortError, StreamError, type StreamContext, type StreamInfo } from '../source';
import { DownloadManager, type DownloadSettings } from './DownloadManager';
import { SqlDownloadStore } from './DownloadStore';
import { DEFAULT_NAMING } from './naming';
import { relocateDownloads } from './relocate';
import { DEFAULT_TEMPLATE } from './template';
import { readIlst } from './mp4';
import { FakeTransfer, MemoryFiles, box, flacFile, m4aFile, migratedPort, playlistHttp, text } from './testkit';

const SETTINGS: DownloadSettings = { template: DEFAULT_TEMPLATE, maxTier: { tidal: 'max', youtube: 'high' }, sourceOrder: ['local', 'tidal', 'youtube'] };

function song(source: 'tidal' | 'youtube', id: string, title: string): Track {
    const base = makeTrack(source, title, 'Band', { album: { title: 'Record', refs: [] }, trackNumber: 1, discNumber: 1, isrc: 'USRC17607839' });
    return { ...base, refs: [{ source, id }] };
}

async function setup(options: { playlists?: Record<string, string>; concurrency?: number; settings?: Partial<DownloadSettings>; cover?: Uint8Array; lyrics?: (track: Track) => void } = {}) {
    const port = await migratedPort();
    const store = new SqlDownloadStore(port);
    const files = new MemoryFiles();
    const transfer = new FakeTransfer(files);
    const resolved: { id: string; context: StreamContext }[] = [];
    const streams = new Map<string, (attempt: number) => StreamInfo>();
    const manager = new DownloadManager(
        {
            store,
            resolveStream: async (ref, context) => {
                resolved.push({ id: ref.id, context });
                const make = streams.get(ref.id);
                if (!make) {
                    throw new StreamError('unavailable', 'no such stream', ref);
                }
                return make(resolved.filter((entry) => entry.id === ref.id).length);
            },
            http: playlistHttp(options.playlists ?? {}),
            transfer,
            files,
            settings: () => ({ ...SETTINGS, ...options.settings }),
            fetchCover: options.cover ? async () => options.cover : undefined,
            fetchLyrics: options.lyrics ? async (track) => options.lyrics?.(track) : undefined
        },
        options.concurrency
    );
    const settled = () => new Promise<void>((resolve) => manager.subscribe((items) => items.every((item) => item.status === 'done' || item.status === 'failed') && items.length && resolve()));
    return { port, store, files, transfer, resolved, streams, manager, settled };
}

describe('DownloadManager', () => {
    it('downloads a YouTube track, tags it, files it in the library and records it as a local copy', async () => {
        const { manager, streams, transfer, files, port, settled, resolved } = await setup();
        transfer.bodies.set('https://yt/audio', m4aFile());
        streams.set('abc', () => ({ url: 'https://yt/audio', kind: 'progressive', mimeType: 'audio/mp4', quality: { codec: 'aac', bitrateKbps: 128 } }));
        const track = song('youtube', 'abc', 'Hello');
        expect(await manager.enqueue([track])).toEqual({ queued: 1, skipped: 0 });
        await settled();

        const [item] = manager.list();
        expect(item).toMatchObject({ status: 'done', progress: 1, path: '/library/Band/Record/1-01 Hello.m4a' });
        expect(resolved[0].context).toMatchObject({ maxTier: 'high', forDownload: true });
        const bytes = files.files.get('/library/Band/Record/1-01 Hello.m4a');
        expect(bytes && readIlst(bytes)).toMatchObject({ '©nam': 'Hello', '©ART': 'Band', '©alb': 'Record', ISRC: 'USRC17607839', trkn: [1, 0] });
        expect([...files.files.keys()]).toEqual(['/library/Band/Record/1-01 Hello.m4a']);

        expect(await port.all('SELECT status, path, codec, tags_written FROM download')).toEqual([{ status: 'done', path: item.path, codec: 'aac', tags_written: 1 }]);
        expect(await port.all('SELECT id, path, origin_source, origin_id, title, artist FROM local_track')).toEqual([{ id: 'dl:youtube:abc', path: item.path, origin_source: 'youtube', origin_id: 'abc', title: 'Hello', artist: 'Band' }]);
        expect(manager.downloadedRef(track)).toEqual({ source: 'local', id: 'dl:youtube:abc', origin: 'youtube' });
        expect(await manager.enqueue([track])).toEqual({ queued: 0, skipped: 1 });
    });

    it('assembles a Tidal HLS rendition into one fMP4 and tags it', async () => {
        const base = 'https://tidal.example/a/';
        const media = '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4,\ns0.mp4\n#EXTINF:4,\ns1.mp4\n#EXT-X-ENDLIST';
        const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS="flac"\nmedia.m3u8';
        const { manager, streams, transfer, files, port, settled } = await setup({ playlists: { [`${base}master.m3u8`]: master, [`${base}media.m3u8`]: media } });
        const whole = m4aFile('INIT');
        const init = whole.slice(0, whole.length - (8 + 4 + 600));
        const segment = (name: string) => Uint8Array.from([...box('moof', text(name)), ...box('mdat', [...text(name), ...new Array(300).fill(1)])]);
        transfer.bodies.set(`${base}init.mp4`, init);
        transfer.bodies.set(`${base}s0.mp4`, segment('S0'));
        transfer.bodies.set(`${base}s1.mp4`, segment('S1'));
        streams.set('77', () => ({ url: `${base}master.m3u8`, kind: 'hls', quality: { tier: 'high' } }));
        await manager.enqueue([song('tidal', '77', 'Flac Song')]);
        await settled();

        const [item] = manager.list();
        expect(item).toMatchObject({ status: 'done', path: '/library/Band/Record/1-01 Flac Song.m4a' });
        const output = files.files.get(item.path as string) as Uint8Array;
        expect(readIlst(output)['©nam']).toBe('Flac Song');
        const tail = output.slice(output.length - segment('S0').length * 2);
        expect(Array.from(tail)).toEqual([...segment('S0'), ...segment('S1')]);
        expect(await port.all('SELECT codec, tier FROM download')).toEqual([{ codec: 'flac', tier: 'high' }]);
        expect(transfer.requested).toEqual([`${base}init.mp4`, `${base}s0.mp4`, `${base}s1.mp4`]);
    });

    it('writes FLAC tags into a progressive FLAC and files it as .flac', async () => {
        const { manager, streams, transfer, files, settled } = await setup();
        transfer.bodies.set('https://tidal/direct', flacFile());
        streams.set('5', () => ({ url: 'https://tidal/direct', kind: 'progressive', quality: { tier: 'high', codec: 'flac' } }));
        await manager.enqueue([song('tidal', '5', 'Plain')]);
        await settled();
        const output = files.files.get('/library/Band/Record/1-01 Plain.flac');
        expect(output && String.fromCharCode(...output.slice(0, 4))).toBe('fLaC');
        expect(output && String.fromCharCode(...output).includes('TITLE=Plain')).toBe(true);
    });

    it('resolves a fresh stream for each attempt: an expired url is replaced', async () => {
        const { manager, streams, transfer, resolved, settled } = await setup();
        transfer.bodies.set('https://yt/fresh', m4aFile());
        streams.set('exp', (attempt) => ({ url: attempt === 1 ? 'https://yt/expired' : 'https://yt/fresh', kind: 'progressive' }));
        await manager.enqueue([song('youtube', 'exp', 'Late')]);
        await settled();
        expect(manager.list()[0].status).toBe('done');
        expect(resolved).toHaveLength(2);
        expect(transfer.requested).toEqual(['https://yt/expired', 'https://yt/fresh']);
    });

    it('fails after three attempts, keeps the row as failed and goes again on retry', async () => {
        const { manager, streams, transfer, store, settled } = await setup();
        streams.set('bad', () => ({ url: 'https://yt/gone', kind: 'progressive' }));
        await manager.enqueue([song('youtube', 'bad', 'Gone')]);
        await settled();
        expect(manager.list()[0]).toMatchObject({ status: 'failed', error: 'Forbidden (HTTP 403)' });
        expect(transfer.requested).toHaveLength(3);
        expect((await store.get('youtube', 'bad'))?.status).toBe('failed');

        transfer.bodies.set('https://yt/gone', m4aFile());
        const done = new Promise<void>((resolve) => manager.subscribe((items) => items[0]?.status === 'done' && resolve()));
        manager.retry('youtube:bad');
        await done;
        expect((await store.get('youtube', 'bad'))?.status).toBe('done');
    });

    it('does not retry a stream the source refuses', async () => {
        const { manager, resolved, settled } = await setup();
        await manager.enqueue([song('youtube', 'nope', 'Nope')]);
        await settled();
        expect(manager.list()[0]).toMatchObject({ status: 'failed', error: 'no such stream' });
        expect(resolved).toHaveLength(1);
    });

    it('cancels a running download: aborted, temp file discarded, no row left', async () => {
        const { manager, streams, transfer, store, port } = await setup();
        let started: () => void = () => undefined;
        const running = new Promise<void>((resolve) => (started = resolve));
        transfer.beforeRequest = (_url, signal) =>
            new Promise<void>((_resolve, reject) => {
                started();
                signal?.addEventListener('abort', () => reject(new AbortError()));
            });
        streams.set('slow', () => ({ url: 'https://yt/slow', kind: 'progressive' }));
        await manager.enqueue([song('youtube', 'slow', 'Slow')]);
        await running;
        manager.cancel('youtube:slow');
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(manager.list()).toEqual([]);
        expect(await store.list()).toEqual([]);
        expect(transfer.discarded).toEqual(['/temp/youtube-slow.part']);
        expect(await port.all('SELECT * FROM local_track')).toEqual([]);
    });

    it('runs at most two downloads at once', async () => {
        const { manager, streams, transfer, settled } = await setup();
        let active = 0;
        let peak = 0;
        transfer.beforeRequest = async () => {
            peak = Math.max(peak, ++active);
            await new Promise((resolve) => setTimeout(resolve, 5));
            active--;
        };
        for (const id of ['a', 'b', 'c', 'd']) {
            transfer.bodies.set(`https://yt/${id}`, m4aFile(id));
            streams.set(id, () => ({ url: `https://yt/${id}`, kind: 'progressive' }));
        }
        await manager.enqueue(['a', 'b', 'c', 'd'].map((id) => song('youtube', id, `T${id}`)));
        await settled();
        expect(peak).toBe(2);
        expect(manager.list().map((item) => item.status)).toEqual(['done', 'done', 'done', 'done']);
    });

    it('fetches the lyrics of a finished download when asked, and a lyrics failure does not fail it', async () => {
        const fetched: string[] = [];
        const keep = await setup({ settings: { saveLyrics: true }, lyrics: (track) => void fetched.push(track.title) });
        keep.transfer.bodies.set('https://yt/a', m4aFile('a'));
        keep.streams.set('a', () => ({ url: 'https://yt/a', kind: 'progressive' }));
        await keep.manager.enqueue([song('youtube', 'a', 'One')]);
        await keep.settled();
        expect(fetched).toEqual(['One']);

        const skip = await setup({ lyrics: (track) => void fetched.push(track.title) });
        skip.transfer.bodies.set('https://yt/b', m4aFile('b'));
        skip.streams.set('b', () => ({ url: 'https://yt/b', kind: 'progressive' }));
        await skip.manager.enqueue([song('youtube', 'b', 'Two')]);
        await skip.settled();
        expect(fetched).toEqual(['One']);

        const broken = await setup({ settings: { saveLyrics: true }, lyrics: () => { throw new Error('offline'); } });
        broken.transfer.bodies.set('https://yt/c', m4aFile('c'));
        broken.streams.set('c', () => ({ url: 'https://yt/c', kind: 'progressive' }));
        await broken.manager.enqueue([song('youtube', 'c', 'Three')]);
        await broken.settled();
        expect(broken.manager.list()[0].status).toBe('done');
    });

    it('tells where a track stands: nothing, queued, running, done or failed', async () => {
        const { manager, streams, transfer, settled } = await setup({ concurrency: 1 });
        const [first, second, broken] = [song('youtube', 'a', 'One'), song('youtube', 'b', 'Two'), song('youtube', 'bad', 'Broken')];
        expect(manager.stateOf(first)).toBeUndefined();
        transfer.bodies.set('https://yt/a', m4aFile('a'));
        transfer.bodies.set('https://yt/b', m4aFile('b'));
        streams.set('a', () => ({ url: 'https://yt/a', kind: 'progressive' }));
        streams.set('b', () => ({ url: 'https://yt/b', kind: 'progressive' }));
        await manager.enqueue([first, second]);
        expect(manager.stateOf(first)).toEqual({ status: 'running', progress: 0 });
        expect(manager.stateOf(second)).toEqual({ status: 'queued' });
        await settled();
        await vi.waitFor(() => expect(manager.stateOf(second)).toEqual({ status: 'done' }));
        expect(manager.stateOf(first)).toEqual({ status: 'done' });

        streams.set('bad', () => ({ url: 'https://yt/gone', kind: 'progressive' }));
        await manager.enqueue([broken]);
        await vi.waitFor(() => expect(manager.stateOf(broken)).toMatchObject({ status: 'failed' }));
    });

    it('picks the queue up after a restart and keeps finished downloads', async () => {
        const first = await setup();
        first.transfer.bodies.set('https://yt/one', m4aFile('one'));
        first.streams.set('one', () => ({ url: 'https://yt/one', kind: 'progressive' }));
        await first.manager.enqueue([song('youtube', 'one', 'One')]);
        await first.settled();
        await first.store.queue('youtube', 'two', song('youtube', 'two', 'Two'));
        await first.store.setProgress('youtube', 'two', { status: 'running' });

        const second = new DownloadManager({ store: first.store, resolveStream: async () => ({ url: 'https://yt/two', kind: 'progressive' }), http: playlistHttp({}), transfer: first.transfer, files: first.files, settings: () => SETTINGS });
        first.transfer.bodies.set('https://yt/two', m4aFile('two'));
        await second.start();
        await new Promise<void>((resolve) => second.subscribe((items) => items.length === 2 && items.every((item) => item.status === 'done') && resolve()));
        expect(second.list().map((item) => item.key)).toEqual(['youtube:one', 'youtube:two']);
    });

    it('removes the file, the download row and the local copy', async () => {
        const { manager, streams, transfer, files, port, settled } = await setup();
        transfer.bodies.set('https://yt/r', m4aFile());
        streams.set('r', () => ({ url: 'https://yt/r', kind: 'progressive' }));
        await manager.enqueue([song('youtube', 'r', 'Remove me')]);
        await settled();
        await manager.remove('youtube:r');
        expect(files.files.size).toBe(0);
        expect(await port.all('SELECT * FROM download')).toEqual([]);
        expect(await port.all('SELECT * FROM local_track')).toEqual([]);
    });

    describe('naming', () => {
        async function download(settings: Partial<DownloadSettings>, tracks: Track[], context?: Parameters<DownloadManager['enqueue']>[1], cover?: Uint8Array) {
            const setupResult = await setup({ settings, cover });
            setupResult.transfer.bodies.set('https://yt/audio', m4aFile());
            for (const track of tracks) {
                setupResult.streams.set(track.refs[0].id, () => ({ url: 'https://yt/audio', kind: 'progressive', mimeType: 'audio/mp4' }));
            }
            await setupResult.manager.enqueue(tracks, context);
            await setupResult.settled();
            return setupResult;
        }

        it('learns the new path of a finished download after its file was moved', async () => {
            const { manager, store, files } = await download({}, [song('youtube', 'a', 'Mover')]);
            expect(manager.list()[0].path).toBe('/library/Band/Record/1-01 Mover.m4a');
            await relocateDownloads(await store.list(), '/library', '/other', files, store);
            await manager.reloadPaths();
            expect(manager.list()[0].path).toBe('/other/Band/Record/1-01 Mover.m4a');
        });

        it('names a playlist download with the playlist template, {playlist} and {index}', async () => {
            const { files } = await download({ naming: DEFAULT_NAMING }, [song('youtube', 'a', 'First'), song('youtube', 'b', 'Second')], { kind: 'playlist', playlist: 'Road trip' });
            expect([...files.files.keys()].sort()).toEqual(['/library/Road trip/01 Band - First.m4a', '/library/Road trip/02 Band - Second.m4a']);
        });

        it('names one song with the single template of the layout', async () => {
            const { files } = await download({ naming: { ...DEFAULT_NAMING, layout: 'flat' } }, [song('youtube', 'a', 'Lonely')]);
            expect([...files.files.keys()]).toEqual(['/library/Band - Lonely.m4a']);
        });

        it('keeps the file a source gave an address of its own: the record holds the real path', async () => {
            const setupResult = await setup();
            setupResult.files.redirect = (to) => `content://tree${to}`;
            setupResult.transfer.bodies.set('https://yt/audio', m4aFile());
            setupResult.streams.set('a', () => ({ url: 'https://yt/audio', kind: 'progressive', mimeType: 'audio/mp4' }));
            await setupResult.manager.enqueue([song('youtube', 'a', 'Moved')]);
            await setupResult.settled();
            expect(setupResult.manager.list()[0].path).toBe('content://tree/library/Band/Record/1-01 Moved.m4a');
            expect(await setupResult.port.all('SELECT path FROM local_track')).toEqual([{ path: 'content://tree/library/Band/Record/1-01 Moved.m4a' }]);
        });

        describe('a file already there that no download owns', () => {
            const stale = Uint8Array.from([1, 2, 3]);
            async function withStale(onExisting: 'rename' | 'overwrite' | 'skip') {
                const setupResult = await setup({ settings: { onExisting } });
                setupResult.files.files.set('/library/Band/Record/1-01 Same.m4a', stale);
                setupResult.transfer.bodies.set('https://yt/audio', m4aFile());
                setupResult.streams.set('a', () => ({ url: 'https://yt/audio', kind: 'progressive', mimeType: 'audio/mp4' }));
                await setupResult.manager.enqueue([song('youtube', 'a', 'Same')]);
                await setupResult.settled();
                return setupResult;
            }

            it('rename keeps it and files the new one next to it', async () => {
                const { files, manager } = await withStale('rename');
                expect(files.files.get('/library/Band/Record/1-01 Same.m4a')).toBe(stale);
                expect(manager.list()[0].path).toBe('/library/Band/Record/1-01 Same [a].m4a');
            });

            it('overwrite replaces it', async () => {
                const { files, manager } = await withStale('overwrite');
                expect(manager.list()[0].path).toBe('/library/Band/Record/1-01 Same.m4a');
                expect(files.files.get('/library/Band/Record/1-01 Same.m4a')).not.toBe(stale);
            });

            it('skip keeps it, drops the download and points the record at it', async () => {
                const { files, manager, port } = await withStale('skip');
                expect(files.files.get('/library/Band/Record/1-01 Same.m4a')).toBe(stale);
                expect([...files.files.keys()]).toEqual(['/library/Band/Record/1-01 Same.m4a']);
                expect(manager.list()[0]).toMatchObject({ status: 'done', path: '/library/Band/Record/1-01 Same.m4a' });
                expect(await port.all('SELECT path FROM local_track')).toEqual([{ path: '/library/Band/Record/1-01 Same.m4a' }]);
            });
        });

        it('never overwrites the file of another download, whatever the policy says', async () => {
            const first = song('youtube', 'a', 'Twin');
            const second = song('youtube', 'b', 'Twin');
            const { files, manager } = await download({ onExisting: 'overwrite' }, [first, second]);
            expect(manager.list().map((item) => item.status)).toEqual(['done', 'done']);
            expect(files.files.size).toBe(2);
        });

        it('writes cover.jpg once per folder when asked, and not otherwise', async () => {
            const cover = Uint8Array.from([9, 9, 9]);
            const withCover = await download({ writeCover: true }, [song('youtube', 'a', 'One'), song('youtube', 'b', 'Two')], undefined, cover);
            expect(withCover.files.files.get('/library/Band/Record/cover.jpg')).toBe(cover);
            const without = await download({}, [song('youtube', 'a', 'One')], undefined, cover);
            expect(without.files.files.has('/library/Band/Record/cover.jpg')).toBe(false);
        });
    });
});

describe('DownloadManager reasons', () => {
    async function finished(options: Parameters<typeof setup>[0] = {}, ids = ['a']) {
        const kit = await setup(options);
        for (const id of ids) {
            kit.transfer.bodies.set(`https://yt/${id}`, m4aFile(id));
            kit.streams.set(id, () => ({ url: `https://yt/${id}`, kind: 'progressive', quality: { tier: 'medium' } }));
        }
        return kit;
    }
    const reasonsInDatabase = async (port: Awaited<ReturnType<typeof setup>>['port']) => (await port.all('SELECT source_id, reasons FROM download ORDER BY source_id')).map((row) => [row.source_id, row.reasons && JSON.parse(String(row.reasons))]);

    it('records that a download was asked for, and reads it back after a restart', async () => {
        const { manager, store, port, files, transfer, settled } = await finished();
        await manager.enqueue([song('youtube', 'a', 'One')]);
        await settled();
        expect(manager.list()[0].reasons).toEqual(['track']);
        expect(await reasonsInDatabase(port)).toEqual([['a', ['track']]]);

        const again = new DownloadManager({ store, resolveStream: async () => ({ url: 'x', kind: 'progressive' }), http: playlistHttp({}), transfer, files, settings: () => SETTINGS });
        await again.start();
        expect(again.list()[0].reasons).toEqual(['track']);
    });

    it('adds a reason to a download that is already there instead of downloading it again', async () => {
        const { manager, port, settled } = await finished();
        const track = song('youtube', 'a', 'One');
        await manager.enqueue([track]);
        await settled();
        expect(await manager.enqueue([track], { kind: 'playlist', playlist: 'Tidal favourites' }, 'favourites')).toEqual({ queued: 0, skipped: 1 });
        expect(manager.list()[0].reasons).toEqual(['track', 'favourites']);
        expect(await reasonsInDatabase(port)).toEqual([['a', ['track', 'favourites']]]);
    });

    it('release keeps a file another reason holds and deletes the one nothing holds', async () => {
        const { manager, files, port, settled } = await finished({}, ['a', 'b']);
        const kept = song('youtube', 'a', 'Kept');
        const gone = song('youtube', 'b', 'Gone');
        await manager.enqueue([kept]);
        await manager.enqueue([kept, gone], undefined, 'favourites');
        await settled();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(manager.list().map((item) => [item.key, item.reasons])).toEqual([
            ['youtube:a', ['track', 'favourites']],
            ['youtube:b', ['favourites']]
        ]);

        expect(await manager.release(['youtube:a', 'youtube:b'], 'favourites')).toBe(1);
        expect(manager.list().map((item) => item.key)).toEqual(['youtube:a']);
        expect(manager.list()[0].reasons).toEqual(['track']);
        expect([...files.files.keys()]).toEqual(['/library/Band/Record/1-01 Kept.m4a']);
        expect(await reasonsInDatabase(port)).toEqual([['a', ['track']]]);
        expect(await port.all('SELECT origin_id FROM local_track')).toEqual([{ origin_id: 'a' }]);
    });

    it('release cancels a download that has not finished and nothing else wants', async () => {
        const { manager, store } = await finished();
        await manager.enqueue([song('youtube', 'a', 'Pending')], undefined, 'favourites');
        expect(await manager.release(['youtube:a'], 'favourites')).toBe(1);
        expect(manager.list()).toEqual([]);
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(await store.list()).toEqual([]);
    });

    it('release ignores a key without that reason', async () => {
        const { manager, settled } = await finished();
        await manager.enqueue([song('youtube', 'a', 'One')]);
        await settled();
        expect(await manager.release(['youtube:a', 'youtube:missing'], 'favourites')).toBe(0);
        expect(manager.list()).toHaveLength(1);
    });

    it('remembers the quality ceiling a download was made under', async () => {
        const { manager, port, settled } = await finished();
        await manager.enqueue([song('youtube', 'a', 'One')]);
        await settled();
        expect(manager.list()[0]).toMatchObject({ tier: 'medium', ceiling: 'high' });
        expect(await port.all('SELECT tier, ceiling FROM download')).toEqual([{ tier: 'medium', ceiling: 'high' }]);
    });

    it('re-downloads a finished track with the reasons it had, under the current ceiling', async () => {
        const { manager, streams, resolved, settled, port } = await finished({}, ['a']);
        await manager.enqueue([song('youtube', 'a', 'One')], undefined, ['track', 'favourites']);
        await settled();
        streams.set('a', () => ({ url: 'https://yt/a', kind: 'progressive', quality: { tier: 'high' } }));
        const done = new Promise<void>((resolve) => manager.subscribe((items) => items[0]?.tier === 'high' && items[0].status === 'done' && resolve()));
        expect(await manager.redownload(['youtube:a'])).toBe(1);
        await done;
        expect(resolved).toHaveLength(2);
        expect(manager.list()[0].reasons).toEqual(['track', 'favourites']);
        expect(await reasonsInDatabase(port)).toEqual([['a', ['track', 'favourites']]]);
    });
});
