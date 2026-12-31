import type { LyricLine } from './types';
import { lineIndexAt } from './lrc';

/** How long the last line is highlighted for, as it has no next line to tell where it ends. */
const LAST_LINE_MS = 4000;
const NEAR_OPACITY = 0.32;
const FADE_PER_LINE = 0.07;
const MIN_OPACITY = 0.1;
const BLUR_PER_LINE = 1.5;
const MAX_BLUR = 4;

/** The line being sung and how far into it the song is (0 to 1): the part already sung is drawn brighter. `index` is -1 before the first line and always in plain lyrics. */
export function lineProgress(lines: readonly LyricLine[], positionMs: number): { index: number; progress: number } {
    const index = lineIndexAt(lines, positionMs);
    const start = index >= 0 ? lines[index].timeMs : undefined;
    if (start === undefined) {
        return { index: -1, progress: 0 };
    }
    const end = lines[index + 1]?.timeMs ?? start + LAST_LINE_MS;
    return { index, progress: Math.min(1, Math.max(0, (positionMs - start) / Math.max(1, end - start))) };
}

/** Opacity and blur radius of a line `distance` lines away from the current one: fainter and blurrier the farther it is. No distance = unsynced lyrics, all lines alike. */
export function lineLook(distance: number | undefined): { opacity: number; blur: number } {
    if (distance === undefined) {
        return { opacity: 0.85, blur: 0 };
    }
    const lines = Math.abs(distance);
    if (lines === 0) {
        return { opacity: 1, blur: 0 };
    }
    return { opacity: Math.max(MIN_OPACITY, +(NEAR_OPACITY - FADE_PER_LINE * (lines - 1)).toFixed(2)), blur: Math.min(MAX_BLUR, lines * BLUR_PER_LINE) };
}

/** How many characters of `text` are sung at `progress` (0 to 1), in whole words. A word counts from the start of its share of the line: the line has no word times, and waiting for the middle of the share ran the highlight late. */
export function sungLength(text: string, progress: number): number {
    const words = text.split(' ');
    const sung = Math.min(words.length, Math.floor(progress * words.length) + 1);
    return words.slice(0, sung).join(' ').length;
}

/** How many characters of the line are sung at `positionMs`: up to the last word that has started when the line has word times, else the words spread over the line (`sungLength` at `progress`). */
export function sungCharacters(line: LyricLine, positionMs: number, progress: number): number {
    const { words } = line;
    if (words?.length && words.map((word) => word.text).join('').trim() === line.text.trim()) {
        const started = Math.max(1, words.filter((word) => word.timeMs <= positionMs).length);
        return words.slice(0, started).map((word) => word.text).join('').trimEnd().length;
    }
    return sungLength(line.text, progress);
}

export interface LineSpan {
    text: string;
    color: string;
}

/** The spans of one lyric line: the part already sung in the text colour, the rest dimmed. */
export function lineSpans(text: string, sung: number, ink: string, dim: string): LineSpan[] {
    if (sung <= 0 || sung >= text.length) {
        return [{ text, color: ink }];
    }
    return [
        { text: text.slice(0, sung), color: ink },
        { text: text.slice(sung), color: dim }
    ];
}
