import type { View } from '@nativescript/core';

export interface Elevation {
    offset: number;
    radius: number;
    opacity: number;
}
export const DESIGN: Elevation;
export const SHORT: Elevation;
export function raise(view: View, elevation?: Elevation): void;
export function unraise(view: View): void;
