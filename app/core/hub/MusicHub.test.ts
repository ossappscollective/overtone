import { describe, expect, it } from 'vitest';
import { album, artist, track } from '../testkit';
import { emptySearchResults, type SourceId } from '../model/types';
import { StreamError, type Source } from '../source';
import type { LocalCopyPorts } from '../player/localCopy';
import { MusicHub, memoryLinkStore, type HubSettings } from './MusicHub';

function fakeSource(id: SourceId, overrides: Partial<Source> = {}): Source {
    return {
        id,
        capabilities: { search: true, home: false, similarArtists: true, radio: true, lyrics: false, download: false, account: false },
        search: async () => emptySearchResults(),
        home: async () => [],
        artist: async () => {
            throw new Error('no artist');
        },
        album: async () => {
            throw new Error('no album');
        },
        playlist: async () => {
            throw new Error('no playlist');
        },
        radio: async () => [],
        resolveStream: async () => ({ url: `${id}://stream`, kind: 'progressive' }),
        ...overrides
    };
}

const settings = (overrides: Partial<HubSettings> = {}): (() => HubSettings) => () => ({
    mode: 'unified',
    priority: { order: ['tidal', 'youtube'] },
    streamContext: { maxTier: 'high' },
    searchTimeoutMs: 50,
    ...overrides
});

describe('MusicHub.search', () => {
    it('merges sources, reports each answer as it arrives, and survives a failing source', async () => {
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', { search: async () => ({ ...emptySearchResults(), tracks: [track('tidal', 'Time', 'Pink Floyd', { durationMs: 413_000 })] }) }),
                youtube: fakeSource('youtube', {
                    search: async () => {
                        throw new Error('boom');
                    }
                })
            },
            settings()
        );
        const progress: string[] = [];
        const final = await hub.search('time', (update) => progress.push(update.answered.join(',') + '|' + update.failed.join(',')));
        expect(final.results.tracks).toHaveLength(1);
        expect(final.failed).toEqual(['youtube']);
        expect(final.done).toBe(true);
        expect(progress).toHaveLength(2);
    });

    it('times out a slow source instead of waiting for it', async () => {
        const hub = new MusicHub({ tidal: fakeSource('tidal', { search: () => new Promise(() => undefined) }) }, settings({ searchTimeoutMs: 10 }));
        const final = await hub.search('x');
        expect(final.failed).toEqual(['tidal']);
    });

    it('only asks the chosen source in a single-source mode', async () => {
        let youtubeCalls = 0;
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal'),
                youtube: fakeSource('youtube', {
                    search: async () => {
                        youtubeCalls++;
                        return emptySearchResults();
                    }
                })
            },
            settings({ mode: 'tidal' })
        );
        await hub.search('x');
        expect(youtubeCalls).toBe(0);
    });
});

describe('MusicHub.artist', () => {
    it('bridges a local artist to the sources that do not know it yet and merges their pages', async () => {
        const tidalArtist = artist('tidal', 'Daft Punk');
        const youtubeArtist = artist('youtube', 'Daft Punk');
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', {
                    search: async () => ({ ...emptySearchResults(), artists: [tidalArtist] }),
                    artist: async () => ({ artist: tidalArtist, topTracks: [track('tidal', 'Get Lucky', 'Daft Punk')], albums: [album('tidal', 'Discovery', 'Daft Punk', { releaseDate: '2001-03-12' })], similar: [artist('tidal', 'Justice')] })
                }),
                youtube: fakeSource('youtube', {
                    search: async () => ({ ...emptySearchResults(), artists: [youtubeArtist] }),
                    artist: async () => ({ artist: youtubeArtist, topTracks: [track('youtube', 'Get Lucky', 'Daft Punk')], albums: [album('youtube', 'Discovery', 'Daft Punk', { releaseDate: '2001' })], similar: [artist('youtube', 'Justice'), artist('youtube', 'Moderat')] })
                })
            },
            settings()
        );
        const page = await hub.artist(artist('tidal', 'Daft Punk'));
        expect(page.artist.refs.map((ref) => ref.source)).toEqual(['tidal', 'youtube']);
        expect(page.topTracks).toHaveLength(1);
        expect(page.topTracks[0].refs).toHaveLength(2);
        expect(page.albums).toHaveLength(1);
        expect(page.similar.map((item) => item.name)).toEqual(['Justice', 'Moderat']);
        expect(page.similar[0].refs).toHaveLength(2);
    });

    it('looks a missing counterpart up once', async () => {
        let searches = 0;
        const local = artist('local', 'Unknown Band');
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', {
                    search: async () => {
                        searches++;
                        return emptySearchResults();
                    }
                })
            },
            settings({ priority: { order: ['local', 'tidal'] } })
        );
        await hub.artist(local);
        await hub.artist(local);
        expect(searches).toBe(1);
    });
});

