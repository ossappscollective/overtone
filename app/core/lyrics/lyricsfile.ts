import type { LyricLine, LyricWord } from './types';

const ENTRY = /^(\s*)(- )?([A-Za-z_]+):\s*(.*)$/;

function scalar(value: string): string {
    const text = value.trim();
    if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
        return text.slice(1, -1).replace(/''/g, "'");
    }
    if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
        try {
            return JSON.parse(text);
        } catch {
            return text.slice(1, -1);
        }
    }
    return text;
}

interface Draft {
    text: string;
    timeMs?: number;
    words: { text: string; timeMs?: number }[];
}

/**
 * The `lyricsfile` LRCLIB serves next to its LRC text: YAML with a time for each line and for each of its words. Only the `lines` list is read, with a reader of its fixed shape (a line is `- text:` at the margin, its
 * keys are indented by 2, its words are `- text:` items indented by 2 with their keys indented by 4). A line whose words are not all timed keeps no words.
 */
export function parseLyricsFile(text: string): LyricLine[] {
    const drafts: Draft[] = [];
    let inLines = false;
    for (const row of text.split(/\r?\n/)) {
        const match = ENTRY.exec(row);
        if (!match) {
            continue;
        }
        const [, indent, dash, key, value] = match;
        if (indent.length === 0 && !dash) {
            inLines = key === 'lines';
            continue;
        }
        const draft = drafts[drafts.length - 1];
        if (!inLines || (!draft && !(indent.length === 0 && dash))) {
            continue;
        }
        if (indent.length === 0 && dash) {
            drafts.push({ text: key === 'text' ? scalar(value) : '', words: [] });
        } else if (indent.length === 2 && dash && key === 'text') {
            draft.words.push({ text: scalar(value) });
        } else if (indent.length === 2 && !dash && key === 'start_ms') {
            draft.timeMs = Number(value);
        } else if (indent.length === 4 && key === 'start_ms') {
            const word = draft.words[draft.words.length - 1];
            if (word) {
                word.timeMs = Number(value);
            }
        }
    }
    return drafts.flatMap((draft): LyricLine[] => {
        if (draft.timeMs === undefined || !Number.isFinite(draft.timeMs)) {
            return [];
        }
        const words = draft.words.flatMap((word): LyricWord[] => (word.timeMs !== undefined && Number.isFinite(word.timeMs) ? [{ text: word.text, timeMs: word.timeMs }] : []));
        return [words.length && words.length === draft.words.length ? { text: draft.text, timeMs: draft.timeMs, words } : { text: draft.text, timeMs: draft.timeMs }];
    });
}
