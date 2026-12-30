import { describe, expect, it } from 'vitest';
import { TagWriteError, applyPatch, byteSourceOf } from './bytes';
import { planMp4Tags, readIlst, writeMp4Tags } from './mp4';
import type { AudioTags } from './tags';

const text = (value: string) => Array.from(value, (character) => character.charCodeAt(0));
const u32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const box = (type: string, ...body: number[][]) => {
    const content = body.flat();
    return [...u32(content.length + 8), ...text(type), ...content];
};
const MEDIA = text('AUDIO-FRAMES');

/** A one track file: ftyp, moov (mvhd + trak > mdia > minf > stbl > stco), mdat. `moovFirst` decides which of moov and mdat comes first. */
function fixture(options: { moovFirst: boolean; ilst?: number[] }) {
    const ftyp = box('ftyp', text('M4A '), u32(0), text('M4A mp42isom'));
    const mdat = (box('mdat', MEDIA));
    const buildMoov = (chunkOffset: number) => {
        const stco = box('stco', u32(0), u32(1), u32(chunkOffset));
        const trak = box('trak', box('mdia', box('minf', box('stbl', stco))));
        const udta = options.ilst ? [box('udta', box('meta', u32(0), box('hdlr', u32(0), u32(0), text('mdir'), text('appl'), new Array(9).fill(0)), options.ilst))] : [];
        return box('moov', box('mvhd', new Array(20).fill(0)), trak, ...udta);
    };
    if (options.moovFirst) {
        const moovLength = buildMoov(0).length;
        return Uint8Array.from([...ftyp, ...buildMoov(ftyp.length + moovLength + 8), ...mdat]);
    }
    return Uint8Array.from([...ftyp, ...mdat, ...buildMoov(ftyp.length + 8)]);
}

const tags: AudioTags = { title: 'Song', artist: 'Band', album: 'Record', albumArtist: 'Band', trackNumber: 3, trackTotal: 10, discNumber: 1, discTotal: 2, releaseDate: '2001-02-03', isrc: 'USRC17607839', isExplicit: true };

const indexOf = (haystack: Uint8Array, needle: number[]) => haystack.findIndex((_, index) => needle.every((value, offset) => haystack[index + offset] === value));

function firstChunkOffset(file: Uint8Array) {
    const at = indexOf(file, text('stco')) + 4 + 4 + 4;
    return new DataView(file.buffer, file.byteOffset).getUint32(at);
}

describe('MP4 tags', () => {
    it('writes the title atom byte for byte', async () => {
        const output = await writeMp4Tags(fixture({ moovFirst: true }), tags);
        const expected = [...u32(0x1c), 0xa9, ...text('nam'), ...u32(0x14), ...text('data'), ...u32(1), ...u32(0), ...text('Song')];
        const at = indexOf(output, [0xa9, ...text('nam')]) - 4;
        expect(Array.from(output.subarray(at, at + expected.length))).toEqual(expected);
    });

    it('reads back every tag it wrote', async () => {
        const read = readIlst(await writeMp4Tags(fixture({ moovFirst: false }), tags));
        expect(read).toMatchObject({ '©nam': 'Song', '©ART': 'Band', '©alb': 'Record', aART: 'Band', '©day': '2001-02-03', ISRC: 'USRC17607839', trkn: [3, 10], disk: [1, 2] });
        expect(read.rtng).toEqual([1]);
    });

    it('moves the chunk offsets with the media when moov comes first', async () => {
        const original = fixture({ moovFirst: true });
        const output = await writeMp4Tags(original, tags);
        expect(output.length).toBeGreaterThan(original.length);
        expect(firstChunkOffset(output)).toBe(indexOf(output, MEDIA));
        expect(firstChunkOffset(original)).toBe(indexOf(original, MEDIA));
    });

    it('leaves the chunk offsets alone when the media comes first', async () => {
        const original = fixture({ moovFirst: false });
        const output = await writeMp4Tags(original, tags);
        expect(firstChunkOffset(output)).toBe(firstChunkOffset(original));
        expect(indexOf(output, MEDIA)).toBe(indexOf(original, MEDIA));
    });

    it('replaces its own atoms, keeps foreign ones, and gives the same file when run twice', async () => {
        const old = box('ilst', box('©nam', box('data', u32(1), u32(0), text('Old'))), box('©too', box('data', u32(1), u32(0), text('encoder'))));
        const once = await writeMp4Tags(fixture({ moovFirst: true, ilst: old }), tags);
        const read = readIlst(once);
        expect(read['©nam']).toBe('Song');
        expect(read['©too']).toBe('encoder');
        expect(Array.from(await writeMp4Tags(once, tags))).toEqual(Array.from(once));
        expect(firstChunkOffset(once)).toBe(indexOf(once, MEDIA));
    });

    it('plans a patch of the moov box only', async () => {
        const original = fixture({ moovFirst: true });
        const patch = await planMp4Tags(byteSourceOf(original), tags);
        expect(Array.from(original.subarray(patch.start + 4, patch.start + 8))).toEqual(text('moov'));
        expect(Array.from(applyPatch(original, patch).subarray(0, patch.start))).toEqual(Array.from(original.subarray(0, patch.start)));
        expect(Array.from(original.subarray(patch.end))).toEqual([...box('mdat', MEDIA)]);
    });

    it('refuses what is not an mp4 or has boxes that do not add up', async () => {
        await expect(writeMp4Tags(Uint8Array.from(text('RIFF....WAVEfmt ')), tags)).rejects.toThrowError(TagWriteError);
        await expect(writeMp4Tags(fixture({ moovFirst: true }).slice(0, 60), tags)).rejects.toThrowError(TagWriteError);
    });
});
