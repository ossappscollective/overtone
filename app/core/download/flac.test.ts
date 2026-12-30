import { describe, expect, it } from 'vitest';
import { TagWriteError, byteSourceOf } from './bytes';
import { planFlacTags, writeFlacTags } from './flac';
import type { AudioTags } from './tags';

const text = (value: string) => Array.from(value, (character) => character.charCodeAt(0));
const AUDIO = Uint8Array.from([0xff, 0xf8, 0x69, 0x18, 1, 2, 3, 4]);

function block(type: number, body: number[] | Uint8Array, isLast: boolean) {
    return [(isLast ? 0x80 : 0) | type, 0, (body.length >> 8) & 0xff, body.length & 0xff, ...body];
}

/** fLaC + STREAMINFO (type 0, 34 bytes) + a stale padding block + a stale vorbis comment, then audio frames. */
function fixture() {
    const streamInfo = Array.from({ length: 34 }, (_, index) => index + 1);
    const staleComment = [3, 0, 0, 0, ...text('old'), 0, 0, 0, 0];
    return Uint8Array.from([...text('fLaC'), ...block(0, streamInfo, false), ...block(1, new Uint8Array(100), false), ...block(4, staleComment, true), ...AUDIO]);
}

const tags: AudioTags = { title: 'T', album: 'A', trackNumber: 1, discNumber: 1 };

describe('FLAC tags', () => {
    it('writes a vorbis comment block byte for byte and keeps STREAMINFO and the audio', async () => {
        const output = await writeFlacTags(fixture(), tags);
        const comment = (value: string) => [value.length, 0, 0, 0, ...text(value)];
        const vorbis = [11, 0, 0, 0, ...text('musicplayer'), 4, 0, 0, 0, ...comment('TITLE=T'), ...comment('ALBUM=A'), ...comment('TRACKNUMBER=1'), ...comment('DISCNUMBER=1')];
        const expected = Uint8Array.from([
            ...text('fLaC'),
            ...block(0, Array.from({ length: 34 }, (_, index) => index + 1), false),
            ...block(4, vorbis, false),
            0x81, 0, 0x20, 0, // last block: padding, 8192 bytes
            ...new Uint8Array(8192),
            ...AUDIO
        ]);
        expect(Array.from(output)).toEqual(Array.from(expected));
    });

    it('plans a patch that never touches the audio frames', async () => {
        const original = fixture();
        const patch = await planFlacTags(byteSourceOf(original), tags);
        expect(patch.start).toBe(0);
        expect(patch.end).toBe(original.length - AUDIO.length);
    });

    it('adds a front cover picture block with the size read from the image', async () => {
        const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 0, 0, 0, 1, 0x80, 8, 2, 0, 0, 0]);
        const output = await writeFlacTags(fixture(), { ...tags, cover: png });
        const view = new DataView(output.buffer);
        // STREAMINFO block is 4 + 34 bytes after the marker, then the vorbis comment, then the picture
        let offset = 4 + 38;
        offset += 4 + ((output[offset + 1] << 16) | (output[offset + 2] << 8) | output[offset + 3]);
        expect(output[offset] & 0x7f).toBe(6);
        const body = offset + 4;
        expect(view.getUint32(body)).toBe(3);
        const mimeLength = view.getUint32(body + 4);
        expect(String.fromCharCode(...output.subarray(body + 8, body + 8 + mimeLength))).toBe('image/png');
        const dimensions = body + 8 + mimeLength + 4;
        expect([view.getUint32(dimensions), view.getUint32(dimensions + 4), view.getUint32(dimensions + 8)]).toEqual([512, 384, 24]);
        expect(view.getUint32(dimensions + 16)).toBe(png.length);
    });

    it('is idempotent: tagging twice gives the same file', async () => {
        const once = await writeFlacTags(fixture(), tags);
        expect(Array.from(await writeFlacTags(once, tags))).toEqual(Array.from(once));
    });

    it('refuses a file that is not FLAC or is cut short', async () => {
        await expect(writeFlacTags(Uint8Array.from(text('RIFFxxxxxxxx')), tags)).rejects.toThrowError(TagWriteError);
        await expect(writeFlacTags(fixture().slice(0, 30), tags)).rejects.toThrowError(expect.objectContaining({ reason: 'truncated' }));
    });
});