describe('MusicHub artist bio', () => {
    it('names the first source in priority order that has a biography', async () => {
        const tidalArtist = artist('tidal', 'Daft Punk');
        const youtubeArtist = artist('youtube', 'Daft Punk');
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', { search: async () => ({ ...emptySearchResults(), artists: [tidalArtist] }), artist: async () => ({ artist: tidalArtist, topTracks: [], albums: [], similar: [] }) }),
                youtube: fakeSource('youtube', { search: async () => ({ ...emptySearchResults(), artists: [youtubeArtist] }), artist: async () => ({ artist: youtubeArtist, bio: 'Two robots', topTracks: [], albums: [], similar: [] }) })
            },
            settings()
        );
        const page = await hub.artist(tidalArtist);
        expect(page.bio).toBe('Two robots');
        expect(page.bioSource).toBe('youtube');
    });

    it('has no bio source without a biography', async () => {
        const tidalArtist = artist('tidal', 'Daft Punk');
        const hub = new MusicHub({ tidal: fakeSource('tidal', { artist: async () => ({ artist: tidalArtist, topTracks: [], albums: [], similar: [] }) }) }, settings({ mode: 'tidal' }));
        expect((await hub.artist(tidalArtist)).bioSource).toBeUndefined();
    });
});

describe('MusicHub.album', () => {
    it('opens an album of another source than the one the browse mode shows, from its own source', async () => {
        const opened = album('youtube', 'Discovery', 'Daft Punk');
        const hub = new MusicHub(
            { tidal: fakeSource('tidal'), youtube: fakeSource('youtube', { album: async () => ({ album: opened, tracks: [track('youtube', 'One More Time', 'Daft Punk')] }) }) },
            settings({ mode: 'tidal' })
        );
        expect((await hub.album(opened)).tracks).toHaveLength(1);
    });
});

describe('MusicHub.accountPlaylists', () => {
    const account = (playlists: () => Promise<ReturnType<typeof playlistOf>[]>) => ({
        favourites: async () => [],
        setFavourite: async () => undefined,
        playlists,
        createPlaylist: async () => playlistOf('tidal', 'new'),
        renamePlaylist: async () => undefined,
        deletePlaylist: async () => undefined,
        addToPlaylist: async () => undefined,
        removeFromPlaylist: async () => undefined,
        moveInPlaylist: async () => undefined
    });
    const playlistOf = (source: SourceId, title: string) => ({ kind: 'playlist' as const, title, refs: [{ source, id: title }] });

    it('lists the account playlists of the enabled sources and skips a source that fails', async () => {
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', { account: account(async () => [playlistOf('tidal', 'Night drive')]) }),
                youtube: fakeSource('youtube', {
                    account: account(async () => {
                        throw new Error('signed out');
                    })
                }),
                local: fakeSource('local')
            },
            settings({ priority: { order: ['local', 'tidal', 'youtube'] } })
        );
        expect((await hub.accountPlaylists()).map((playlist) => playlist.title)).toEqual(['Night drive']);
    });
});

describe('MusicHub.resolve', () => {
    it('plays from youtube when tidal refuses', async () => {
        const song = track('tidal', 'Time', 'Pink Floyd');
        song.refs.push({ source: 'youtube', id: 'yt' });
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', {
                    resolveStream: async (ref) => {
                        throw new StreamError('region', 'no', ref);
                    }
                }),
                youtube: fakeSource('youtube')
            },
            settings()
        );
        const playback = await hub.resolve(song);
        expect(playback.ref.source).toBe('youtube');
        expect(playback.skipped).toHaveLength(1);
    });
});

