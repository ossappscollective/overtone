import type { Canvas } from '@nativescript-community/ui-canvas';

export interface SeekWaveState {
    /** Played part, 0 to 1. */
    fraction: number;
    /** Wave on the played part while playing, flat when paused. */
    wavy: boolean;
    /** Hex colours (the NativeScript order for translucent ones): the played line and handle, the rest of the track. */
    primary: string;
    track: string;
}

/** Android seek bar of docs/design/SCREENS.md: wave (stroke 4, amplitude 3.4, wavelength 20, round caps), 4 x 22 handle, flat track. */
export function drawSeekWave(canvas: Canvas, state: SeekWaveState): void;
