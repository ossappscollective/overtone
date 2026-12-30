import type { AudioTier } from '../model/types';

/** TidalSwift's "Always play downloaded Atmos files": a downloaded Dolby Atmos file only plays from the High ceiling up (Atmos is never streamed below it), unless the switch says to play it anyway. Every other download plays whatever the ceiling. */
export function downloadedCopyPlays(tier: string | undefined, alwaysPlayAtmos: boolean, ceiling: AudioTier): boolean {
    if (tier !== 'atmos' || alwaysPlayAtmos) {
        return true;
    }
    return ceiling === 'high' || ceiling === 'max' || ceiling === 'atmos';
}
