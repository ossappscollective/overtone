import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '~/core/db/migrations';
import { createNodeSqlitePort } from '~/core/db/nodeSqlitePort';
import { StreamError } from '~/core/source';
import { LocalLibraryStore } from './LocalLibraryStore';
import { LocalSource } from './LocalSource';
import type { ScannedFile } from './types';

let counter = 0;
function file(title: string | undefined, artist: string | undefined, album: string | undefined, extra: Partial<ScannedFile> = {}): ScannedFile {
    counter++;
    return { path: `/music/${counter}-${title ?? 'x'}.mp3`, title, artist, album, durationMs: 180_000, sizeBytes: 4_000_000, mtimeMs: 1_000, ...extra };
}

async function newStore(now = () => 5_000) {
    const port = createNodeSqlitePort();
    await migrate(port);
    return { port, store: new LocalLibraryStore(port, now) };
}

describe('LocalLibraryStore scan', () => {
    it('adds files, then updates the same path in place and keeps its id and added date', async () => {
        let now = 1_000;
        const { store, port } = await newStore(() => now);
        const first = file('Intro', 'Band', 'Debut', { path: '/music/a.mp3' });
        expect(await store.upsertScan([first])).toEqual({ added: 1, updated: 0 });
        const before = await port.get('SELECT id, added_at FROM local_track');
        now = 2_000;
        expect(await store.upsertScan([{ ...first, title: 'Intro (renamed)', mtimeMs: 2_000 }])).toEqual({ added: 0, updated: 1 });
        const rows = await port.all('SELECT id, title, added_at, mtime_ms FROM local_track');
        expect(rows).toEqual([{ id: before?.id, title: 'Intro (renamed)', added_at: 1_000, mtime_ms: 2_000 }]);
        expect((await store.track(String(before?.id)))?.title).toBe('Intro (renamed)');
    });

    it('fills a missing title from the file name and a missing artist with Unknown Artist', async () => {
        const { store } = await newStore();
        await store.upsertScan([{ path: '/music/Rock/01 - Some Song.flac', durationMs: 1000, sizeBytes: 1, mtimeMs: 1 }, { path: 'content://media/external/audio/media/42', durationMs: 1000, sizeBytes: 1, mtimeMs: 1 }]);
        const tracks = await store.tracks();
        expect(tracks.map((track) => [track.title, track.artist]).sort()).toEqual([
            ['01 - Some Song', 'Unknown Artist'],
            ['42', 'Unknown Artist']
        ]);
    });

    it('keeps the extracted artwork when a rescan finds none', async () => {
        const { store } = await newStore();
        const base = file('Song', 'Band', 'Album', { path: '/m/s.mp3', artworkPath: '/cache/a.jpg' });
        await store.upsertScan([base]);
        await store.upsertScan([{ ...base, artworkPath: undefined, mtimeMs: 9 }]);
        expect((await store.tracks())[0].artworkPath).toBe('/cache/a.jpg');
    });

    it('reports fingerprints so a scanner can skip unchanged files', async () => {
        const { store } = await newStore();
        await store.upsertScan([file('One', 'A', 'X', { path: '/m/1.mp3', mtimeMs: 7, sizeBytes: 70, artworkPath: '/c.jpg' }), file('Two', 'A', 'X', { path: 'content://other/2' })]);
        expect((await store.fingerprints()).get('/m/1.mp3')).toEqual({ mtimeMs: 7, sizeBytes: 70, artworkPath: '/c.jpg' });
        expect([...(await store.fingerprints('/m/')).keys()]).toEqual(['/m/1.mp3']);
    });

    it('removes the files that vanished, only under the scanned prefix', async () => {
        const { store } = await newStore();
        await store.upsertScan([file('Keep', 'A', 'X', { path: '/m/keep.mp3' }), file('Gone', 'A', 'X', { path: '/m/gone.mp3' }), file('Elsewhere', 'A', 'X', { path: 'content://tree/e' })]);
        expect(await store.removeMissing(new Set(['/m/keep.mp3']), '/m/')).toBe(1);
        expect((await store.tracks()).map((track) => track.title).sort()).toEqual(['Elsewhere', 'Keep']);
        expect(await store.removeMissing(new Set())).toBe(2);
        expect(await store.count()).toBe(0);
    });

    it('sees a new scan in queries made before it', async () => {
        const { store } = await newStore();
        await store.upsertScan([file('Old', 'A', 'X')]);
        expect(await store.count()).toBe(1);
        expect((await store.search('new')).tracks).toEqual([]);
        await store.upsertScan([file('New', 'A', 'X')]);
        expect((await store.search('new')).tracks.map((track) => track.title)).toEqual(['New']);
    });
});

