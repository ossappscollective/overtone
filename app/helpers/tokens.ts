import { derived } from 'svelte/store';
import { TOKEN_COLOURS } from '~/tokens';
import { currentRealTheme } from '~/helpers/theme';
import { colors } from '~/variables';

/** Design tokens of the active theme, for code that draws without css (native views, canvas). Same values as the `--mp*` css variables. */
export const tokenColors = derived([currentRealTheme, colors], ([realTheme]) => TOKEN_COLOURS[realTheme === 'dark' || realTheme === 'black' ? 'dark' : 'light']);
