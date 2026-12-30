import { beforeEach, describe, expect, it, vi } from 'vitest';

const prompt = vi.fn();
vi.mock('@nativescript-community/ui-dialogs', () => ({ prompt }));

const { textPrompt } = await import('./textPrompt');

const ask = (initial?: string) => textPrompt({ title: 'Rename playlist', label: 'Playlist name', action: 'Rename', initial });

describe('textPrompt', () => {
    beforeEach(() => prompt.mockReset());

    it('gives the typed text, trimmed', async () => {
        prompt.mockResolvedValue({ result: true, text: '  Night drive  ' });
        expect(await ask()).toBe('Night drive');
    });

    it('gives nothing when cancelled', async () => {
        prompt.mockResolvedValue({ result: false, text: 'Night drive' });
        expect(await ask()).toBeUndefined();
    });

    it('gives nothing for an empty field or an unchanged value (the action is disabled in the design)', async () => {
        prompt.mockResolvedValue({ result: true, text: '   ' });
        expect(await ask('Night drive')).toBeUndefined();
        prompt.mockResolvedValue({ result: true, text: 'Night drive' });
        expect(await ask('Night drive')).toBeUndefined();
    });

    it('asks with the label as the floating hint and the action as the confirm button', async () => {
        prompt.mockResolvedValue({ result: false, text: '' });
        await ask('Night drive');
        expect(prompt).toHaveBeenCalledWith(expect.objectContaining({ title: 'Rename playlist', hintText: 'Playlist name', defaultText: 'Night drive', okButtonText: 'Rename', cancelButtonText: 'Cancel' }));
    });
});
