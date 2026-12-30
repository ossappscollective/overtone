// FLAC tags: a Vorbis comment block and a picture block, written into the metadata area of a FLAC stream. Port of TidalSwift's `FLACTagWriter`; format: RFC 9639.
// The writer only plans the change (`BytePatch`): the audio frames after the metadata are never read, so a 100 MB file costs a few KB of memory.

import { type ByteSource, type BytePatch, TagWriteError, ascii, byteSourceOf, applyPatch, concat, uint32BE, uint32LE, utf8 } from './bytes';
import { type AudioTags, imageInfo } from './tags';

const BLOCK_PADDING = 1;
const BLOCK_VORBIS_COMMENT = 4;
const BLOCK_PICTURE = 6;
const MAX_BLOCK_LENGTH = (1 << 24) - 1;
/** Room for later tag edits in place. */
const PADDING_LENGTH = 8192;
const VENDOR = 'musicplayer';

interface Block {
    type: number;
    body: Uint8Array;
}

/** Little endian, unlike the rest of FLAC: https://www.xiph.org/vorbis/doc/v-comment.html */
export function vorbisComment(tags: AudioTags): Uint8Array {
    const fields: [string, string | undefined][] = [
        ['TITLE', tags.title],
        ['ARTIST', tags.artist],
        ['ALBUM', tags.album],
        ['ALBUMARTIST', tags.albumArtist],
        ['TRACKNUMBER', String(tags.trackNumber)],
        ['TRACKTOTAL', tags.trackTotal === undefined ? undefined : String(tags.trackTotal)],
        ['DISCNUMBER', String(tags.discNumber)],
        ['DISCTOTAL', tags.discTotal === undefined ? undefined : String(tags.discTotal)],
        ['DATE', tags.releaseDate],
        ['COPYRIGHT', tags.copyright],
        ['ISRC', tags.isrc]
    ];
    if (tags.isCompilation) {
        fields.push(['COMPILATION', '1']);
    }
    if (tags.isExplicit) {
        fields.push(['ITUNESADVISORY', '1']);
    }
    const comments = fields.filter((field): field is [string, string] => !!field[1]).map(([key, value]) => utf8(`${key}=${value}`));
    const vendor = utf8(VENDOR);
    return concat([uint32LE(vendor.length), vendor, uint32LE(comments.length), ...comments.flatMap((comment) => [uint32LE(comment.length), comment])]);
}

/** A front cover picture block. Undefined when the bytes are not a JPEG or a PNG. */
export function pictureBody(image: Uint8Array): Uint8Array | undefined {
    const info = imageInfo(image);
    if (!info) {
        return undefined;
    }
    const mime = utf8(info.mimeType);
    return concat([uint32BE(3), uint32BE(mime.length), mime, uint32BE(0), uint32BE(info.width), uint32BE(info.height), uint32BE(info.bitsPerPixel), uint32BE(0), uint32BE(image.length), image]);
}

async function readBlocks(source: ByteSource): Promise<{ blocks: Block[]; audioStart: number }> {
    const marker = await source.read(0, 4);
    if (ascii(marker) !== 'fLaC') {
        throw new TagWriteError('notFlac', 'Not a FLAC stream');
    }
    const blocks: Block[] = [];
    let offset = 4;
    let isLast = false;
    while (!isLast) {
        const header = await source.read(offset, 4);
        if (header.length < 4) {
            throw new TagWriteError('truncated', 'FLAC metadata ends early');
        }
        isLast = (header[0] & 0x80) !== 0;
        const type = header[0] & 0x7f;
        const length = (header[1] << 16) | (header[2] << 8) | header[3];
        if (offset + 4 + length > source.size) {
            throw new TagWriteError('truncated', 'FLAC metadata block runs past the end of the file');
        }
        // the bodies we replace are not read: a cover is megabytes
        const replaced = type === BLOCK_PADDING || type === BLOCK_VORBIS_COMMENT || type === BLOCK_PICTURE;
        if (!replaced) {
            blocks.push({ type, body: await source.read(offset + 4, length) });
        }
        offset += 4 + length;
    }
    return { blocks, audioStart: offset };
}

/** Existing tag, picture and padding blocks are replaced, every other block (STREAMINFO, SEEKTABLE...) is kept. */
export async function planFlacTags(source: ByteSource, tags: AudioTags): Promise<BytePatch> {
    const { blocks, audioStart } = await readBlocks(source);
    blocks.push({ type: BLOCK_VORBIS_COMMENT, body: vorbisComment(tags) });
    const picture = tags.cover ? pictureBody(tags.cover) : undefined;
    if (picture && picture.length <= MAX_BLOCK_LENGTH) {
        blocks.push({ type: BLOCK_PICTURE, body: picture });
    }
    blocks.push({ type: BLOCK_PADDING, body: new Uint8Array(PADDING_LENGTH) });
    const parts: Uint8Array[] = [utf8('fLaC')];
    blocks.forEach((block, index) => {
        if (block.body.length > MAX_BLOCK_LENGTH) {
            throw new TagWriteError('blockTooLarge', 'FLAC metadata block is too large');
        }
        const header = Uint8Array.of((index === blocks.length - 1 ? 0x80 : 0) | block.type, (block.body.length >> 16) & 0xff, (block.body.length >> 8) & 0xff, block.body.length & 0xff);
        parts.push(header, block.body);
    });
    return { start: 0, end: audioStart, content: concat(parts) };
}

/** The whole file in memory: for small inputs and for the tests. The phone applies the plan by streaming. */
export async function writeFlacTags(bytes: Uint8Array, tags: AudioTags): Promise<Uint8Array> {
    return applyPatch(bytes, await planFlacTags(byteSourceOf(bytes), tags));
}
