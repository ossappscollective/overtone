import { describe, expect, it } from 'vitest';
import { datesLine, formatDay, playlistMeta } from './playlistMeta';

const day = (year: number, month: number, date: number) => Date.UTC(year, month - 1, date, 12);

describe('formatDay', () => {
    it('writes the day with the month in letters', () => {
        expect(formatDay(day(2026, 6, 3))).toBe('3 Jun 2026');
        expect(formatDay(day(2024, 12, 25))).toBe('25 Dec 2024');
    });
});

describe('datesLine', () => {
    it('gives created and updated, leaves out what is unknown, and does not repeat the same day', () => {
        expect(datesLine(day(2024, 1, 2), day(2025, 6, 7))).toBe('Created 2 Jan 2024 · Updated 7 Jun 2025');
        expect(datesLine(day(2024, 1, 2), undefined)).toBe('Created 2 Jan 2024');
        expect(datesLine(undefined, day(2025, 6, 7))).toBe('Updated 7 Jun 2025');
        expect(datesLine(day(2024, 1, 2), day(2024, 1, 2))).toBe('Created 2 Jan 2024');
        expect(datesLine(undefined, undefined)).toBe('');
    });
});

describe('playlistMeta', () => {
    it('lists the kind, the songs, the length, who can see it and the link to Tidal', () => {
        expect(playlistMeta({ songs: 12, durationMs: 3_000_000, visibility: 'public', linked: false })).toBe('Playlist · 12 songs · 50 min · Public');
        expect(playlistMeta({ songs: 1, durationMs: 0, visibility: 'private', linked: true })).toBe('Playlist · 1 song · Private · Linked to Tidal');
        expect(playlistMeta({ songs: 0, durationMs: 0, linked: false })).toBe('Playlist');
    });
});
