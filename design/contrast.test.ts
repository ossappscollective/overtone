import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';

const tokens = JSON.parse(readFileSync(resolve(__dirname, 'tokens.json'), 'utf8'));
const MINIMUM = 4.5;

const pages = ['background', 'surface', 'surface2'];
// [foreground, backgrounds it is drawn on]
const pairs: [string, string[]][] = [
    ['ink', [...pages, 'tint']],
    ['ink2', pages],
    ['ink3', pages],
    // text controls and links sit on the page
    ['primary', pages],
    ['onPrimary', ['primary']],
    ['onTint', ['tint']],
    ['onImageScrim', ['imageScrim']],
    ['onDanger', ['danger']],
    ['onDangerContainer', ['dangerContainer']],
    ['danger', pages],
    ['positive', pages],
    ['warning', pages],
    // a filled source badge: dark text on the source colour. The source colours themselves are never text.
    ['onSource', ['sourceTidal', 'sourceYouTube', 'sourceLocal']]
];

describe.each(['light', 'dark'])('%s palette', (mode) => {
    const colours = tokens.colour[mode];
    it('has the v2 tokens', () => {
        for (const name of ['surface3', 'outline', 'glassFill', 'glassBorder', 'segThumb', 'navHighlight', 'seekTrack', 'onSource']) {
            expect(colours[name], name).toMatch(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/);
        }
        expect(tokens.number[mode].tintAlpha).toBe(mode === 'dark' ? 0.55 : 0.38);
    });
    it('keeps the secondary text of the page and cards readable', () => {
        expect(contrast(colours.ink3, colours.surface)).toBeGreaterThanOrEqual(MINIMUM);
    });
    for (const [foreground, backgrounds] of pairs) {
        for (const background of backgrounds) {
            it(`${foreground} on ${background} reaches ${MINIMUM}:1`, () => {
                expect(contrast(colours[foreground], colours[background])).toBeGreaterThanOrEqual(MINIMUM);
            });
        }
    }
});
