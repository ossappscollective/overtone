import type { View } from '@nativescript/core';

export interface SwitchColors {
    track: string;
    thumb: string;
    /** The ring of the M3 switch track: the outline colour when off, the track colour when on. */
    ring: string;
}

/** Android: tints the MaterialSwitch of `view` (the theme of the activity does not follow the app theme); iOS keeps the system switch. */
export function tintSwitch(view: View | undefined, colors: SwitchColors): void;