describe('LocalLibraryStore search', () => {
    let store: LocalLibraryStore;
    beforeEach(async () => {
        ({ store } = await newStore());
        await store.upsertScan([
            file('Halo', 'Beyoncé', 'I Am... Sasha Fierce'),
            file('Single Ladies', 'Beyoncé', 'I Am... Sasha Fierce'),
            file('Beyond the Sea', 'Bobby Darin', 'That’s All'),
            file('Dark Side of the Moon', 'Pink Floyd', 'The Dark Side of the Moon'),
            file('Time', 'Pink Floyd', 'The Dark Side of the Moon'),
            file('Café Del Mar', 'Energy 52', undefined)
        ]);
    });

    it('matches accents, case and punctuation', async () => {
        expect((await store.search('BEYONCE')).tracks.map((track) => track.title).sort()).toEqual(['Halo', 'Single Ladies']);
        expect((await store.search('cafe del mar')).tracks.map((track) => track.title)).toEqual(['Café Del Mar']);
        expect((await store.search('thats all')).albums.map((album) => album.title)).toEqual(['That’s All']);
    });

    it('finds artists and albums, and every word must match somewhere', async () => {
        const hits = await store.search('pink floyd');
        expect(hits.artists.map((artist) => artist.name)).toEqual(['Pink Floyd']);
        expect(hits.albums.map((album) => album.title)).toEqual(['The Dark Side of the Moon']);
        expect((await store.search('halo beyonce')).tracks.map((track) => track.title)).toEqual(['Halo']);
        expect((await store.search('halo floyd')).tracks).toEqual([]);
    });

    it('ranks an exact title before a prefix before a contained word', async () => {
        const { store: ranked } = await newStore();
        await ranked.upsertScan([file('Blue Monday', 'A', 'X'), file('Monday', 'B', 'Y'), file('Mondays Child', 'C', 'Z'), file('Sunday Monday', 'D', 'W')]);
        expect((await ranked.search('monday')).tracks.map((track) => track.title)).toEqual(['Monday', 'Mondays Child', 'Blue Monday', 'Sunday Monday']);
    });

    it('honours the limit and returns nothing for a blank query', async () => {
        expect((await store.search('beyonce', 1)).tracks).toHaveLength(1);
        expect(await store.search('   ')).toEqual({ tracks: [], albums: [], artists: [] });
    });
});

