import { describe, expect, it, vi } from 'vitest';

vi.mock('~/variables', async () => ({ windowInset: (await import('svelte/store')).readable({ top: 24, bottom: 0, left: 0, right: 0 }) }));

import { barProgress, FADE, listOffset } from './heroOffset';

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

describe('listOffset', () => {
    const viewAt = (first?: number) => ({ findFirstVisibleItemIndex: first === undefined ? undefined : () => first });

    it('is the reported offset while the header is on screen', () => {
        expect(listOffset({ object: viewAt(0), scrollOffset: 120 }, 300)).toBe(120);
        expect(listOffset({ object: viewAt(), scrollOffset: 120 }, 300)).toBe(120);
    });

    it('stays past the hero once the header is gone, whatever the list estimates', () => {
        // RecyclerView estimates the offset from the rows in view: a few small rows after a tall header
        expect(listOffset({ object: viewAt(1), scrollOffset: 90 }, 300)).toBe(300);
        expect(listOffset({ object: viewAt(12), scrollOffset: 1500 }, 300)).toBe(1500);
    });
});
