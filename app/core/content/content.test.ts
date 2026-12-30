import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { type ContentRules, addBlocked, artistEntry, blockReason, filterTracks, isArtistBlocked, removeBlocked, trackEntry } from './content';

const open: ContentRules = { allowExplicit: true, blocked: [] };

describe('explicit content', () => {
    it('lets explicit tracks through while allowed', () => {
        expect(blockReason(track('tidal', 'Rude', 'Ana', { explicit: true }), open)).toBeUndefined();
    });

    it('turns an explicit track away when switched off, a clean one stays', () => {
        const rules: ContentRules = { allowExplicit: false, blocked: [] };
        expect(blockReason(track('tidal', 'Rude', 'Ana', { explicit: true }), rules)).toBe('explicit');
        expect(blockReason(track('tidal', 'Clean', 'Ana', { explicit: false }), rules)).toBeUndefined();
        expect(blockReason(track('tidal', 'Unknown', 'Ana'), rules)).toBeUndefined();
    });
});

describe('blocked artists and tracks', () => {
    const song = track('tidal', 'Song', 'Night Ferry', { artists: [{ name: 'Night Ferry', refs: [{ source: 'tidal', id: '12' }] }] });

    it('blocks every track of an artist by its source id', () => {
        const rules: ContentRules = { allowExplicit: true, blocked: [artistEntry(song.artists[0])] };
        const other = track('tidal', 'Other', 'Night Ferry', { artists: [{ name: 'Night Ferry', refs: [{ source: 'tidal', id: '12' }] }] });
        expect(blockReason(other, rules)).toBe('artist');
    });

    it('also blocks the same artist in another source, by name', () => {
        const rules: ContentRules = { allowExplicit: true, blocked: [artistEntry(song.artists[0])] };
        const copy = track('youtube', 'Song', 'night  ferry', { artists: [{ name: 'night  ferry', refs: [{ source: 'youtube', id: 'UC1' }] }] });
        expect(blockReason(copy, rules)).toBe('artist');
    });

    it('does not block another artist', () => {
        const rules: ContentRules = { allowExplicit: true, blocked: [artistEntry(song.artists[0])] };
        expect(blockReason(track('tidal', 'Song', 'Someone Else'), rules)).toBeUndefined();
    });

    it('blocks one track, in every source that carries it', () => {
        const rules: ContentRules = { allowExplicit: true, blocked: [trackEntry(song)] };
        expect(blockReason(song, rules)).toBe('track');
        expect(blockReason(track('youtube', 'Song', 'Night Ferry'), rules)).toBe('track');
        expect(blockReason(track('tidal', 'Another song', 'Night Ferry'), rules)).toBeUndefined();
    });

    it('answers whether an artist is blocked, for the menu label', () => {
        const blocked = [artistEntry(song.artists[0])];
        expect(isArtistBlocked(song.artists[0], blocked)).toBe(true);
        expect(isArtistBlocked({ name: 'Someone Else', refs: [] }, blocked)).toBe(false);
    });

    it('adds an entry once and removes it', () => {
        const entry = artistEntry(song.artists[0]);
        const list = addBlocked(addBlocked([], entry), artistEntry(song.artists[0]));
        expect(list).toHaveLength(1);
        expect(removeBlocked(list, entry)).toEqual([]);
    });

    it('filters a list and keeps the order', () => {
        const rules: ContentRules = { allowExplicit: false, blocked: [artistEntry(song.artists[0])] };
        const keep = track('tidal', 'Keep', 'Fine');
        const list = [keep, track('tidal', 'Rude', 'Fine', { explicit: true }), song];
        expect(filterTracks(list, rules)).toEqual([keep]);
    });
});
