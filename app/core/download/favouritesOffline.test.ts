import { describe, expect, it } from 'vitest';
import { track } from '../testkit';
import { tidalFavouritesToSave } from './favouritesOffline';

describe('tidalFavouritesToSave', () => {
    it('keeps the liked tracks that Tidal has and that are not on the device yet', () => {
        const fresh = track('tidal', 'Fresh', 'Ana');
        const done = track('tidal', 'Done', 'Ana');
        const result = tidalFavouritesToSave([fresh, done], (item) => item === done);
        expect(result.map((item) => item.title)).toEqual(['Fresh']);
    });

    it('downloads the Tidal copy of a track liked in several sources, never the other copies', () => {
        const both = track('youtube', 'Both', 'Ana', { refs: [{ source: 'youtube', id: 'y1' }, { source: 'tidal', id: 't1' }] });
        const [only] = tidalFavouritesToSave([both], () => false);
        expect(only.refs).toEqual([{ source: 'tidal', id: 't1' }]);
    });

    it('leaves out a track Tidal does not have', () => {
        expect(tidalFavouritesToSave([track('youtube', 'Elsewhere', 'Ana'), track('local', 'Mine', 'Ana')], () => false)).toEqual([]);
    });
});
