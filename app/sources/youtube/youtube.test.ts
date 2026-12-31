import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest } from '~/core/source';
import { StreamError } from '~/core/source';
import { parseAlbumPage, parseArtistPage, parseDuration, parseSearch } from './parsers';
import { YouTubeSource, pickAudioFormat } from './YouTubeSource';

const runs = (...parts: [string, string?][]) => ({ runs: parts.map(([label, browseId]) => (browseId ? { text: label, navigationEndpoint: { browseEndpoint: { browseId } } } : { text: label })) });

function songRow(videoId: string, title: string, subtitle: ReturnType<typeof runs>, duration?: string) {
    return {
        musicResponsiveListItemRenderer: {
            overlay: { musicItemThumbnailOverlayRenderer: { content: { musicPlayButtonRenderer: { playNavigationEndpoint: { watchEndpoint: { videoId } } } } } },
            flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: runs([title]) } }, { musicResponsiveListItemFlexColumnRenderer: { text: subtitle } }],
            ...(duration ? { fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: runs([duration]) } }] } : {})
        }
    };
}

function browseRow(browseId: string, title: string, subtitle: ReturnType<typeof runs>, pageType?: string) {
    return {
        musicResponsiveListItemRenderer: {
            navigationEndpoint: { browseEndpoint: { browseId, ...(pageType ? { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType } } } : {}) } },
            flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: runs([title]) } }, { musicResponsiveListItemFlexColumnRenderer: { text: subtitle } }]
        }
    };
}

describe('parsers', () => {
    it('parses durations', () => {
        expect(parseDuration('3:41')).toBe(221_000);
        expect(parseDuration('1:02:03')).toBe(3_723_000);
        expect(parseDuration('x')).toBe(0);
    });

    it('splits a search response into tracks, artists and albums', () => {
        const parsed = parseSearch({
            contents: [
                songRow('vid1', 'Get Lucky', runs(['Daft Punk', 'UCdaft'], [' • '], ['Random Access Memories', 'MPREb_ram'], [' • '], ['6:09'])),
                browseRow('UCdaft', 'Daft Punk', runs(['Artist']), 'MUSIC_PAGE_TYPE_ARTIST'),
                browseRow('MPREb_ram', 'Random Access Memories', runs(['Album'], [' • '], ['Daft Punk', 'UCdaft'], [' • '], ['2013']))
            ]
        });
        expect(parsed.tracks[0]).toMatchObject({ title: 'Get Lucky', durationMs: 369_000, refs: [{ source: 'youtube', id: 'vid1' }], album: { title: 'Random Access Memories' } });
        expect(parsed.tracks[0].artists[0].refs[0].id).toBe('UCdaft');
        expect(parsed.artists[0].name).toBe('Daft Punk');
        expect(parsed.albums[0]).toMatchObject({ title: 'Random Access Memories', type: 'album', releaseDate: '2013' });
        expect(parsed.albums[0].artists[0].name).toBe('Daft Punk');
    });

    it('parses an artist page with top songs, releases and related artists', () => {
        const root = {
            header: { musicImmersiveHeaderRenderer: { title: runs(['Daft Punk']), subscriptionButton: { subscribeButtonRenderer: { channelId: 'UCdaft' } } } },
            contents: [
                { musicShelfRenderer: { contents: [songRow('v1', 'One More Time', runs(['Daft Punk']), '5:20')] } },
                { musicTwoRowItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'MPREb_disc' } }, title: runs(['Discovery']), subtitle: runs(['Album'], [' • '], ['2001']) } },
                { musicTwoRowItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'UCjustice', browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' } } } }, title: runs(['Justice']) } },
                { musicCarouselShelfBasicHeaderRenderer: { moreContentButton: { buttonRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'MPADUCdaft', params: 'p' } } } } } }
            ]
        };
        const profile = parseArtistPage(root, 'UCother');
        expect(profile.artist.refs[0].id).toBe('UCdaft');
        expect(profile.topTracks[0].artists[0].name).toBe('Daft Punk');
        expect(profile.releases[0]).toMatchObject({ title: 'Discovery', releaseDate: '2001' });
        expect(profile.related.map((artist) => artist.name)).toEqual(['Justice']);
        expect(profile.moreReleases).toEqual([{ browseId: 'MPADUCdaft', params: 'p' }]);
    });

    it('numbers the tracks of an album page', () => {
        const root = {
            header: { musicResponsiveHeaderRenderer: { title: runs(['Discovery']), straplineTextOne: runs(['Daft Punk', 'UCdaft']), subtitle: runs(['Album'], [' • '], ['2001']) } },
            contents: [songRow('a', 'One More Time', runs(['Daft Punk']), '5:20'), songRow('b', 'Aerodynamic', runs(['Daft Punk']), '3:27')]
        };
        const page = parseAlbumPage(root, 'MPREb_disc');
        expect(page.tracks.map((track) => track.trackNumber)).toEqual([1, 2]);
        expect(page.tracks[0].album?.title).toBe('Discovery');
        expect(page.album).toMatchObject({ trackCount: 2, releaseDate: '2001' });
    });
});

