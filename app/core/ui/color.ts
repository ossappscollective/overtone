const MINIMUM_CONTRAST = 4.5;

function channels(hex: string): [number, number, number] {
    const [red, green, blue] = hex
        .slice(1, 7)
        .match(/../g)
        .map((pair) => parseInt(pair, 16));
    return [red, green, blue];
}

function toHex(values: number[]) {
    return `#${values.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** `ratio` of `other` mixed into `base`: 0.14 is how much of the cover colour the player surfaces take. */
export function blendHex(base: string, other: string, ratio: number) {
    const [baseChannels, otherChannels] = [channels(base), channels(other)];
    return toHex(baseChannels.map((channel, index) => channel * (1 - ratio) + otherChannels[index] * ratio));
}

export function luminance(hex: string) {
    const [red, green, blue] = channels(hex).map((channel) => {
        const unit = channel / 255;
        return unit <= 0.03928 ? unit / 12.92 : Math.pow((unit + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(foreground: string, background: string) {
    const [lighter, darker] = [luminance(foreground), luminance(background)].sort((first, second) => second - first);
    return (lighter + 0.05) / (darker + 0.05);
}

/** First candidate that reaches 4.5:1 on `background`, else the one that gets closest. */
export function readableOn(background: string, candidates: string[]) {
    const ranked = candidates.map((candidate) => ({ candidate, ratio: contrastRatio(candidate, background) }));
    return (ranked.find((entry) => entry.ratio >= MINIMUM_CONTRAST) ?? ranked.sort((first, second) => second.ratio - first.ratio)[0]).candidate;
}

/** Mean colour of RGBA pixels (a flat array), ignoring transparent ones: the cover tint on iOS, where there is no palette API. */
export function averageColor(pixels: ArrayLike<number>) {
    const sum = [0, 0, 0];
    let count = 0;
    for (let index = 0; index + 3 < pixels.length; index += 4) {
        if (pixels[index + 3] > 16) {
            sum[0] += pixels[index];
            sum[1] += pixels[index + 1];
            sum[2] += pixels[index + 2];
            count++;
        }
    }
    return count ? toHex(sum.map((channel) => channel / count)) : undefined;
}

/** `#AARRGGBB`, the 8 digit form a view takes for a translucent colour: `alpha` 0 is clear, 1 is opaque. */
export function withAlpha(hex: string, alpha: number) {
    const opacity = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
    return `#${opacity.toString(16).padStart(2, '0')}${hex.slice(1, 7)}`.toUpperCase();
}
