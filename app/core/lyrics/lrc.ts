import type { LyricLine } from './types';

// Port of TidalSwift's `LRCParser`: `[mm:ss.xx]` timestamps (several per line allowed), `[offset:ms]`, tags that are not timestamps ignored. Times are in ms here.

/** `mm:ss`, `mm:ss.x`, `mm:ss.xx` or `mm:ss.xxx` as ms, or undefined when the tag is not a timestamp (`ar:Artist`, `offset:200`). */
function timestampOf(tag: string): number | undefined {
    const match = /^(\d+):(\d{1,2})(?:\.(\d{1,3}))?$/.exec(tag.trim());
    if (!match) {
        return undefined;
    }
    const seconds = Number(match[2]);
    if (seconds >= 60) {
        return undefined;
    }
    const fraction = match[3] ? Number(match[3]) * 10 ** (3 - match[3].length) : 0;
    return Number(match[1]) * 60_000 + seconds * 1000 + fraction;
}

function offsetOf(rawLines: readonly string[]): number {
    for (const line of rawLines) {
        const match = /\[offset:\s*(-?\d+)\s*\]/i.exec(line);
        if (match) {
            return Number(match[1]);
        }
    }
    return 0;
}

/** Leading `[..]` tags of a line: the timestamps, and what is left. Stops at the first tag that is not a timestamp once one was read. */
function splitLine(line: string): { times: number[]; text: string } {
    const times: number[] = [];
    let remainder = line;
    for (;;) {
        remainder = remainder.trimStart();
        const closing = remainder.indexOf(']');
        if (!remainder.startsWith('[') || closing < 0) {
            break;
        }
        const time = timestampOf(remainder.slice(1, closing));
        if (time !== undefined) {
            times.push(time);
        } else if (times.length) {
            break;
        }
        remainder = remainder.slice(closing + 1);
    }
    return { times, text: remainder.replace(/<\d+:\d{1,2}(?:\.\d{1,3})?>/g, '').trim() };
}

/** Lines sorted by time; empty text is kept (an instrumental gap). A document without a timestamp gives no line. */
export function parseLrc(lrc: string): LyricLine[] {
    const rawLines = lrc.replace(/^﻿/, '').split(/\r\n|\r|\n/);
    const offset = offsetOf(rawLines);
    const lines: LyricLine[] = [];
    for (const rawLine of rawLines) {
        const { times, text } = splitLine(rawLine.trim());
        for (const time of times) {
            lines.push({ timeMs: Math.max(0, time + offset), text });
        }
    }
    // a stable sort: several timestamps on one line can come out of order, and the binary search below needs ascending times
    return lines.map((line, index) => ({ line, index })).sort((first, second) => (first.line.timeMs ?? 0) - (second.line.timeMs ?? 0) || first.index - second.index).map(({ line }) => line);
}

/** Unsynced text: one line per row, a single blank row between stanzas, none at either end. */
export function parsePlain(text: string): LyricLine[] {
    const lines: LyricLine[] = [];
    for (const row of text.split(/\r\n|\r|\n/).map((line) => line.trimEnd())) {
        if (row || (lines.length && lines[lines.length - 1].text)) {
            lines.push({ text: row });
        }
    }
    while (lines.length && !lines[lines.length - 1].text) {
        lines.pop();
    }
    return lines;
}

/** Index of the line being sung at `positionMs`: the last line that started, -1 before the first. */
export function lineIndexAt(lines: readonly LyricLine[], positionMs: number): number {
    let low = 0;
    let high = lines.length - 1;
    let found = -1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        if ((lines[middle].timeMs ?? Infinity) <= positionMs) {
            found = middle;
            low = middle + 1;
        } else {
            high = middle - 1;
        }
    }
    return found;
}
