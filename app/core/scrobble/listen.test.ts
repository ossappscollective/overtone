import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { MIN_SCROBBLE_TRACK_MS, listenOf, scrobbleThresholdMs, shouldScrobble, toPayload } from './listen';

describe('scrobble rules', () => {
    it('submits after half of the track, at most four minutes', () => {
        expect(scrobbleThresholdMs(200_000)).toBe(100_000);
        expect(scrobbleThresholdMs(600_000)).toBe(240_000);
        expect(scrobbleThresholdMs(480_000)).toBe(240_000);
    });

    it('waits four minutes when the length is unknown', () => {
        expect(scrobbleThresholdMs(0)).toBe(240_000);
    });

    it('never scrobbles a track shorter than 30 seconds', () => {
        const short = track('tidal', 'Jingle', 'Anyone', { durationMs: MIN_SCROBBLE_TRACK_MS - 1 });
        expect(shouldScrobble(short, MIN_SCROBBLE_TRACK_MS - 1)).toBe(false);
        expect(shouldScrobble({ ...short, durationMs: MIN_SCROBBLE_TRACK_MS }, MIN_SCROBBLE_TRACK_MS)).toBe(true);
    });

    it('needs the threshold to be reached', () => {
        const song = track('tidal', 'Song', 'Band', { durationMs: 200_000 });
        expect(shouldScrobble(song, 99_999)).toBe(false);
        expect(shouldScrobble(song, 100_000)).toBe(true);
    });

    it('scrobbles a track of unknown length after four minutes', () => {
        const song = track('youtube', 'Song', 'Band', { durationMs: 0 });
        expect(shouldScrobble(song, 239_999)).toBe(false);
        expect(shouldScrobble(song, 240_000)).toBe(true);
    });
});

describe('listen', () => {
    const song = track('tidal', 'Blue Monday', 'New Order', {
        durationMs: 449_000,
        isrc: 'GBAAA8300001',
        mbid: '11111111-1111-1111-1111-111111111111',
        album: { title: 'Power, Corruption & Lies', refs: [] },
        artists: [{ name: 'New Order', mbid: '22222222-2222-2222-2222-222222222222', refs: [] }],
        refs: [{ source: 'tidal', id: '123' }]
    });

    it('turns the start time into whole seconds', () => {
        expect(listenOf(song, 1_700_000_000_999).listenedAt).toBe(1_700_000_000);
    });

    it('is keyed by start second and recording, the same song twice in a row is two listens', () => {
        const first = listenOf(song, 1_700_000_000_000);
        const second = listenOf(song, 1_700_000_500_000);
        expect(first.key).not.toBe(second.key);
        expect(listenOf(song, 1_700_000_000_400).key).toBe(first.key);
    });

    it('builds the ListenBrainz payload with what the track knows', () => {
        expect(toPayload(listenOf(song, 1_700_000_000_000))).toEqual({
            listened_at: 1_700_000_000,
            track_metadata: {
                artist_name: 'New Order',
                track_name: 'Blue Monday',
                release_name: 'Power, Corruption & Lies',
                additional_info: {
                    media_player: 'musicplayer',
                    submission_client: 'musicplayer',
                    music_service: 'tidal.com',
                    origin_url: 'https://tidal.com/browse/track/123',
                    duration_ms: 449_000,
                    isrc: 'GBAAA8300001',
                    recording_mbid: '11111111-1111-1111-1111-111111111111',
                    artist_mbids: ['22222222-2222-2222-2222-222222222222']
                }
            }
        });
    });

    it('leaves out what is unknown and the time of a playing now', () => {
        const bare = track('local', 'Untitled', 'Nobody', { durationMs: 0, refs: [{ source: 'local', id: '5' }] });
        expect(toPayload(listenOf(bare, 1_700_000_000_000), { playingNow: true })).toEqual({
            track_metadata: { artist_name: 'Nobody', track_name: 'Untitled', additional_info: { media_player: 'musicplayer', submission_client: 'musicplayer' } }
        });
    });

    it('joins several artists, names the downloaded copy by its origin', () => {
        const copy = track('local', 'Duet', 'A', { artists: [{ name: 'A', refs: [] }, { name: 'B', refs: [] }], refs: [{ source: 'local', id: '1', origin: 'youtube' }] });
        const payload = toPayload(listenOf(copy, 1_700_000_000_000));
        expect(payload.track_metadata.artist_name).toBe('A, B');
        expect(payload.track_metadata.additional_info?.music_service).toBe('music.youtube.com');
    });
});
