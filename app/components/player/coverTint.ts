import { derived } from 'svelte/store';
import { blendHex } from '~/core/ui/color';
import { currentRealTheme } from '~/helpers/theme';
import { TOKEN_NUMBERS } from '~/tokens';

/** `tintAlpha` of the current theme: how much of the cover colour the top of Now playing takes. */
export const tintAlpha = derived(currentRealTheme, (theme) => TOKEN_NUMBERS[theme === 'dark' || theme === 'black' ? 'dark' : 'light'].tintAlpha);

/** The cover colour fading into the page background, top to bottom. */
export const tintGradient = (background: string, cover: string, alpha: number) => `linear-gradient(to bottom, ${blendHex(background, cover, alpha)}, ${background})`;
