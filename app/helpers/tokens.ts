import { Color } from '@nativescript/core';
import { derived } from 'svelte/store';
import { TOKEN_COLOURS } from '~/tokens';
import { currentRealTheme } from '~/helpers/theme';
import { colors } from '~/variables';

/** Design tokens of the active theme, for code that draws without css (native views, canvas). Same values as the `--mp*` css variables. */
export const tokenColors = derived([currentRealTheme, colors], ([realTheme]) => TOKEN_COLOURS[realTheme === 'dark' || realTheme === 'black' ? 'dark' : 'light']);

/** The tokens write a translucent colour as css does, `#RRGGBBAA`; `Color` reads `#AARRGGBB`. */
export function cssColor(hex: string) {
    const digits = hex.replace('#', '');
    if (digits.length !== 8) {
        return new Color(hex);
    }
    const [red, green, blue, alpha] = [0, 2, 4, 6].map((start) => parseInt(digits.slice(start, start + 2), 16));
    return new Color(alpha, red, green, blue);
}
