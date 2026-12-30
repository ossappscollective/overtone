import { describe, expect, it } from 'vitest';
import { playlistForm } from './playlistForm';

describe('playlistForm', () => {
    it('a new playlist needs a title, the description is optional', () => {
        expect(playlistForm(undefined, { title: '', description: '' }).canSave).toBe(false);
        expect(playlistForm(undefined, { title: '   ', description: 'x' }).canSave).toBe(false);
        expect(playlistForm(undefined, { title: 'Night drive', description: '' }).canSave).toBe(true);
    });

    it('trims what it hands back', () => {
        expect(playlistForm(undefined, { title: '  Night drive ', description: ' for the road  ' }).result).toEqual({ title: 'Night drive', description: 'for the road' });
    });

    it('an edit can only be saved once something changed and the title is not empty', () => {
        const initial = { title: 'Night drive', description: 'old' };
        expect(playlistForm(initial, { ...initial }).canSave).toBe(false);
        expect(playlistForm(initial, { title: ' Night drive ', description: 'old ' }).canSave).toBe(false);
        expect(playlistForm(initial, { title: 'Night drive', description: 'new' }).canSave).toBe(true);
        expect(playlistForm(initial, { title: 'Night ride', description: 'old' }).canSave).toBe(true);
        expect(playlistForm(initial, { title: '', description: 'old' }).canSave).toBe(false);
    });

    it('lets the description be cleared', () => {
        expect(playlistForm({ title: 'A', description: 'old' }, { title: 'A', description: '' })).toEqual({ canSave: true, result: { title: 'A', description: '' } });
    });
});
