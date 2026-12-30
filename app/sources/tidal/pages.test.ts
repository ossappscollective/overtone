import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { genrePage, homeFeed, loadBatch, loadExplore, loadPage, parseBatch, parsePage, timeOffset } from './pages';

// Crafted from the shapes of TidalSwiftLib `Codables/Page.swift` and `HomeFeed.swift` (no capture of the live API): ids and texts are invented.
const album = { id: 101, title: 'Night Drive', cover: 'aaaa-bbbb-cccc', numberOfTracks: 9, releaseDate: '2024-03-01', type: 'ALBUM', artists: [{ id: 7, name: 'Nova', picture: null }] };
const track = { id: 202, title: 'Glow', duration: 215, isrc: 'USX000000001', trackNumber: 3, album: { id: 101, title: 'Night Drive', cover: 'aaaa-bbbb-cccc' }, artists: [{ id: 7, name: 'Nova' }], audioQuality: 'LOSSLESS' };
const playlist = { uuid: 'c0ffee00-1111-2222-3333-444455556666', title: 'Chill Hits', description: 'easy', numberOfTracks: 40, squareImage: 'dddd-eeee-ffff', type: 'EDITORIAL' };
const artist = { id: 7, name: 'Nova', picture: 'aaaa-1111-bbbb' };
const mix = { id: '0123abcd', title: 'My Daily Discovery', subTitle: 'Fresh finds', mixType: 'DISCOVERY_MIX', images: { MEDIUM: { url: 'https://resources.tidal.com/images/mix/medium.jpg', width: 640, height: 640 } } };
const video = { id: 303, title: 'Glow (Live)', duration: 190, imageId: 'vvvv-wwww', artists: [{ id: 7, name: 'Nova' }] };

const v1Page = {
    id: 'explore',
    title: 'Explore',
    rows: [
        { modules: [{ id: 'm1', type: 'FEATURED_PROMOTIONS', title: 'Featured', pagedList: undefined, items: [{ type: 'ALBUM', artifactId: '101', header: 'NEW ALBUM', shortHeader: 'Night Drive', shortSubHeader: 'Nova', imageId: 'pppp-qqqq', featured: true }, { type: 'CATEGORY_PAGES', artifactId: 'genre_pop', shortHeader: 'Pop', imageId: 'rrrr-ssss' }] }] },
        { modules: [{ id: 'm2', type: 'ALBUM_LIST', title: 'New albums', showMore: { apiPath: 'pages/single-module-page/new', title: 'New albums' }, pagedList: { dataApiPath: 'pages/data/aaa', limit: 10, offset: 0, totalNumberOfItems: 80, items: [album] } }] },
        { modules: [{ id: 'm3', type: 'PLAYLIST_LIST', title: 'Playlists', pagedList: { items: [playlist], totalNumberOfItems: 1 } }] },
        { modules: [{ id: 'm4', type: 'ARTIST_LIST', title: 'Artists', pagedList: { items: [artist] } }, { id: 'm5', type: 'TRACK_LIST', title: 'Songs', pagedList: { dataApiPath: 'pages/data/bbb', totalNumberOfItems: 100, items: [track] } }] },
        { modules: [{ id: 'm6', type: 'MIX_LIST', title: 'Mixes', pagedList: { items: [mix] } }, { id: 'm7', type: 'VIDEO_LIST', title: 'Videos', pagedList: { items: [video] } }] },
        { modules: [{ id: 'm8', type: 'PAGE_LINKS_CLOUD', title: 'Genres', pagedList: { items: [{ title: 'Pop', apiPath: 'pages/genre_pop', icon: 'pop' }] } }, { id: 'm9', type: 'TEXT_BLOCK', title: 'About', text: 'Hello <b>there</b>' }] },
        { modules: [{ id: 'm10', type: 'MIXED_TYPES_LIST', title: 'Mixed', pagedList: { items: [{ type: 'ALBUM', item: album }, { type: 'PLAYLIST', item: playlist }, { type: 'WHAT', item: {} }] } }] },
        { modules: [{ id: 'm11', type: 'ARTIST_HEADER', title: 'header' }, { id: 'm12', type: 'SOMETHING_NEW', pagedList: { items: [album] } }] }
    ]
};

