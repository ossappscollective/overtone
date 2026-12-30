import type { Artwork } from './types';

/** Artwork urls may hold a `{size}` placeholder; sources that serve fixed sizes list them in `sizes` and the closest one wins. */
export function artworkUrl(artwork: Artwork | undefined, size: number): string | undefined {
    if (!artwork) {
        return undefined;
    }
    if (!artwork.url.includes('{size}')) {
        return artwork.url;
    }
    const sizes = artwork.sizes?.length ? artwork.sizes : [size];
    const closest = sizes.reduce((best, candidate) => (Math.abs(candidate - size) < Math.abs(best - size) ? candidate : best), sizes[0]);
    return artwork.url.replace(/\{size\}/g, String(closest));
}
