import { describe, expect, it } from 'vitest';
import { parseLyricsFile } from './lyricsfile';

const FILE = `version: '1.0'
metadata:
  title: Digital Love
  duration_ms: 301000
lines:
- text: Last night I had a dream
  start_ms: 24060
  end_ms: 27217
  words:
  - text: 'Last '
    start_ms: 24060
  - text: 'night '
    start_ms: 24538
  - text: 'I '
    start_ms: 25392
  - text: 'had '
    start_ms: 25580
  - text: 'a '
    start_ms: 25814
  - text: dream
    start_ms: 25973
- text: In this dream, I'm dancing
  start_ms: 27700
  words:
  - text: 'In '
    start_ms: 27700
  - text: 'this '
    start_ms: 27978
  - text: 'dream, '
    start_ms: 28287
  - text: 'I''m '
    start_ms: 29125
  - text: dancing
    start_ms: 29323
- text: ''
  start_ms: 31000
`;

describe('parseLyricsFile', () => {
    it('reads each line with the time of every word', () => {
        const [first, second, blank] = parseLyricsFile(FILE);
        expect(first.text).toBe('Last night I had a dream');
        expect(first.timeMs).toBe(24060);
        expect(first.words).toEqual([
            { text: 'Last ', timeMs: 24060 },
            { text: 'night ', timeMs: 24538 },
            { text: 'I ', timeMs: 25392 },
            { text: 'had ', timeMs: 25580 },
            { text: 'a ', timeMs: 25814 },
            { text: 'dream', timeMs: 25973 }
        ]);
        expect(second.text).toBe("In this dream, I'm dancing");
        expect(second.words?.[3]).toEqual({ text: "I'm ", timeMs: 29125 });
        expect(blank).toEqual({ text: '', timeMs: 31000 });
    });

    it('gives no lines for text that is not a lyrics file', () => {
        expect(parseLyricsFile('')).toEqual([]);
        expect(parseLyricsFile('not: yaml at all\n')).toEqual([]);
    });

    it('keeps the line without words when one word has no time', () => {
        const [line] = parseLyricsFile("lines:\n- text: a b\n  start_ms: 1000\n  words:\n  - text: 'a '\n    start_ms: 1000\n  - text: b\n");
        expect(line).toEqual({ text: 'a b', timeMs: 1000 });
    });
});