describe('MusicHub cancellation', () => {
    it('hands the signal to every source and reports nothing once aborted', async () => {
        const controller = new AbortController();
        let received: AbortSignal | undefined;
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', {
                    search: (_query, options) => {
                        received = options?.signal;
                        return new Promise((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(new Error('Aborted'))));
                    }
                })
            },
            settings({ searchTimeoutMs: 1000 })
        );
        const progress: unknown[] = [];
        const running = hub.search('x', (update) => progress.push(update), controller.signal);
        controller.abort();
        const final = await running;
        expect(received).toBe(controller.signal);
        expect(progress).toEqual([]);
        expect(final.failed).toEqual([]);
    });
});

describe('MusicHub local copies', () => {
    const copy = (title: string, artist: string, downloaded = true) => ({ track: track('local', title, artist, { refs: [{ source: 'local', id: 'file-1' }] }), downloaded });
    const localSource = (resolveStream: Source['resolveStream'] = async (ref) => ({ url: `/music/${ref.id}.flac`, kind: 'progressive', mimeType: 'audio/flac' })) => fakeSource('local', { resolveStream });
    const withCopies = (song: ReturnType<typeof track>, overrides: Partial<HubSettings> = {}, ports: Partial<LocalCopyPorts> = {}) => {
        const streamed: string[] = [];
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', {
                    resolveStream: async (ref) => {
                        streamed.push(ref.id);
                        return { url: 'tidal://stream', kind: 'hls' };
                    }
                }),
                local: localSource()
            },
            settings({ priority: { order: ['local', 'tidal', 'youtube'], offlineFirst: true }, preferLocalLibrary: true, ...overrides }),
            memoryLinkStore(),
            { download: async () => copy(song.title, 'Test Band'), library: async () => [], ...ports }
        );
        return { hub, streamed };
    };

    it('plays the downloaded copy instead of streaming, and says so', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const { hub, streamed } = withCopies(song);
        const playback = await hub.resolve(song);
        expect(playback.ref).toEqual({ source: 'local', id: 'file-1', origin: 'tidal' });
        expect(playback.stream.url).toBe('/music/file-1.flac');
        expect(playback.copy).toBe('downloaded');
        expect(streamed).toEqual([]);
    });

    it('plays a scanned file of the same recording as library', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const { hub } = withCopies(song, {}, { download: async () => undefined, library: async () => [copy('Opening', 'Test Band', false)] });
        const playback = await hub.resolve(song);
        expect(playback.copy).toBe('library');
        expect(playback.ref.origin).toBeUndefined();
    });

    it('streams when the file is gone since it was indexed', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const streamed: string[] = [];
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal', {
                    resolveStream: async (ref) => {
                        streamed.push(ref.id);
                        return { url: 'tidal://stream', kind: 'hls' };
                    }
                }),
                local: localSource(async (ref) => {
                    throw new StreamError('unavailable', 'gone', ref);
                })
            },
            settings({ priority: { order: ['local', 'tidal'], offlineFirst: true } }),
            memoryLinkStore(),
            { download: async () => copy('Opening', 'Test Band'), library: async () => [] }
        );
        const playback = await hub.resolve(song);
        expect(playback.ref.source).toBe('tidal');
        expect(playback.copy).toBeUndefined();
        expect(streamed).toEqual([song.refs[0].id]);
    });

    it('tries the next copy when the first file is gone', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const gone = { track: track('local', 'Opening', 'Test Band', { refs: [{ source: 'local', id: 'gone' }] }), downloaded: true };
        const hub = new MusicHub(
            {
                tidal: fakeSource('tidal'),
                local: localSource(async (ref) => {
                    if (ref.id === 'gone') {
                        throw new StreamError('unavailable', 'gone', ref);
                    }
                    return { url: `/music/${ref.id}.flac`, kind: 'progressive' };
                })
            },
            settings({ priority: { order: ['local', 'tidal'], offlineFirst: true } }),
            memoryLinkStore(),
            { download: async () => gone, library: async () => [copy('Opening', 'Test Band', false)] }
        );
        const playback = await hub.resolve(song);
        expect(playback.ref.id).toBe('file-1');
        expect(playback.copy).toBe('library');
    });

    it('uses the scanned library by default', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const hub = new MusicHub({ tidal: fakeSource('tidal'), local: localSource() }, settings({ priority: { order: ['local', 'tidal'], offlineFirst: true } }), memoryLinkStore(), {
            download: async () => undefined,
            library: async () => [copy('Opening', 'Test Band', false)]
        });
        expect((await hub.resolve(song)).copy).toBe('library');
    });

    it('marks a local ref of the track itself as a copy too', async () => {
        const merged = track('tidal', 'Opening', 'Test Band', { refs: [{ source: 'tidal', id: 'T1' }, { source: 'local', id: 'file-1' }] });
        const { hub, streamed } = withCopies(merged);
        const playback = await hub.resolve(merged);
        expect(playback.ref.source).toBe('local');
        expect(playback.copy).toBe('library');
        expect(streamed).toEqual([]);
        const downloaded = track('tidal', 'Opening', 'Test Band', { refs: [{ source: 'tidal', id: 'T1' }, { source: 'local', id: 'file-1', origin: 'tidal' }] });
        expect((await hub.resolve(downloaded)).copy).toBe('downloaded');
    });

    it('streams a track that has both when the player rejected the local file', async () => {
        const merged = track('tidal', 'Opening', 'Test Band', { refs: [{ source: 'tidal', id: 'T1' }, { source: 'local', id: 'file-1' }] });
        const { hub } = withCopies(merged);
        const playback = await hub.resolve(merged, undefined, { skipLocalCopy: true });
        expect(playback.ref.source).toBe('tidal');
        expect(playback.copy).toBeUndefined();
    });

    it('plays the source the user pinned, copy or not', async () => {
        const song = { ...track('tidal', 'Opening', 'Test Band'), pinnedSource: 'tidal' as const };
        const { hub, streamed } = withCopies(song);
        expect((await hub.resolve(song)).ref.source).toBe('tidal');
        expect(streamed).toHaveLength(1);
    });

    it('streams when the copy was just rejected by the player', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const { hub } = withCopies(song);
        expect((await hub.resolve(song, undefined, { skipLocalCopy: true })).ref.source).toBe('tidal');
    });

    it('does not look for a copy when offline first is off', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        let looked = false;
        const { hub } = withCopies(song, { priority: { order: ['local', 'tidal'], offlineFirst: false } }, { download: async () => ((looked = true), undefined) });
        expect((await hub.resolve(song)).ref.source).toBe('tidal');
        expect(looked).toBe(false);
    });

    it('does not use the scanned library when preferLocalLibrary is off', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const { hub } = withCopies(song, { preferLocalLibrary: false }, { download: async () => undefined, library: async () => [copy('Opening', 'Test Band', false)] });
        expect((await hub.resolve(song)).ref.source).toBe('tidal');
    });

    it('leaves local copies alone when the local source is switched off', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const { hub } = withCopies(song, { priority: { order: ['tidal'], offlineFirst: true } });
        expect((await hub.resolve(song)).ref.source).toBe('tidal');
    });

    it('streams when the lookup itself fails', async () => {
        const song = track('tidal', 'Opening', 'Test Band');
        const { hub } = withCopies(song, {}, {
            download: async () => {
                throw new Error('database is closed');
            }
        });
        expect((await hub.resolve(song)).ref.source).toBe('tidal');
    });

    it('finds the download of a counterpart the entity links know', async () => {
        const song = track('youtube', 'Opening', 'Test Band');
        const links = memoryLinkStore();
        await links.put(song.refs[0], 'tidal', { source: 'tidal', id: 'T9' });
        const downloaded: string[] = [];
        const hub = new MusicHub({ youtube: fakeSource('youtube'), local: localSource() }, settings({ priority: { order: ['local', 'youtube'], offlineFirst: true } }), links, {
            download: async (ref) => (downloaded.push(ref.id), ref.id === 'T9' ? copy('Opening', 'Test Band') : undefined),
            library: async () => []
        });
        const playback = await hub.resolve(song);
        expect(playback.ref).toEqual({ source: 'local', id: 'file-1', origin: 'tidal' });
        expect(downloaded).toContain('T9');
    });
});