describe('LocalLibraryStore albums', () => {
    it('orders an album by disc, then track number, and unnumbered tracks last by title', async () => {
        const { store } = await newStore();
        await store.upsertScan([
            file('Disc 2 Track 1', 'Band', 'Double', { discNumber: 2, trackNumber: 1 }),
            file('Disc 1 Track 2', 'Band', 'Double', { discNumber: 1, trackNumber: 2 }),
            file('Bonus', 'Band', 'Double'),
            file('Disc 1 Track 1', 'Band', 'Double', { discNumber: 1, trackNumber: 1 }),
            file('Another bonus', 'Band', 'Double')
        ]);
        const [summary] = await store.albums();
        const album = await store.album(summary.id);
        expect(album?.tracks.map((track) => track.title)).toEqual(['Disc 1 Track 1', 'Disc 1 Track 2', 'Disc 2 Track 1', 'Another bonus', 'Bonus']);
    });

    it('groups by album artist so guest artists do not split the album', async () => {
        const { store } = await newStore();
        await store.upsertScan([
            file('One', 'Band', 'Album', { albumArtist: 'Band', trackNumber: 1, year: 2001 }),
            file('Two', 'Band feat. Guest', 'Album', { albumArtist: 'Band', trackNumber: 2, year: 2001 }),
            file('Three', 'Guest; Band', 'Album', { albumArtist: 'Band', trackNumber: 3 })
        ]);
        const albums = await store.albums();
        expect(albums).toHaveLength(1);
        expect(albums[0]).toMatchObject({ title: 'Album', artist: 'Band', compilation: false, year: 2001 });
        expect(albums[0].tracks).toHaveLength(3);
    });

    it('groups untagged tracks of one artist, and keeps two artists’ same-named albums apart', async () => {
        const { store } = await newStore();
        await store.upsertScan([
            file('A1', 'Artist A', 'Greatest Hits', { trackNumber: 1 }),
            file('A2', 'Artist A feat. Someone', 'Greatest Hits', { trackNumber: 2 }),
            file('B1', 'Artist B', 'Greatest Hits', { trackNumber: 1 }),
            file('B2', 'Artist B', 'Greatest Hits', { trackNumber: 2 })
        ]);
        const albums = await store.albums();
        expect(albums.map((album) => [album.artist, album.tracks.length, album.compilation]).sort()).toEqual([
            ['Artist A', 2, false],
            ['Artist B', 2, false]
        ]);
    });

    it('turns untagged tracks of many artists with distinct track numbers into one compilation', async () => {
        const { store } = await newStore();
        await store.upsertScan([
            file('Song 1', 'Artist A', 'Now 99', { trackNumber: 1 }),
            file('Song 2', 'Artist B', 'Now 99', { trackNumber: 2 }),
            file('Song 3', 'Artist C', 'Now 99', { trackNumber: 3 }),
            file('Song 4', 'Artist D', 'Now 99', { trackNumber: 4 })
        ]);
        const albums = await store.albums();
        expect(albums).toHaveLength(1);
        expect(albums[0]).toMatchObject({ title: 'Now 99', artist: 'Various Artists', compilation: true });
        expect(albums[0].id).toBe('now 99|');
    });

    it('treats a Various Artists album artist as a compilation and merges it with untagged siblings', async () => {
        const { store } = await newStore();
        await store.upsertScan([
            file('T1', 'Artist A', 'Mix', { albumArtist: 'Various Artists', trackNumber: 1 }),
            file('T2', 'Artist B', 'Mix', { albumArtist: 'VA', trackNumber: 2 })
        ]);
        const albums = await store.albums();
        expect(albums).toHaveLength(1);
        expect(albums[0].compilation).toBe(true);
    });

    it('returns null for an unknown album and skips tracks that have no album', async () => {
        const { store } = await newStore();
        await store.upsertScan([file('Loose', 'Band', undefined)]);
        expect(await store.albums()).toEqual([]);
        expect(await store.album('nope|nope')).toBeNull();
    });
});

describe('LocalLibraryStore artists', () => {
    let store: LocalLibraryStore;
    beforeEach(async () => {
        ({ store } = await newStore());
        await store.upsertScan([
            file('Come Together', 'The Beatles', 'Abbey Road', { albumArtist: 'The Beatles', trackNumber: 1, year: 1969, genre: 'Rock' }),
            file('Something', 'The Beatles', 'Abbey Road', { albumArtist: 'The Beatles', trackNumber: 2, year: 1969, genre: 'Rock' }),
            file('Help!', 'The Beatles', 'Help!', { albumArtist: 'The Beatles', trackNumber: 1, year: 1965, genre: 'Rock' }),
            file('Imagine', 'John Lennon', 'Imagine', { albumArtist: 'John Lennon', trackNumber: 1, year: 1971, genre: 'Rock;Pop' }),
            file('Jolene', 'Dolly Parton', 'Jolene', { albumArtist: 'Dolly Parton', trackNumber: 1, genre: 'Country' }),
            file('Song 1', 'The Beatles', 'Soundtrack', { trackNumber: 1 }),
            file('Song 2', 'Artist B', 'Soundtrack', { trackNumber: 2 }),
            file('Song 3', 'Artist C', 'Soundtrack', { trackNumber: 3 })
        ]);
    });

    it('lists artists without the leading article and counts what they have', async () => {
        const artists = await store.artists();
        expect(artists.map((artist) => artist.name)).toEqual(['Artist B', 'Artist C', 'The Beatles', 'Dolly Parton', 'John Lennon']);
        expect(artists.find((artist) => artist.id === 'beatles')).toMatchObject({ trackCount: 4, albumCount: 3 });
    });

    it('builds the page: tracks, albums newest first (compilation appearances included)', async () => {
        const detail = await store.artist('beatles');
        expect(detail?.artist.name).toBe('The Beatles');
        expect(detail?.tracks.map((track) => track.title).sort()).toEqual(['Come Together', 'Help!', 'Something', 'Song 1']);
        expect(detail?.albums.map((album) => album.title)).toEqual(['Abbey Road', 'Help!', 'Soundtrack']);
        expect(await store.artist('nobody')).toBeNull();
    });

    it('suggests artists that share genres or an album', async () => {
        const detail = await store.artist('beatles');
        expect(detail?.similar.map((artist) => artist.name)).toEqual(['Artist B', 'Artist C', 'John Lennon']);
        expect((await store.artist('dolly parton'))?.similar).toEqual([]);
    });
});