describe('pickAudioFormat', () => {
    const formats = [
        { url: 'a', mimeType: 'audio/webm; codecs="opus"', bitrate: 160_000 },
        { url: 'b', mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 129_000 },
        { url: 'c', mimeType: 'audio/mp4; codecs="mp4a.40.5"', bitrate: 48_000 }
    ];

    it('takes the best bitrate for high tiers and the best that fits for low ones', () => {
        expect(pickAudioFormat(formats, 'high', false)?.url).toBe('a');
        expect(pickAudioFormat(formats, 'medium', false)?.url).toBe('b');
        expect(pickAudioFormat(formats, 'low', false)?.url).toBe('c');
    });

    it('only offers MP4 where the native player cannot play WebM', () => {
        expect(pickAudioFormat(formats, 'max', true)?.url).toBe('b');
    });
});

describe('YouTubeSource.resolveStream', () => {
    function http(handler: (request: HttpRequest) => unknown): HttpPort & { requests: HttpRequest[] } {
        const requests: HttpRequest[] = [];
        return {
            requests,
            request: async (request) => {
                requests.push(request);
                const body = handler(request);
                return { status: 200, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
            }
        };
    }

    const ok = { playabilityStatus: { status: 'OK' }, streamingData: { expiresInSeconds: '21540', adaptiveFormats: [{ url: 'https://rr/audio', mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 129_000 }] } };

    it('falls back to the second client when the first refuses', async () => {
        let calls = 0;
        const port = http(() => (++calls === 1 ? { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' } } : ok));
        const stream = await new YouTubeSource(port, { mp4Only: true }).resolveStream({ source: 'youtube', id: 'vid' }, { maxTier: 'high' });
        expect(stream).toMatchObject({ url: 'https://rr/audio', mimeType: 'audio/mp4', quality: { codec: 'mp4a', bitrateKbps: 129 } });
        expect(stream.headers?.['User-Agent']).toContain('youtubeproducer');
        expect(port.requests).toHaveLength(2);
    });

    it('reports a region block', async () => {
        const port = http(() => ({ playabilityStatus: { status: 'UNPLAYABLE', reason: 'Not available in your country' } }));
        await expect(new YouTubeSource(port, { mp4Only: false }).resolveStream({ source: 'youtube', id: 'vid' }, { maxTier: 'high' })).rejects.toMatchObject({ reason: 'region' });
    });

    it('stops on a network failure', async () => {
        const port: HttpPort = {
            request: async () => {
                throw new Error('offline');
            }
        };
        const error = await new YouTubeSource(port, { mp4Only: false }).resolveStream({ source: 'youtube', id: 'v' }, { maxTier: 'high' }).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(StreamError);
        expect((error as StreamError).reason).toBe('network');
    });
});

describe('YouTubeSource response cache', () => {
    it('asks InnerTube once for the same browse page and never caches a stream url', async () => {
        const requests: string[] = [];
        const port: HttpPort = {
            request: async (request) => {
                requests.push(request.url);
                const body = request.url.includes('/player') ? { playabilityStatus: { status: 'OK' }, streamingData: { adaptiveFormats: [{ url: 'u', mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128000 }] } } : { header: { musicResponsiveHeaderRenderer: { title: { runs: [{ text: 'A' }] } } }, contents: [] };
                return { status: 200, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
            }
        };
        const source = new YouTubeSource(port, { mp4Only: false });
        await source.album('MPREb_x');
        await source.album('MPREb_x');
        expect(requests.filter((url) => url.includes('/browse'))).toHaveLength(1);
        await source.resolveStream({ source: 'youtube', id: 'v' }, { maxTier: 'high' });
        await source.resolveStream({ source: 'youtube', id: 'v' }, { maxTier: 'high' });
        expect(requests.filter((url) => url.includes('/player'))).toHaveLength(2);
    });
});

describe('YouTubeSource browse requests', () => {
    it('sends a desktop browser user agent: the default one of iOS gets a layout without the play button, so no song has a video id', async () => {
        const headers: Record<string, string>[] = [];
        const port: HttpPort = {
            request: async (request) => {
                headers.push(request.headers ?? {});
                return { status: 200, headers: {}, text: async () => '{}', json: async <T>() => ({}) as T };
            }
        };
        const source = new YouTubeSource(port, { mp4Only: true });
        await source.search('daft punk');
        await source.album('MPREb_x');
        expect(headers.length).toBeGreaterThan(0);
        for (const sent of headers) {
            expect(sent['User-Agent']).toMatch(/^Mozilla\/5\.0 \(Windows NT 10\.0.*Chrome\//);
            expect(sent['User-Agent']).not.toMatch(/iPhone|Mobile/);
        }
    });
});
