import { describe, expect, it } from 'vitest';
import type { SourceRef, Track } from '../model/types';
import { track } from '../testkit';
import { findLocalCopies, isSameRecording, offlineCaption, type LocalCopyOptions, type LocalCopyPorts, type LocalFile } from './localCopy';

let counter = 0;

function localFile(title: string, artist: string, durationMs: number, overrides: Partial<Track> = {}, extra: Partial<LocalFile> = {}): LocalFile {
    counter++;
    return { track: track('local', title, artist, { durationMs, refs: [{ source: 'local', id: `file-${counter}` }], ...overrides }), ...extra };
}

interface Fakes {
    downloads?: Record<string, LocalFile>;
    library?: LocalFile[];
    links?: Record<string, SourceRef[]>;
}

function ports(fakes: Fakes = {}): LocalCopyPorts {
    return {
        download: async (ref) => fakes.downloads?.[`${ref.source}:${ref.id}`],
        library: async () => fakes.library ?? [],
        counterparts: async (ref) => fakes.links?.[`${ref.source}:${ref.id}`] ?? []
    };
}

const ON: LocalCopyOptions = { offlineFirst: true, preferLocalLibrary: true };

describe('isSameRecording', () => {
    const streamed = track('tidal', 'Opening', 'Test Band', { durationMs: 200_000 });

    it('matches the same title and artist within 3 seconds', () => {
        expect(isSameRecording(streamed, localFile('Opening', 'Test Band', 202_900).track)).toBe(true);
    });

    it('ignores edition text, case and accents', () => {
        const remaster = track('tidal', 'Opéning (Remastered 2011)', 'TEST BAND', { durationMs: 200_000 });
        expect(isSameRecording(remaster, localFile('opening', 'Test Band', 200_500).track)).toBe(true);
    });

    it('does not match a longer duration', () => {
        expect(isSameRecording(streamed, localFile('Opening', 'Test Band', 203_100).track)).toBe(false);
    });

    it('does not match a live version of the song', () => {
        expect(isSameRecording(streamed, localFile('Opening (Live)', 'Test Band', 200_000).track)).toBe(false);
    });

    it('does not match another artist', () => {
        expect(isSameRecording(streamed, localFile('Opening', 'Other Band', 200_000).track)).toBe(false);
    });

    it('matches on ISRC even when the tags and the length differ', () => {
        const withCode = track('tidal', 'Opening', 'Test Band', { durationMs: 200_000, isrc: 'GB-AAA-24-00001' });
        expect(isSameRecording(withCode, localFile('Opening (Album Version)', 'T. Band', 230_000, { isrc: 'GBAAA2400001' }).track)).toBe(true);
    });

    it('matches on MusicBrainz id', () => {
        const withId = track('tidal', 'Opening', 'Test Band', { mbid: 'mb-1' });
        expect(isSameRecording(withId, localFile('Intro', 'Someone', 90_000, { mbid: 'mb-1' }).track)).toBe(true);
    });

    it('needs both durations when only the tags agree', () => {
        expect(isSameRecording(streamed, localFile('Opening', 'Test Band', 0).track)).toBe(false);
    });
});

describe('findLocalCopies', () => {
    const streamed = track('tidal', 'Opening', 'Test Band', { durationMs: 200_000 });

    it('finds nothing when the master switch is off', async () => {
        const copy = localFile('Opening', 'Test Band', 200_000);
        const found = await findLocalCopies(streamed, ports({ library: [copy], downloads: { [`tidal:${streamed.refs[0].id}`]: copy } }), { offlineFirst: false, preferLocalLibrary: true });
        expect(found).toEqual([]);
    });

    it('returns the download of the track own ref as downloaded', async () => {
        const copy = localFile('Opening', 'Test Band', 200_000);
        const found = await findLocalCopies(streamed, ports({ downloads: { [`tidal:${streamed.refs[0].id}`]: copy } }), ON);
        expect(found).toEqual([{ kind: 'downloaded', ref: { ...copy.track.refs[0], origin: 'tidal' } }]);
    });

    it('finds a download made from another source through the entity links', async () => {
        const youtube = track('youtube', 'Opening', 'Test Band');
        const copy = localFile('Opening', 'Test Band', 200_000);
        const tidalRef: SourceRef = { source: 'tidal', id: 'T1' };
        const found = await findLocalCopies(youtube, ports({ links: { [`youtube:${youtube.refs[0].id}`]: [tidalRef] }, downloads: { 'tidal:T1': copy } }), ON);
        expect(found.map((item) => item.kind)).toEqual(['downloaded']);
        expect(found[0].ref.origin).toBe('tidal');
    });

    it('finds a scanned file of the same recording, a downloaded copy first', async () => {
        const scanned = localFile('Opening', 'Test Band', 200_800);
        const downloaded = localFile('Opening', 'Test Band', 200_000, {}, { downloaded: true, origin: 'youtube' });
        const found = await findLocalCopies(streamed, ports({ library: [scanned, downloaded] }), ON);
        expect(found.map((item) => item.kind)).toEqual(['downloaded', 'library']);
        expect(found[0].ref.id).toBe(downloaded.track.refs[0].id);
    });

    it('does not offer one file twice when download and library both hold it', async () => {
        const copy = localFile('Opening', 'Test Band', 200_000, {}, { downloaded: true });
        const found = await findLocalCopies(streamed, ports({ downloads: { [`tidal:${streamed.refs[0].id}`]: copy }, library: [copy] }), ON);
        expect(found).toHaveLength(1);
    });

    it('skips the scanned library when preferLocalLibrary is off, keeps downloads', async () => {
        const scanned = localFile('Opening', 'Test Band', 200_000);
        const downloaded = localFile('Opening', 'Test Band', 200_000, {}, { downloaded: true });
        const found = await findLocalCopies(streamed, ports({ library: [scanned, downloaded] }), { offlineFirst: true, preferLocalLibrary: false });
        expect(found.map((item) => item.kind)).toEqual(['downloaded']);
    });

    it('rejects a live version and a different cut', async () => {
        const found = await findLocalCopies(streamed, ports({ library: [localFile('Opening (Live)', 'Test Band', 200_000), localFile('Opening', 'Test Band', 310_000)] }), ON);
        expect(found).toEqual([]);
    });

    it('puts an ISRC match before a tag match', async () => {
        const withCode = track('tidal', 'Opening', 'Test Band', { durationMs: 200_000, isrc: 'GBAAA2400001' });
        const tagged = localFile('Opening', 'Test Band', 200_000);
        const coded = localFile('Opening', 'Test Band', 201_500, { isrc: 'GBAAA2400001' });
        const found = await findLocalCopies(withCode, ports({ library: [tagged, coded] }), ON);
        expect(found.map((item) => item.ref.id)).toEqual([coded.track.refs[0].id, tagged.track.refs[0].id]);
    });

    it('ignores a track that is already a local file', async () => {
        const local = track('local', 'Opening', 'Test Band');
        expect(await findLocalCopies(local, ports({ library: [localFile('Opening', 'Test Band', 200_000)] }), ON)).toEqual([]);
    });
});

describe('offlineCaption', () => {
    it('tells where the copy comes from', () => {
        expect(offlineCaption('downloaded')).toBe('Offline · downloaded copy');
        expect(offlineCaption('library')).toBe('Offline · file on this device');
        expect(offlineCaption(undefined)).toBeUndefined();
    });
});
