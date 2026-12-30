import { artistKey, foldText } from '~/core/match/normalize';
import type { LocalAlbumGroup, LocalArtistDetail, LocalArtistSummary, LocalSearchHits, LocalSeed, LocalTrackRow } from './types';

export const VARIOUS_ARTISTS = 'Various Artists';
const GUEST_SPLIT = /\s*;\s*|\s+\/\s+|\s+(?:feat\.?|ft\.?|featuring)\s+/i;
const VARIOUS = new Set(['various artists', 'various', 'va', 'v a', 'compilation']);
const SIMILAR_LIMIT = 12;

/** `Band feat. Guest; Other` is three artists, the first one leads. */
export function splitArtists(artist: string): string[] {
    return artist
        .split(GUEST_SPLIT)
        .map((name) => name.trim())
        .filter(Boolean);
}

/** Folded key of a name, the lower-cased name when folding leaves nothing (`!!!`). */
function keyOf(text: string): string {
    return artistKey(text) || text.trim().toLowerCase();
}

/** For matching only: `That’s` and `thats` are the same word. */
function fold(text: string): string {
    return foldText(text.replace(/['’‘`]/g, ''));
}

function albumKeyOf(album: string): string {
    return foldText(album) || album.trim().toLowerCase();
}

function genresOf(genre: string | undefined): string[] {
    return (genre ?? '')
        .split(/[;/]/)
        .map((name) => foldText(name))
        .filter(Boolean);
}

function compareTracks(first: LocalTrackRow, second: LocalTrackRow): number {
    const numbered = (track: LocalTrackRow) => (track.trackNumber === undefined ? 1 : 0);
    return (
        numbered(first) - numbered(second) || (first.discNumber ?? 1) - (second.discNumber ?? 1) || (first.trackNumber ?? 0) - (second.trackNumber ?? 0) || first.title.localeCompare(second.title) || first.path.localeCompare(second.path)
    );
}

interface Entry {
    track: LocalTrackRow;
    title: string;
    artist: string;
    album: string;
    albumArtist: string;
    artistKeys: string[];
    genres: string[];
}

function score(query: string, folded: string): number {
    if (folded === query) {
        return 100;
    }
    if (folded.startsWith(query)) {
        return 80;
    }
    if (` ${folded}`.includes(` ${query}`)) {
        return 60;
    }
    return folded.includes(query) ? 40 : 0;
}

/** Everything `LocalLibraryStore` answers, computed in memory from the rows: folding and grouping cannot be done by SQLite, and a personal library is a few tens of thousands of light rows. */
export class LocalIndex {
    private readonly entries: Entry[];
    private readonly byId = new Map<string, Entry>();
    private readonly groups: LocalAlbumGroup[] = [];
    private readonly groupById = new Map<string, LocalAlbumGroup>();
    private readonly groupOfTrack = new Map<string, LocalAlbumGroup>();
    private readonly artistList: LocalArtistSummary[] = [];
    private readonly artistById = new Map<string, LocalArtistSummary>();
    private readonly tracksByArtist = new Map<string, Entry[]>();
    private readonly genresByArtist = new Map<string, Set<string>>();

    constructor(rows: readonly LocalTrackRow[]) {
        this.entries = rows.map((track) => ({
            track,
            title: fold(track.title),
            artist: fold(track.artist),
            album: fold(track.album ?? ''),
            albumArtist: foldText(track.albumArtist ?? ''),
            artistKeys: [...new Set([...splitArtists(track.artist), ...splitArtists(track.albumArtist ?? '')].map(keyOf))],
            genres: genresOf(track.genre)
        }));
        for (const entry of this.entries) {
            this.byId.set(entry.track.id, entry);
        }
        this.buildAlbums();
        this.buildArtists();
    }

    get count(): number {
        return this.entries.length;
    }

    track(id: string): LocalTrackRow | null {
        return this.byId.get(id)?.track ?? null;
    }

    tracks(): LocalTrackRow[] {
        return this.entries.map((entry) => entry.track).sort((first, second) => first.title.localeCompare(second.title) || compareTracks(first, second));
    }

    albums(): LocalAlbumGroup[] {
        return [...this.groups].sort((first, second) => first.title.localeCompare(second.title) || first.artist.localeCompare(second.artist));
    }

    album(id: string): LocalAlbumGroup | null {
        return this.groupById.get(id) ?? null;
    }

    albumOf(track: LocalTrackRow): LocalAlbumGroup | undefined {
        return this.groupOfTrack.get(track.id);
    }

    artists(): LocalArtistSummary[] {
        return [...this.artistList];
    }

    artist(id: string): LocalArtistDetail | null {
        const artist = this.artistById.get(id);
        if (!artist) {
            return null;
        }
        const entries = this.tracksByArtist.get(id) ?? [];
        const tracks = entries.map((entry) => entry.track).sort(compareTracks);
        const trackIds = new Set(tracks.map((track) => track.id));
        const albums = this.groups.filter((group) => group.artistId === id || group.tracks.some((track) => trackIds.has(track.id))).sort((first, second) => (second.year ?? 0) - (first.year ?? 0) || first.title.localeCompare(second.title));
        return { artist, tracks, albums, similar: this.similarTo(id) };
    }

    search(query: string, limit: number): LocalSearchHits {
        const folded = fold(query);
        if (!folded) {
            return { tracks: [], albums: [], artists: [] };
        }
        const words = folded.split(' ');
        const rank = (fields: readonly { text: string; weight: number }[]) => {
            const best = Math.max(...fields.map((field) => score(folded, field.text) * field.weight));
            if (best > 0) {
                return best;
            }
            const joined = fields.map((field) => field.text).join(' ');
            return words.every((word) => joined.includes(word)) ? 20 : 0;
        };
        const top = <T>(items: readonly T[], rate: (item: T) => number, label: (item: T) => string): T[] =>
            items
                .map((item) => ({ item, points: rate(item) }))
                .filter((candidate) => candidate.points > 0)
                .sort((first, second) => second.points - first.points || label(first.item).localeCompare(label(second.item)))
                .slice(0, limit)
                .map((candidate) => candidate.item);
        return {
            tracks: top(
                this.entries,
                (entry) =>
                    rank([
                        { text: entry.title, weight: 1 },
                        { text: entry.artist, weight: 0.7 },
                        { text: entry.album, weight: 0.5 }
                    ]),
                (entry) => entry.track.title
            ).map((entry) => entry.track),
            albums: top(
                this.groups,
                (group) =>
                    rank([
                        { text: fold(group.title), weight: 1 },
                        { text: fold(group.artist), weight: 0.6 }
                    ]),
                (group) => group.title
            ),
            artists: top(
                this.artistList,
                (artist) => rank([{ text: fold(artist.name), weight: 1 }]),
                (artist) => artist.name
            )
        };
    }

    radio(seed: LocalSeed, limit: number, random: () => number): LocalTrackRow[] {
        const source = this.seedTracks(seed);
        if (!source.length) {
            return [];
        }
        // an artist radio plays that artist; a track or album radio plays what is around it
        const excluded = new Set(seed.kind === 'artist' ? [] : source.map((track) => track.id));
        const artistIds = new Set(source.flatMap((track) => this.byId.get(track.id)?.artistKeys.slice(0, 1) ?? []));
        const genres = new Set(source.flatMap((track) => this.byId.get(track.id)?.genres ?? []));
        const sameArtist: LocalTrackRow[] = [];
        const sameGenre: LocalTrackRow[] = [];
        for (const entry of this.entries) {
            if (excluded.has(entry.track.id)) {
                continue;
            }
            if (entry.artistKeys.some((key) => artistIds.has(key))) {
                sameArtist.push(entry.track);
            } else if (entry.genres.some((genre) => genres.has(genre))) {
                sameGenre.push(entry.track);
            }
        }
        const first = shuffle(sameArtist, random);
        const second = shuffle(sameGenre, random);
        const mixed: LocalTrackRow[] = [];
        for (let index = 0; mixed.length < limit && (index < first.length || index < second.length); index++) {
            for (const list of [first, second]) {
                if (index < list.length && mixed.length < limit) {
                    mixed.push(list[index]);
                }
            }
        }
        return mixed;
    }

    private seedTracks(seed: LocalSeed): LocalTrackRow[] {
        if (seed.kind === 'track') {
            const track = this.track(seed.id);
            return track ? [track] : [];
        }
        if (seed.kind === 'album') {
            return this.groupById.get(seed.id)?.tracks ?? [];
        }
        return (this.tracksByArtist.get(seed.id) ?? []).map((entry) => entry.track);
    }

    private buildAlbums() {
        const byAlbum = new Map<string, Entry[]>();
        for (const entry of this.entries) {
            if (entry.track.album?.trim()) {
                const key = albumKeyOf(entry.track.album);
                byAlbum.set(key, [...(byAlbum.get(key) ?? []), entry]);
            }
        }
        for (const [albumKey, entries] of byAlbum) {
            const untagged = entries.filter((entry) => !entry.track.albumArtist?.trim());
            const variousTagged = entries.some((entry) => VARIOUS.has(entry.albumArtist));
            const compilationUntagged = (variousTagged && untagged.length > 0) || this.looksLikeCompilation(untagged);
            const grouped = new Map<string, Entry[]>();
            for (const entry of entries) {
                const tagged = entry.track.albumArtist?.trim();
                const artistId = tagged ? (VARIOUS.has(entry.albumArtist) ? '' : keyOf(tagged)) : compilationUntagged ? '' : keyOf(splitArtists(entry.track.artist)[0] ?? entry.track.artist);
                grouped.set(artistId, [...(grouped.get(artistId) ?? []), entry]);
            }
            for (const [artistId, members] of grouped) {
                const tracks = members.map((entry) => entry.track).sort(compareTracks);
                const lead = members.find((entry) => entry.track.albumArtist?.trim())?.track.albumArtist?.trim() ?? splitArtists(tracks[0].artist)[0] ?? tracks[0].artist;
                const years = tracks.flatMap((track) => (track.year ? [track.year] : []));
                const group: LocalAlbumGroup = {
                    id: `${albumKey}|${artistId}`,
                    title: (tracks[0].album ?? '').trim(),
                    artist: artistId === '' ? VARIOUS_ARTISTS : lead,
                    artistId,
                    compilation: artistId === '',
                    year: years.length ? Math.min(...years) : undefined,
                    artworkPath: tracks.find((track) => track.artworkPath)?.artworkPath,
                    tracks
                };
                this.groups.push(group);
                this.groupById.set(group.id, group);
                tracks.forEach((track) => this.groupOfTrack.set(track.id, group));
            }
        }
    }

    /** Untagged tracks of three or more artists, none of them most of the album, with no track number twice: two artists' "Greatest Hits" both have a track 1. */
    private looksLikeCompilation(untagged: readonly Entry[]): boolean {
        const counts = new Map<string, number>();
        const positions = new Set<string>();
        for (const entry of untagged) {
            if (entry.track.trackNumber === undefined) {
                return false;
            }
            const position = `${entry.track.discNumber ?? 1}-${entry.track.trackNumber}`;
            if (positions.has(position)) {
                return false;
            }
            positions.add(position);
            const lead = keyOf(splitArtists(entry.track.artist)[0] ?? entry.track.artist);
            counts.set(lead, (counts.get(lead) ?? 0) + 1);
        }
        return counts.size >= 3 && Math.max(...counts.values()) / untagged.length <= 0.6;
    }

    private buildArtists() {
        const names = new Map<string, Map<string, number>>();
        for (const entry of this.entries) {
            const raw = [...splitArtists(entry.track.artist), ...splitArtists(entry.track.albumArtist ?? '')].filter((name) => !VARIOUS.has(foldText(name)));
            for (const name of raw) {
                const key = keyOf(name);
                const spellings = names.get(key) ?? new Map<string, number>();
                spellings.set(name, (spellings.get(name) ?? 0) + 1);
                names.set(key, spellings);
            }
            for (const key of new Set(raw.map(keyOf))) {
                this.tracksByArtist.set(key, [...(this.tracksByArtist.get(key) ?? []), entry]);
                const genres = this.genresByArtist.get(key) ?? new Set<string>();
                entry.genres.forEach((genre) => genres.add(genre));
                this.genresByArtist.set(key, genres);
            }
        }
        for (const [key, spellings] of names) {
            const entries = this.tracksByArtist.get(key) ?? [];
            const name = [...spellings.entries()].sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0]))[0][0];
            const albums = this.groups.filter((group) => group.artistId === key || group.tracks.some((track) => entries.some((entry) => entry.track.id === track.id)));
            const summary: LocalArtistSummary = { id: key, name, trackCount: entries.length, albumCount: albums.length, artworkPath: albums.find((group) => group.artworkPath)?.artworkPath ?? entries.find((entry) => entry.track.artworkPath)?.track.artworkPath };
            this.artistList.push(summary);
            this.artistById.set(key, summary);
        }
        this.artistList.sort((first, second) => first.id.localeCompare(second.id));
    }

    private similarTo(id: string): LocalArtistSummary[] {
        const own = this.genresByArtist.get(id) ?? new Set<string>();
        const ownTracks = new Set((this.tracksByArtist.get(id) ?? []).map((entry) => entry.track.id));
        const scores = new Map<string, number>();
        for (const group of this.groups) {
            if (group.tracks.some((track) => ownTracks.has(track.id))) {
                for (const other of new Set(group.tracks.flatMap((track) => this.byId.get(track.id)?.artistKeys ?? []))) {
                    scores.set(other, (scores.get(other) ?? 0) + 2);
                }
            }
        }
        for (const [other, genres] of this.genresByArtist) {
            const shared = [...genres].filter((genre) => own.has(genre)).length;
            if (shared) {
                scores.set(other, (scores.get(other) ?? 0) + shared / (own.size + genres.size - shared));
            }
        }
        scores.delete(id);
        return [...scores.entries()]
            .sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0]))
            .slice(0, SIMILAR_LIMIT)
            .flatMap(([other]) => this.artistById.get(other) ?? []);
    }
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
        const target = Math.floor(random() * (index + 1));
        [result[index], result[target]] = [result[target], result[index]];
    }
    return result;
}
