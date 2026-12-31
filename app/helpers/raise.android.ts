import type { View } from '@nativescript/core';

export interface Elevation {
    offset: number;
    radius: number;
    opacity: number;
}
export const DESIGN: Elevation = { offset: 0, radius: 0, opacity: 0 };
export const MEDIUM: Elevation = DESIGN;
export const SHORT: Elevation = DESIGN;
export const MINI: Elevation = DESIGN;
export interface Fills {
    fill?: string;
    thumb?: string;
}
export function raise(_view: View, _elevation?: Elevation, _fills?: Fills) {}
export function unraise(_view: View) {}
export function raiseMini(_view: View, _onTabs: boolean) {}
export function unraiseMini(_view: View) {}
export function unclip(_view: View) {}
export function raiseBars(_tabBar: unknown, _fill: string, _indicator: string, _selected: number, _count: number) {}
