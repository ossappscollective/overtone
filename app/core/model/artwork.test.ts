import { describe, expect, it } from 'vitest';
import { artworkUrl } from './artwork';

describe('artworkUrl', () => {
    it('fills every size placeholder: Tidal covers hold two', () => {
        expect(artworkUrl({ url: 'https://resources.tidal.com/images/a/b/{size}x{size}.jpg' }, 640)).toBe('https://resources.tidal.com/images/a/b/640x640.jpg');
    });

    it('picks the closest size the source serves', () => {
        expect(artworkUrl({ url: 'https://x/{size}x{size}.jpg', sizes: [80, 320, 1280] }, 640)).toBe('https://x/320x320.jpg');
    });

    it('leaves a local path and no artwork alone', () => {
        expect(artworkUrl({ url: '/storage/cover.jpg' }, 640)).toBe('/storage/cover.jpg');
        expect(artworkUrl(undefined, 640)).toBeUndefined();
    });
});
