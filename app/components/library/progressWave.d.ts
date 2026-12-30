import type { Canvas } from '@nativescript-community/ui-canvas';

export interface ProgressWaveState {
    /** Done part, 0 to 1. */
    fraction: number;
    /** Hex colours: the done part, the rest of the line. */
    primary: string;
    track: string;
}

/** Android download progress of docs/design/SCREENS.md: the seek bar wave (stroke 4, wavelength 20) with an amplitude of 2.2 and no handle, then a flat track. */
export function drawProgressWave(canvas: Canvas, state: ProgressWaveState): void;
