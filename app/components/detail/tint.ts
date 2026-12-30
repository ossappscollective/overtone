import { blendHex } from '~/core/ui/color';

/** The cover tint at the top of Album and Playlist: the cover colour at `alpha` over the page colour at the top, the page colour at the bottom. Opaque stops, so no alpha channel to get the order of wrong. */
export function tintGradient(background: string, cover: string | undefined, alpha: number): string {
    return `linear-gradient(to bottom, ${cover ? blendHex(background, cover, alpha) : background}, ${background})`;
}
