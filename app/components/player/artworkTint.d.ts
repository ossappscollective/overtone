import type { View } from '@nativescript/core';

/** Colour of the cover shown by an `<image>`, as `#RRGGBB`: Android takes the vibrant swatch of the palette, iOS the average colour. Undefined when nothing is drawn yet. */
export function dominantColor(view: View): string | undefined;