describe('parsePage (v1)', () => {
    const parsed = parsePage(v1Page);
    const byId = (id: string) => parsed.modules.find((module) => module.id === id);

    it('keeps the modules in order and drops headers and unknown types', () => {
        expect(parsed.title).toBe('Explore');
        expect(parsed.modules.map((module) => module.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10']);
    });

    it('reads promotions with their target and image', () => {
        const promotions = byId('m1');
        expect(promotions?.layout).toBe('promotions');
        expect(promotions?.items).toEqual([
            { kind: 'promotion', id: '101', title: 'Night Drive', subtitle: 'Nova', eyebrow: undefined, artwork: { url: 'https://resources.tidal.com/images/pppp/qqqq/1100x800.jpg' }, target: { type: 'entity', entity: { kind: 'album', title: 'Night Drive', artists: [], refs: [{ source: 'tidal', id: '101' }] } } },
            { kind: 'promotion', id: 'genre_pop', title: 'Pop', subtitle: undefined, eyebrow: undefined, artwork: { url: 'https://resources.tidal.com/images/rrrr/ssss/1100x800.jpg' }, target: { type: 'page', path: 'pages/genre_pop', title: 'Pop' } }
        ]);
    });

    it('maps each list type by its module, not by the item type field (an album has type ALBUM, a playlist EDITORIAL)', () => {
        expect(byId('m2')?.items[0]).toMatchObject({ kind: 'album', title: 'Night Drive', releaseDate: '2024-03-01', refs: [{ source: 'tidal', id: '101' }] });
        expect(byId('m3')?.items[0]).toMatchObject({ kind: 'playlist', title: 'Chill Hits', refs: [{ source: 'tidal', id: playlist.uuid }] });
        expect(byId('m4')?.items[0]).toMatchObject({ kind: 'artist', name: 'Nova' });
        expect(byId('m5')?.items[0]).toMatchObject({ kind: 'track', title: 'Glow', durationMs: 215000, isrc: 'USX000000001' });
        expect(byId('m7')?.items[0]).toMatchObject({ kind: 'video', title: 'Glow (Live)' });
    });

    it('maps a mix to a playlist with the mix ref prefix, the title drawn in the image and no promo subtitle', () => {
        expect(byId('m6')?.layout).toBe('mixes');
        expect(byId('m6')?.items[0]).toEqual({ kind: 'playlist', title: 'My Daily Discovery', description: undefined, artwork: { url: 'https://resources.tidal.com/images/mix/medium.jpg', titleInImage: true }, refs: [{ source: 'tidal', id: 'mix:0123abcd' }] });
    });

    it('links to a page with showMore, to a list when only a part of a paged list is shown, to nothing when all of it is', () => {
        expect(byId('m2')?.viewAll).toEqual({ type: 'page', path: 'pages/single-module-page/new', title: 'New albums' });
        expect(byId('m5')?.viewAll).toEqual({ type: 'list', api: 'v1', path: 'pages/data/bbb', title: 'Songs', hint: 'track' });
        expect(byId('m3')?.viewAll).toBeUndefined();
    });

    it('reads link tiles, text blocks and mixed lists', () => {
        expect(byId('m8')).toMatchObject({ layout: 'links', items: [{ kind: 'link', title: 'Pop', icon: 'pop', target: { type: 'page', path: 'pages/genre_pop', title: 'Pop' } }] });
        expect(byId('m9')).toMatchObject({ layout: 'text', text: 'Hello <b>there</b>' });
        expect(byId('m10')?.layout).toBe('mixed');
        expect(byId('m10')?.items.map((item) => item.kind)).toEqual(['album', 'playlist']);
    });

    it('reads a highlight module from its highlights', () => {
        const highlight = parsePage({ rows: [{ modules: [{ type: 'HIGHLIGHT_MODULE', title: 'Highlights', highlights: [{ type: 'ALBUM', item: album }] }] }] });
        expect(highlight.modules[0]).toMatchObject({ layout: 'highlight', items: [{ kind: 'album', title: 'Night Drive' }] });
    });

    it('survives garbage', () => {
        expect(parsePage(undefined)).toEqual({ title: undefined, modules: [], cursor: undefined });
        expect(parsePage({ rows: [{ modules: [{ type: 'ALBUM_LIST', pagedList: { items: [null, 3, { nope: true }] } }] }] }).modules).toEqual([]);
    });
});

describe('parsePage (v2 home feed)', () => {
    const v2Track = { id: 202, title: 'Glow', duration: 215, album: { id: 101, title: 'Night Drive', cover: 'aaaa-bbbb-cccc' }, artists: [{ id: 7, name: 'Nova' }], audioAnalysisAttributes: { bpm: '128', key: 'A', keyScale: 'MINOR' } };
    const v2Mix = { id: 'dm1', type: 'DAILY_MIX', titleTextInfo: { text: 'My Mix 1', color: '#ffffff' }, subtitleTextInfo: { text: 'Nova, Ember and more' }, mixImages: [{ size: 'SMALL', url: 'https://x/small.jpg' }, { size: 'MEDIUM', url: 'https://x/medium.jpg' }] };
    const feed = {
        uuid: 'feed',
        page: { cursor: 'next-1' },
        items: [
            { type: 'HORIZONTAL_LIST', moduleId: 'DAILY_MIXES', title: 'Your mixes', viewAll: 'home/pages/DAILY_MIXES/view-all', items: [{ type: 'MIX', data: v2Mix }] },
            { type: 'HORIZONTAL_LIST_WITH_CONTEXT', moduleId: 'TRACKS', title: 'Songs', subtitle: 'for you', items: [{ type: 'TRACK', data: v2Track }] },
            { type: 'SHORTCUT_LIST', moduleId: 'SHORTCUTS', items: [{ type: 'ALBUM', data: album }, { type: 'PLAYLIST', data: playlist }] },
            { type: 'HORIZONTAL_LIST', moduleId: 'MAGAZINE', title: 'Magazine', items: [{ type: 'MAGAZINE', data: { id: 5, imageURL: 'https://x/mag.jpg', artifactId: '9', type: 'PLAYLIST', header: 'EDITORS', shortHeader: 'Summer', shortSubHeader: 'Playlist', groupName: 'Editorial' } }] }
        ]
    };
    const parsed = parsePage(feed);

    it('reads the cursor and one module per feed module', () => {
        expect(parsed.cursor).toBe('next-1');
        expect(parsed.modules.map((module) => [module.id, module.layout])).toEqual([['DAILY_MIXES', 'mixes'], ['TRACKS', 'tracks'], ['SHORTCUTS', 'mixed'], ['MAGAZINE', 'promotions']]);
        expect(parsed.modules[1].subtitle).toBe('for you');
    });

    it('reads a v2 mix from its text infos and image list', () => {
        expect(parsed.modules[0].items[0]).toEqual({ kind: 'playlist', title: 'My Mix 1', description: 'Nova, Ember and more', artwork: { url: 'https://x/medium.jpg', titleInImage: true }, refs: [{ source: 'tidal', id: 'mix:dm1' }] });
        expect(parsed.modules[0].viewAll).toEqual({ type: 'list', api: 'v2', path: 'home/pages/DAILY_MIXES/view-all', title: 'Your mixes', hint: 'mix' });
    });

    it('reads bpm and key of a v2 track', () => {
        expect(parsed.modules[1].items[0]).toMatchObject({ kind: 'track', audio: { bpm: 128, key: 'A', keyScale: 'MINOR' } });
    });

    it('reads a magazine card as a promotion', () => {
        expect(parsed.modules[3].items[0]).toMatchObject({ kind: 'promotion', title: 'Summer', subtitle: 'Playlist', eyebrow: 'Editorial', artwork: { url: 'https://x/mag.jpg' }, target: { type: 'entity', entity: { kind: 'playlist', refs: [{ source: 'tidal', id: '9' }] } } });
    });
});

describe('parseBatch', () => {
    it('reads a v1 paged list with its total', () => {
        expect(parseBatch({ items: [track, track], totalNumberOfItems: 100 }, 'track')).toMatchObject({ total: 100, items: [{ kind: 'track' }, { kind: 'track' }] });
    });

    it('finds the kind of a bare item without a hint', () => {
        expect(parseBatch({ items: [album, track, playlist, artist, mix] }).items.map((item) => item.kind)).toEqual(['album', 'track', 'playlist', 'artist', 'playlist']);
    });
});

describe('timeOffset', () => {
    it('is the UTC offset as ±HH:MM', () => {
        const winter = new Date('2026-01-15T12:00:00Z');
        const hours = -winter.getTimezoneOffset() / 60;
        expect(timeOffset(winter)).toMatch(/^[+-]\d{2}:\d{2}$/);
        expect(Number(timeOffset(winter).slice(0, 3))).toBe(hours);
    });
});

function response(status: number, body: unknown): HttpResponse {
    return { status, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
}

const loggedIn: TidalTokens = { accessToken: 'Bearer old', refreshToken: 'refresh', expiresAt: Date.now() + 3_600_000, userId: 7, countryCode: 'DE' };
const store: TokenStore = { load: async () => loggedIn, save: async () => undefined };

async function clientWith(handler: (request: HttpRequest) => HttpResponse) {
    const requests: HttpRequest[] = [];
    const http: HttpPort = {
        request: async (request) => {
            requests.push(request);
            return handler(request);
        }
    };
    const auth = new TidalAuth(http, store, (length) => Uint8Array.from({ length }, (_, index) => index), 'unique-key');
    await auth.restore();
    return { requests, client: new TidalClient(http, auth) };
}

const pathOf = (request: HttpRequest) => new URL(request.url).pathname;
const queryOf = (request: HttpRequest) => Object.fromEntries(new URL(request.url).searchParams);

describe('requests', () => {
    it('homeFeed asks v2 home/feed/<slug> with the desktop variant and the cursor, without a limit', async () => {
        const { client, requests } = await clientWith(() => response(200, { items: [] }));
        await homeFeed(client, 'editorial', { cursor: 'abc' });
        expect(new URL(requests[0].url).origin + pathOf(requests[0])).toBe('https://api.tidal.com/v2/home/feed/editorial');
        expect(queryOf(requests[0])).toMatchObject({ deviceType: 'DESKTOP', platform: 'DESKTOP', locale: 'en_US', cursor: 'abc', countryCode: 'DE' });
        expect(queryOf(requests[0]).limit).toBeUndefined();
        expect(queryOf(requests[0]).timeOffset).toMatch(/^[+-]\d{2}:\d{2}$/);
    });

    it('loadPage asks pages/<path> with the browser variant and a locale', async () => {
        const { client, requests } = await clientWith(() => response(200, v1Page));
        const result = await loadPage(client, 'pages/explore');
        expect(pathOf(requests[0])).toBe('/v1/pages/explore');
        expect(queryOf(requests[0])).toMatchObject({ deviceType: 'BROWSER', platform: 'WEB', locale: 'en_US' });
        expect(result.modules).toHaveLength(10);
    });

    it('loadBatch pages a pages/data list with offset, limit and a locale, a genre list without the page variant', async () => {
        const { client, requests } = await clientWith(() => response(200, { items: [track], totalNumberOfItems: 90 }));
        const batch = await loadBatch(client, { api: 'v1', path: 'pages/data/bbb', hint: 'track' }, 50, 25);
        expect(queryOf(requests[0])).toMatchObject({ offset: '50', limit: '25', locale: 'en_US', deviceType: 'BROWSER' });
        expect(batch.total).toBe(90);
        await loadBatch(client, { api: 'v1', path: 'genres/Pop/albums', hint: 'album' }, 0, 30);
        expect(queryOf(requests[1])).toEqual({ countryCode: 'DE', offset: '0', limit: '30' });
        await loadBatch(client, { api: 'v2', path: 'home/pages/DAILY_MIXES/view-all' }, 10, 50);
        expect(requests[2].url.startsWith('https://api.tidal.com/v2/home/pages/DAILY_MIXES/view-all?')).toBe(true);
        expect(queryOf(requests[2])).toMatchObject({ offset: '10', limit: '50', platform: 'DESKTOP' });
    });

    it('loadExplore adds the moods as links after the first module and keeps going when moods or promotions fail', async () => {
        const { client } = await clientWith((request) => {
            const path = pathOf(request);
            if (path === '/v1/pages/explore') {
                return response(200, v1Page);
            }
            if (path === '/v1/moods') {
                return response(200, [{ name: 'Chill', path: 'chill', hasPlaylists: true }]);
            }
            return response(404, {});
        });
        const explore = await loadExplore(client);
        expect(explore.modules[0].id).toBe('m1');
        expect(explore.modules[1]).toMatchObject({ id: 'moods', layout: 'links', items: [{ kind: 'link', title: 'Chill', target: { type: 'list', api: 'v1', path: 'moods/chill/playlists', hint: 'playlist' } }] });
        expect(explore.modules.some((module) => module.id === 'featured')).toBe(false);
    });

    it('genrePage fetches playlists, albums and songs of a genre, each with a View all, and skips a list that fails', async () => {
        const { client, requests } = await clientWith((request) => {
            const path = pathOf(request);
            if (path.endsWith('/playlists')) {
                return response(200, { items: [playlist], totalNumberOfItems: 1 });
            }
            if (path.endsWith('/albums')) {
                return response(200, { items: [album], totalNumberOfItems: 60 });
            }
            return response(500, {});
        });
        const result = await genrePage(client, { name: 'Pop', path: 'Pop' });
        expect(requests.map(pathOf).sort()).toEqual(['/v1/genres/Pop/albums', '/v1/genres/Pop/playlists', '/v1/genres/Pop/tracks']);
        expect(result.title).toBe('Pop');
        expect(result.modules.map((module) => [module.title, module.layout])).toEqual([['Playlists', 'playlists'], ['Albums', 'albums']]);
        expect(result.modules[1].viewAll).toEqual({ type: 'list', api: 'v1', path: 'genres/Pop/albums', title: 'Pop · Albums', hint: 'album' });
    });
});

// Trimmed from real answers of api.tidal.com on 2026-12-30 (ids kept, long texts and extra fields cut).
describe('real answers', () => {
    it('reads the v1 explore link clouds: the page link of each tile, "View as list" as the module page', () => {
        const parsed = parsePage({
            rows: [
                { modules: [{ type: 'FEATURED_PROMOTIONS', title: 'Featured', items: [{ header: 'TIDAL MAGAZINE', shortHeader: 'Our AI Ban Started Dec. 9th', shortSubHeader: '100% AI-generated music is leaving', imageId: '0f02e44e-d1e3-4609-b91a-f82afede22d7', type: 'EXTURL', artifactId: 'https://tidal.com/magazine/article/x/1-99824', text: '', featured: false }] }] },
                { modules: [{ type: 'PAGE_LINKS_CLOUD', title: 'Genres', showMore: { title: 'View as list', apiPath: 'pages/genre_page' }, pagedList: { dataApiPath: 'pages/data/867cb0ec', totalNumberOfItems: 18, items: [{ title: 'Hip-Hop', icon: 'hiphop', apiPath: 'pages/genre_hip_hop', imageId: 'hiphop' }] } }] }
            ]
        });
        expect(parsed.modules[0].items[0]).toMatchObject({ kind: 'promotion', title: 'Our AI Ban Started Dec. 9th', target: { type: 'url', url: 'https://tidal.com/magazine/article/x/1-99824' } });
        expect(parsed.modules[1]).toMatchObject({ layout: 'links', viewAll: { type: 'page', path: 'pages/genre_page' }, items: [{ kind: 'link', title: 'Hip-Hop', target: { type: 'page', path: 'pages/genre_hip_hop' } }] });
    });

    it('reads a v1 genre page: editorial playlists, tracks with an album cover, albums, and the single-module "View all" pages', () => {
        const parsed = parsePage({
            rows: [
                { modules: [{ type: 'PLAYLIST_LIST', title: 'Playlists', showMore: { title: 'View all', apiPath: 'pages/single-module-page/0187da23/52/2bea1500/1' }, pagedList: { dataApiPath: 'pages/data/be45400e', totalNumberOfItems: 22, items: [{ uuid: '88c429b9-b9ff-4146-9ae9-d3c549f27dd8', title: 'Pop: Best of 2026 ', type: 'EDITORIAL', image: '1e76a855-741a-466e-bf01-13d6caa22d7c', squareImage: 'a266dc42-be25-4ca5-ae45-afee8d5f4b27', numberOfTracks: 50, promotedArtists: [{ id: 8161298, name: 'Olivia Rodrigo' }] }] } }] },
                { modules: [{ type: 'TRACK_LIST', title: 'New Tracks', showMore: { apiPath: 'pages/single-module-page/0187da23/52/0fff5bdd/1' }, pagedList: { dataApiPath: 'pages/data/638452de', totalNumberOfItems: 481, items: [{ id: 586916647, title: 'Out Of Air', duration: 214, artists: [{ id: 10866993, name: 'Preston Pablo', type: 'MAIN' }], album: { id: 586916646, title: 'Out Of Air', cover: '8399b2af-1b02-4150-9f56-c1711397b23a' }, explicit: false, volumeNumber: 1, trackNumber: 1, allowStreaming: true, streamReady: true }] } }] },
                { modules: [{ type: 'VIDEO_LIST', title: 'New Music Videos', pagedList: { items: [{ id: 581963732, title: 'Babydoll', duration: 190, artists: [{ id: 8650596, name: 'Jamie Miller' }], album: null, imageId: '73a2e9e7-0aa6-4f68-a628-4c29328d1206', releaseDate: '2026-11-25', type: 'Music Video', allowStreaming: true, streamReady: true }] } }] }
            ]
        });
        expect(parsed.modules.map((module) => module.layout)).toEqual(['playlists', 'tracks', 'videos']);
        expect(parsed.modules[0].items[0]).toMatchObject({ kind: 'playlist', title: 'Pop: Best of 2026 ', artwork: { titleInImage: true } });
        expect(parsed.modules[1].items[0]).toMatchObject({ kind: 'track', title: 'Out Of Air', album: { title: 'Out Of Air' }, artists: [{ name: 'Preston Pablo' }] });
        expect(parsed.modules[1].viewAll).toEqual({ type: 'page', path: 'pages/single-module-page/0187da23/52/0fff5bdd/1', title: 'New Tracks' });
        expect(parsed.modules[2].items[0]).toMatchObject({ kind: 'video', title: 'Babydoll', durationMs: 190000 });
    });

    it('reads the v2 home feed: wrapped items with `following`, a mix with sized images, a deep link that is dropped', () => {
        const parsed = parsePage({
            page: { cursor: null },
            items: [
                { type: 'SHORTCUT_LIST', title: 'Shortcuts', items: [{ type: 'DEEP_LINK', following: false, data: { title: 'Rewind 2026', id: 'rewind_url', url: 'https://rewind.tidal.com/2026/x', externalUrl: true } }] },
                { type: 'HORIZONTAL_LIST', title: 'Custom mixes', viewAll: 'home/pages/DAILY_MIXES/view-all', items: [{ type: 'MIX', following: false, data: { type: 'DISCOVERY_MIX', id: '016268763779dbd38f0aea8e4dfce1', title: 'My Daily Discovery', mixImages: [{ size: 'SMALL', url: 'https://images.tidal.com/s', width: 320, height: 320 }, { size: 'MEDIUM', url: 'https://images.tidal.com/m', width: 640, height: 640 }] } }] },
                { type: 'COMPACT_GRID_CARD', title: 'Recently played', viewAll: 'home/pages/CONTINUE_LISTEN_TO/view-all', items: [{ type: 'ALBUM', following: false, latestRelease: false, data: { id: 352665265, title: 'Traslasierra', artists: [{ id: 9837891, name: 'Defórmica', main: true }], cover: '82881cbd-6fd1-4a49-bc6a-78002ce4edbb', numberOfTracks: 3, releaseDate: '2024-04-12', type: 'SINGLE', explicit: false, upc: '1963622051210' } }] }
            ]
        });
        expect(parsed.cursor).toBeUndefined();
        expect(parsed.modules.map((module) => module.title)).toEqual(['Custom mixes', 'Recently played']);
        expect(parsed.modules[0].items[0]).toMatchObject({ title: 'My Daily Discovery', artwork: { url: 'https://images.tidal.com/m' }, refs: [{ id: 'mix:016268763779dbd38f0aea8e4dfce1' }] });
        expect(parsed.modules[1].items[0]).toMatchObject({ kind: 'album', title: 'Traslasierra', type: 'single', artists: [{ name: 'Defórmica' }] });
    });
});
