import type { View } from '@nativescript/core';

/** Android: the bottom sheet that hosts `content` keeps the surface colour of the theme it was created in; a light / dark switch while it is open leaves it behind. */
export function tintSheetBackground(content: View | undefined, color: string): void;
