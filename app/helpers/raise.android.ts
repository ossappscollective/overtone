import type { View } from '@nativescript/core';

export interface Elevation {
    offset: number;
    radius: number;
    opacity: number;
}
export const DESIGN: Elevation = { offset: 0, radius: 0, opacity: 0 };
export const MEDIUM: Elevation = DESIGN;
export const SHORT: Elevation = DESIGN;
export function raise(_view: View, _elevation?: Elevation) {}
export function unraise(_view: View) {}
export function raiseBars(_tabBar: unknown, _accessory: unknown) {}
