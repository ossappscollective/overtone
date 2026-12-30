import { describe, expect, it } from 'vitest';
import type { DownloadItem } from '../download/DownloadManager';
import type { SourceRef } from '../model/types';
import { StreamError } from '../source';
import { track } from '../testkit';
import { backupSource, fallbackCaption, trackDownloadState } from './nowPlayingInfo';

const tidalRef: SourceRef = { source: 'tidal', id: 't1' };
const youtubeRef: SourceRef = { source: 'youtube', id: 'y1' };

describe('fallbackCaption', () => {
    it('says nothing when the first choice played', () => {
        expect(fallbackCaption([])).toBeUndefined();
    });

    it('gives the reason the first source was skipped, by its name', () => {
        expect(fallbackCaption([{ ref: tidalRef, error: new StreamError('region', 'geo', tidalRef) }])).toBe('Not available in your region on Tidal');
        expect(fallbackCaption([{ ref: tidalRef, error: new StreamError('unavailable', 'gone', tidalRef) }])).toBe('Not available on Tidal');
        expect(fallbackCaption([{ ref: youtubeRef, error: new StreamError('login-required', 'sign in', youtubeRef) }])).toBe('Sign in to YouTube Music to play this');
        expect(fallbackCaption([{ ref: tidalRef, error: new StreamError('unknown', 'boom', tidalRef) }])).toBe('Tidal could not play this');
    });
});

describe('backupSource', () => {
    const song = track('tidal', 'x', 'y', { refs: [tidalRef, youtubeRef, { source: 'local', id: 'l1', available: false }] });

    it('is the next enabled source that has the track and did not fail', () => {
        expect(backupSource(song, 'tidal', ['tidal', 'youtube', 'local'])).toBe('youtube');
        expect(backupSource(song, 'youtube', ['tidal', 'youtube', 'local'])).toBe('tidal');
    });

    it('skips a disabled source and a ref that failed to resolve', () => {
        expect(backupSource(song, 'tidal', ['tidal', 'local'])).toBeUndefined();
        expect(backupSource(song, 'tidal', ['tidal'])).toBeUndefined();
    });
});

describe('trackDownloadState', () => {
    const item = (overrides: Partial<DownloadItem>): DownloadItem => ({ key: 'k', source: 'tidal', sourceId: 't1', track: track('tidal', 'x', 'y', { refs: [tidalRef] }), status: 'running', progress: 0.4, bytes: 0, bytesTotal: 0, ...overrides });
    const song = track('tidal', 'x', 'y', { refs: [tidalRef, youtubeRef] });

    it('is none for a track nobody downloads', () => {
        expect(trackDownloadState([item({ sourceId: 'other' })], song)).toEqual({ state: 'none', progress: 0 });
    });

    it('follows the job of any of the track refs', () => {
        expect(trackDownloadState([item({ status: 'running' })], song)).toEqual({ state: 'running', progress: 0.4 });
        expect(trackDownloadState([item({ status: 'queued', progress: 0 })], song).state).toBe('queued');
        expect(trackDownloadState([item({ status: 'done', progress: 1 })], song).state).toBe('done');
        expect(trackDownloadState([item({ source: 'youtube', sourceId: 'y1', status: 'failed' })], song).state).toBe('failed');
    });

    it('prefers the finished copy when another source is still downloading it', () => {
        const running = item({ source: 'youtube', sourceId: 'y1', status: 'running' });
        expect(trackDownloadState([running, item({ status: 'done', progress: 1 })], song).state).toBe('done');
    });

    it('treats a cancelled job as none', () => {
        expect(trackDownloadState([item({ status: 'cancelled' })], song).state).toBe('none');
    });
});
