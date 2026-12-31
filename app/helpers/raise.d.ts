import type { View } from '@nativescript/core';

export interface Elevation {
    offset: number;
    radius: number;
    opacity: number;
}
export const DESIGN: Elevation;
export const MEDIUM: Elevation;
export const SHORT: Elevation;
export const MINI: Elevation;
export interface Fills {
    fill?: string;
    thumb?: string;
}
export function raise(view: View, elevation?: Elevation, fills?: Fills): void;
export function unraise(view: View): void;
export function raiseMini(view: View, onTabs: boolean): void;
export function unraiseMini(view: View): void;
export function unclip(view: View): void;
export function raiseBars(tabBar: UITabBar, fill: string, indicator: string, selected: number, count: number): void;