describe('LocalLibraryStore radio', () => {
    it('mixes the seed’s artist and genre, never the seed, without repeats', async () => {
        const { store } = await newStore();
        await store.upsertScan([
            file('Seed', 'Band', 'A', { genre: 'Rock' }),
            file('Same artist 1', 'Band', 'A', { genre: 'Pop' }),
            file('Same artist 2', 'Band', 'B', { genre: 'Pop' }),
            file('Same genre 1', 'Other', 'C', { genre: 'Rock' }),
            file('Same genre 2', 'Another', 'D', { genre: 'rock' }),
            file('Unrelated', 'Far', 'E', { genre: 'Jazz' })
        ]);
        const seed = (await store.search('seed')).tracks[0];
        const radio = await store.radio({ kind: 'track', id: seed.id }, 50, () => 0.3);
        const titles = radio.map((track) => track.title);
        expect(titles.sort()).toEqual(['Same artist 1', 'Same artist 2', 'Same genre 1', 'Same genre 2']);
        expect(new Set(radio.map((track) => track.id)).size).toBe(radio.length);
    });

    it('shuffles with the given random and honours the limit', async () => {
        const { store } = await newStore();
        await store.upsertScan(Array.from({ length: 12 }, (_, index) => file(`Song ${index}`, 'Band', 'A', { genre: 'Rock' })));
        const seed = (await store.search('song 0')).tracks[0];
        const first = await store.radio({ kind: 'track', id: seed.id }, 5, () => 0.1);
        const second = await store.radio({ kind: 'track', id: seed.id }, 5, () => 0.9);
        expect(first).toHaveLength(5);
        expect(first.map((track) => track.id)).not.toEqual(second.map((track) => track.id));
    });

    it('seeds from an artist or an album too, and from an unknown seed gives nothing', async () => {
        const { store } = await newStore();
        await store.upsertScan([file('One', 'Band', 'A', { genre: 'Rock' }), file('Two', 'Band', 'A', { genre: 'Rock' }), file('Three', 'Other', 'B', { genre: 'Rock' })]);
        const [album] = await store.albums();
        expect(await store.radio({ kind: 'artist', id: 'band' }, 10)).toHaveLength(3);
        expect((await store.radio({ kind: 'album', id: album.id }, 10)).map((track) => track.title)).toEqual(['Three']);
        expect(await store.radio({ kind: 'track', id: 'missing' }, 10)).toEqual([]);
    });
});

