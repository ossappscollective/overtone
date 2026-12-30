import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TOKEN_COLOURS, TOKEN_NUMBERS } from '../app/tokens';

const read = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');
const tokens = JSON.parse(read('design/tokens.json'));
const theme = JSON.parse(read('app/themes/default.json'));

// the generated files must come from the current tokens: run `node scripts/generate-tokens.mjs` when one of these fails
describe.each(['light', 'dark'] as const)('generated %s theme', (mode) => {
    const colours = tokens.colour[mode];
    it('feeds the shared colors store', () => {
        expect(theme[mode].colorPrimary).toBe(colours.primary);
        expect(theme[mode].colorOnPrimary).toBe(colours.onPrimary);
        expect(theme[mode].colorPrimaryContainer).toBe(colours.tint);
        expect(theme[mode].colorSurface).toBe(colours.background);
        expect(theme[mode].colorOnSurface).toBe(colours.ink);
    });
    it('feeds the Android resources', () => {
        const xml = read(mode === 'light' ? 'App_Resources/Android/src/main/res/values/colors_tokens.xml' : 'App_Resources/Android/src/main/res/values-night/colors_tokens.xml');
        expect(xml).toContain(`<color name="md_theme_primary">${colours.primary}</color>`);
        expect(xml).toContain(`<color name="md_theme_onSecondaryContainer">${colours.onTint}</color>`);
    });
    it('feeds the css variables and the typed values', () => {
        expect(read('app/_tokens.scss')).toContain(`--mpPrimary: ${colours.primary};`);
        expect(TOKEN_COLOURS[mode].primary).toBe(colours.primary);
    });
    it('carries the numeric tokens', () => {
        expect(TOKEN_NUMBERS[mode].tintAlpha).toBe(tokens.number[mode].tintAlpha);
        expect(read('app/_tokens.scss')).toContain(`--mpTintAlpha: ${tokens.number[mode].tintAlpha};`);
    });
    it('keeps translucent colours in the #RRGGBBAA order that `new Color()` and the style sheets read (#38FFFFFF would be cyan)', () => {
        expect(TOKEN_COLOURS[mode].glassBorder).toBe(colours.glassBorder);
        expect(TOKEN_COLOURS[mode].seekTrack).toBe(colours.seekTrack);
    });
});
