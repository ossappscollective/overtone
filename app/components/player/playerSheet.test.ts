import { beforeEach, describe, expect, it, vi } from 'vitest';

const sheet = vi.hoisted(() => {
    const state = { resolve: undefined as undefined | (() => void), shown: 0, closed: 0 };
    return {
        state,
        showBottomSheet: vi.fn(() => {
            state.shown++;
            return new Promise<void>((resolve) => (state.resolve = resolve));
        }),
        closeBottomSheet: vi.fn(() => {
            state.closed++;
            // the dismissal ends a moment after the close call
            setTimeout(() => state.resolve?.(), 0);
        })
    };
});
vi.mock('@nativescript-community/ui-bottomsheet/svelte5', () => ({ showBottomSheet: sheet.showBottomSheet, closeBottomSheet: sheet.closeBottomSheet }));
vi.mock('@nativescript-community/svelte-native', () => ({ showModal: vi.fn(), closeModal: vi.fn() }));
vi.mock('./NowPlaying.svelte', () => ({ default: {} }));

import { closePlayer, isPlayerOpen, openPlayer } from './playerSheet';

describe('playerSheet', () => {
    beforeEach(async () => {
        sheet.state.shown = 0;
        sheet.state.closed = 0;
        sheet.showBottomSheet.mockClear();
        sheet.closeBottomSheet.mockClear();
        if (isPlayerOpen()) {
            await closePlayer();
        }
        sheet.state.closed = 0;
        sheet.closeBottomSheet.mockClear();
    });

    it('opens the player once while it is open', async () => {
        await openPlayer();
        await openPlayer();
        expect(sheet.state.shown).toBe(1);
        expect(isPlayerOpen()).toBe(true);
    });

    it('does nothing when the player is not open', async () => {
        await closePlayer();
        expect(sheet.closeBottomSheet).not.toHaveBeenCalled();
    });

    it('resolves closePlayer only once the sheet is gone', async () => {
        await openPlayer();
        await closePlayer();
        expect(sheet.state.closed).toBe(1);
        expect(isPlayerOpen()).toBe(false);
    });

    it('opens again after a close', async () => {
        await openPlayer();
        await closePlayer();
        await openPlayer();
        expect(sheet.state.shown).toBe(2);
    });
});