describe('LocalSource', () => {
    async function newSource(exists?: (path: string) => Promise<boolean>) {
        const { store } = await newStore();
        await store.upsertScan([
            file('Come Together', 'The Beatles', 'Abbey Road', { albumArtist: 'The Beatles', trackNumber: 1, discNumber: 1, year: 1969, genre: 'Rock', codec: 'flac', bitrateKbps: 900, sampleRateHz: 44_100, bitDepth: 16, artworkPath: '/cache/abbey.jpg', path: '/music/abbey/01.flac' }),
            file('Something', 'The Beatles', 'Abbey Road', { albumArtist: 'The Beatles', trackNumber: 2, discNumber: 1, year: 1969, genre: 'Rock', artworkPath: '/cache/abbey.jpg', path: 'content://media/external/audio/media/7', codec: 'mp3' }),
            file('Imagine', 'John Lennon', 'Imagine', { albumArtist: 'John Lennon', genre: 'Rock' })
        ]);
        return { store, source: new LocalSource(store, { random: () => 0.5, exists }) };
    }

    it('maps a search to the model, with ids that open the pages', async () => {
        const { source } = await newSource();
        const results = await source.search('beatles');
        expect(results.tracks.map((track) => track.title).sort()).toEqual(['Come Together', 'Something']);
        const [track] = results.tracks.filter((candidate) => candidate.title === 'Come Together');
        expect(track).toMatchObject({
            kind: 'track',
            artists: [{ name: 'The Beatles', refs: [{ source: 'local', id: 'beatles' }] }],
            album: { title: 'Abbey Road', refs: [{ source: 'local', id: 'abbey road|beatles' }] },
            durationMs: 180_000,
            trackNumber: 1,
            discNumber: 1,
            artwork: { url: '/cache/abbey.jpg' }
        });
        expect(track.refs).toEqual([{ source: 'local', id: expect.any(String), quality: { codec: 'flac', bitrateKbps: 900, sampleRateHz: 44_100, bitDepth: 16, tier: 'max' } }]);
        expect(results.artists.map((artist) => artist.name)).toEqual(['The Beatles']);
        expect(results.albums[0]).toMatchObject({ kind: 'album', title: 'Abbey Road', trackCount: 2, releaseDate: '1969', type: 'album', refs: [{ source: 'local', id: 'abbey road|beatles' }] });
        expect(results.playlists).toEqual([]);
    });

    it('serves artist and album pages from the ids it handed out', async () => {
        const { source } = await newSource();
        const artistPage = await source.artist('beatles');
        expect(artistPage.artist).toMatchObject({ kind: 'artist', name: 'The Beatles', refs: [{ source: 'local', id: 'beatles' }] });
        expect(artistPage.topTracks).toHaveLength(2);
        expect(artistPage.albums.map((album) => album.title)).toEqual(['Abbey Road']);
        expect(artistPage.similar.map((artist) => artist.name)).toEqual(['John Lennon']);
        const albumPage = await source.album('abbey road|beatles');
        expect(albumPage.tracks.map((track) => track.title)).toEqual(['Come Together', 'Something']);
        await expect(source.artist('unknown')).rejects.toThrow();
        await expect(source.album('unknown|x')).rejects.toThrow();
        await expect(source.playlist('x')).rejects.toThrow();
        expect(await source.home()).toEqual([]);
    });

    it('builds a radio from a track, an album or an artist entity', async () => {
        const { source } = await newSource();
        const [seed] = (await source.search('come together')).tracks;
        expect((await source.radio(seed)).map((track) => track.title).sort()).toEqual(['Imagine', 'Something']);
        const [artist] = (await source.search('lennon')).artists;
        expect((await source.radio(artist)).map((track) => track.title).sort()).toEqual(['Imagine', 'Come Together', 'Something'].sort());
        const [album] = (await source.search('imagine')).albums;
        expect((await source.radio(album)).map((track) => track.title).sort()).toEqual(['Come Together', 'Something']);
    });

    it('resolves a stream to the file path or content uri as a progressive stream', async () => {
        const { source } = await newSource();
        const tracks = (await source.search('beatles')).tracks;
        const flac = tracks.find((track) => track.title === 'Come Together');
        const mp3 = tracks.find((track) => track.title === 'Something');
        expect(await source.resolveStream(flac!.refs[0], { maxTier: 'high' })).toMatchObject({ url: '/music/abbey/01.flac', kind: 'progressive', mimeType: 'audio/flac', quality: { codec: 'flac' } });
        expect(await source.resolveStream(mp3!.refs[0], { maxTier: 'high' })).toMatchObject({ url: 'content://media/external/audio/media/7', kind: 'progressive', mimeType: 'audio/mpeg' });
    });

    it('fails with a StreamError when the track is unknown or its file is gone, so the hub falls back', async () => {
        const { source } = await newSource(async (path) => !path.endsWith('.flac'));
        const flac = (await source.search('come together')).tracks[0];
        await expect(source.resolveStream(flac.refs[0], { maxTier: 'high' })).rejects.toMatchObject({ name: 'StreamError', reason: 'unavailable' });
        await expect(source.resolveStream({ source: 'local', id: 'nope' }, { maxTier: 'high' })).rejects.toBeInstanceOf(StreamError);
    });
});
