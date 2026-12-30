import { describe, expect, it } from 'vitest';
import { type HomeModel, loadingHome } from '~/core/home/buildHome';
import type { HomeCard } from '~/core/home/buildHome';
import { album, artist, track } from '~/core/testkit';
import { scopeHome } from './scope';

const card = (id: string, extra: Partial<HomeCard> = {}): HomeCard => ({ id, kind: 'sourceMix', title: id, cover: [], ...extra });

const model: HomeModel = {
    tiles: { state: 'ready', failedSources: [], data: [card('liked', { kind: 'liked' }), card('radio', { kind: 'radio', source: 'youtube' }), card('mix', { source: 'tidal' })] },
    jumpBackIn: { state: 'ready', failedSources: [], data: [album('tidal', 'T', 'A'), album('youtube', 'Y', 'A')] },
    madeForYou: { state: 'ready', failedSources: ['youtube'], data: [card('daily', { kind: 'dailyDiscovery' }), card('tidalMix', { source: 'tidal' }), card('ytMix', { source: 'youtube' })] },
    because: { state: 'ready', failedSources: [], data: [{ seed: artist('tidal', 'Seed'), artists: [artist('tidal', 'One'), artist('youtube', 'Two')] }] },
    fromDevice: { state: 'ready', failedSources: [], data: [track('local', 'On device', 'A')] }
};

describe('scopeHome', () => {
    it('leaves the model alone in All', () => {
        expect(scopeHome(model, 'unified')).toBe(model);
    });

    it('keeps the cards of the source and the ones that belong to none', () => {
        const tidal = scopeHome(model, 'tidal');
        expect(tidal.tiles).toMatchObject({ state: 'ready', data: [{ id: 'liked' }, { id: 'mix' }] });
        expect(tidal.madeForYou).toMatchObject({ state: 'ready', data: [{ id: 'daily' }, { id: 'tidalMix' }] });
    });

    it('keeps the albums and artists that exist at the source', () => {
        const youtube = scopeHome(model, 'youtube');
        expect(youtube.jumpBackIn).toMatchObject({ state: 'ready', data: [{ title: 'Y' }] });
        expect(youtube.because).toMatchObject({ state: 'ready', data: [{ artists: [{ name: 'Two' }] }] });
    });

    it('turns a section that has nothing left into empty', () => {
        const local = scopeHome(model, 'local');
        expect(local.jumpBackIn).toEqual({ state: 'empty' });
        expect(local.because).toEqual({ state: 'empty' });
        expect(local.fromDevice).toMatchObject({ state: 'ready' });
        expect(scopeHome(model, 'tidal').fromDevice).toEqual({ state: 'empty' });
    });

    it('keeps loading and failed sections as they are', () => {
        const loading = loadingHome();
        expect(scopeHome(loading, 'tidal').tiles).toEqual({ state: 'loading' });
        expect(scopeHome({ ...loading, tiles: { state: 'failed', message: 'x' } }, 'tidal').tiles).toEqual({ state: 'failed', message: 'x' });
    });
});
