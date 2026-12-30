import { describe, expect, it, vi } from 'vitest';

vi.mock('~/variables', async () => ({ windowInset: (await import('svelte/store')).readable({ top: 24, bottom: 0, left: 0, right: 0 }) }));

import { barProgress, FADE } from './heroOffset';

describe('barProgress', () => {
    it('is transparent until the hero is nearly gone, then fades in over FADE dp', () => {
        expect(barProgress(0, 300)).toBe(0);
        expect(barProgress(300 - FADE, 300)).toBe(0);
        expect(barProgress(300 - FADE / 2, 300)).toBe(0.5);
        expect(barProgress(300, 300)).toBe(1);
        expect(barProgress(900, 300)).toBe(1);
    });

    it('stays at 0 when the list is pulled down', () => {
        expect(barProgress(-80, 300)).toBe(0);
    });
});
