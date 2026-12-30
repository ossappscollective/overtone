// MP4 / M4A tags: iTunes `ilst` atoms inside moov > udta > meta, plus the ISRC freeform atom. Port of TidalSwift's `MP4TagWriter` and `MP4FreeformAtom`, written by hand: there is no AVFoundation export here.
// Only the moov box is rewritten: `planMp4Tags` returns a `BytePatch` for it, so the media data is never read. Fragmented files (what Tidal's HLS and YouTube's DASH audio are) keep working: their media is addressed relative to each `moof`.

import { type ByteSource, type BytePatch, TagWriteError, ascii, byteSourceOf, applyPatch, concat, fourCC, readUint32BE, readUint64BE, uint16BE, uint32BE, utf8, writeUint32BE, writeUint64BE } from './bytes';
import { type AudioTags, imageInfo } from './tags';

interface Box {
    type: string;
    start: number;
    headerLength: number;
    size: number;
}

const bodyStart = (box: Box) => box.start + box.headerLength;
const bodyEnd = (box: Box) => box.start + box.size;

/** The sibling boxes in `bytes[start, end)`. Undefined when a size runs past the range: the file is not laid out the way the format says and must not be touched. */
function boxesIn(bytes: Uint8Array, start: number, end: number): Box[] | undefined {
    const boxes: Box[] = [];
    let offset = start;
    while (offset + 8 <= end) {
        const size32 = readUint32BE(bytes, offset);
        const type = ascii(bytes, offset + 4, offset + 8);
        let size = size32;
        let headerLength = 8;
        if (size32 === 1) {
            if (offset + 16 > end) {
                return undefined;
            }
            size = readUint64BE(bytes, offset + 8);
            headerLength = 16;
        } else if (size32 === 0) {
            size = end - offset;
        }
        if (size < headerLength || offset + size > end) {
            return undefined;
        }
        boxes.push({ type, start: offset, headerLength, size });
        offset += size;
    }
    return offset === end ? boxes : undefined;
}

export function box(type: string, ...body: Uint8Array[]): Uint8Array {
    const content = concat(body);
    return concat([uint32BE(content.length + 8), fourCC(type), content]);
}

const FULL_BOX_HEADER = new Uint8Array(4);

function dataBox(typeCode: number, payload: Uint8Array): Uint8Array {
    return box('data', uint32BE(typeCode), uint32BE(0), payload);
}

const textAtom = (type: string, value: string | undefined) => (value ? box(type, dataBox(1, utf8(value))) : undefined);

function numberPair(type: string, number: number, total: number | undefined, trailingPadding: boolean): Uint8Array {
    return box(type, dataBox(0, concat([uint16BE(0), uint16BE(number), uint16BE(total ?? 0), ...(trailingPadding ? [uint16BE(0)] : [])])));
}

function freeformAtom(name: string, value: string): Uint8Array {
    return box('----', box('mean', FULL_BOX_HEADER, utf8('com.apple.iTunes')), box('name', FULL_BOX_HEADER, utf8(name)), dataBox(1, utf8(value)));
}

/** The atoms `tags` writes, in the order iTunes writes them. */
export function ilstAtoms(tags: AudioTags): Uint8Array[] {
    const coverInfo = tags.cover ? imageInfo(tags.cover) : undefined;
    const atoms = [
        textAtom('©nam', tags.title),
        textAtom('©ART', tags.artist),
        textAtom('©alb', tags.album),
        textAtom('aART', tags.albumArtist),
        textAtom('©day', tags.releaseDate),
        textAtom('cprt', tags.copyright),
        numberPair('trkn', tags.trackNumber, tags.trackTotal, true),
        numberPair('disk', tags.discNumber, tags.discTotal, false),
        tags.isCompilation ? box('cpil', dataBox(21, Uint8Array.of(1))) : undefined,
        tags.isExplicit ? box('rtng', dataBox(21, Uint8Array.of(1))) : undefined,
        tags.cover && coverInfo ? box('covr', dataBox(coverInfo.mimeType === 'image/png' ? 14 : 13, tags.cover)) : undefined,
        tags.isrc ? freeformAtom('ISRC', tags.isrc) : undefined
    ];
    return atoms.filter((atom): atom is Uint8Array => !!atom);
}

/** Atom types a write replaces; any other atom of an existing `ilst` stays. */
const OWN_TYPES = new Set(['©nam', '©ART', '©alb', 'aART', '©day', 'cprt', 'trkn', 'disk', 'cpil', 'rtng', 'covr']);

function isIsrcAtom(bytes: Uint8Array, atom: Box): boolean {
    if (atom.type !== '----') {
        return false;
    }
    const children = boxesIn(bytes, bodyStart(atom), bodyEnd(atom));
    const name = children?.find((child) => child.type === 'name');
    return !!name && ascii(bytes, bodyStart(name) + 4, bodyEnd(name)).replace(/\0/g, '') === 'ISRC';
}

/** `hdlr` of an iTunes metadata `meta`: handler `mdir`, manufacturer `appl`. Some players want it to read the atoms. */
const hdlrBox = () => box('hdlr', FULL_BOX_HEADER, uint32BE(0), fourCC('mdir'), fourCC('appl'), new Uint8Array(9));

const slice = (bytes: Uint8Array, boxes: readonly Box[]) => boxes.map((child) => bytes.subarray(child.start, bodyEnd(child)));

function wrap(type: string, children: Uint8Array[]): Uint8Array {
    return box(type, ...children);
}

function newMoov(moov: Uint8Array, moovBox: Box, tags: AudioTags): Uint8Array {
    const children = boxesIn(moov, bodyStart(moovBox), bodyEnd(moovBox));
    if (!children) {
        throw new TagWriteError('malformed', 'moov box is not laid out as the format says');
    }
    const udta = children.find((child) => child.type === 'udta');
    const udtaChildren = udta ? boxesIn(moov, bodyStart(udta), bodyEnd(udta)) : [];
    const meta = udtaChildren?.find((child) => child.type === 'meta');
    // `meta` is a full box: four version/flags bytes sit before its children
    const metaChildren = meta ? boxesIn(moov, bodyStart(meta) + 4, bodyEnd(meta)) : [];
    const ilst = metaChildren?.find((child) => child.type === 'ilst');
    const ilstChildren = ilst ? boxesIn(moov, bodyStart(ilst), bodyEnd(ilst)) : [];
    if (!udtaChildren || !metaChildren || !ilstChildren) {
        throw new TagWriteError('malformed', 'moov metadata is not laid out as the format says');
    }
    const kept = ilstChildren.filter((atom) => !OWN_TYPES.has(atom.type) && !isIsrcAtom(moov, atom));
    const newIlst = wrap('ilst', [...slice(moov, kept), ...ilstAtoms(tags)]);
    const otherMeta = metaChildren.filter((child) => child.type !== 'ilst');
    const metaBody = [...(otherMeta.some((child) => child.type === 'hdlr') ? [] : [hdlrBox()]), ...slice(moov, otherMeta), newIlst];
    const newMeta = box('meta', FULL_BOX_HEADER, ...metaBody);
    const newUdta = wrap('udta', [...slice(moov, (udtaChildren ?? []).filter((child) => child.type !== 'meta')), newMeta]);
    return wrap('moov', [...slice(moov, children.filter((child) => child.type !== 'udta')), newUdta]);
}

/** Adds `delta` to every chunk offset of `moov`. Needed only when moov precedes the media data and grew. */
function shiftChunkOffsets(moov: Uint8Array, delta: number) {
    const find = (parent: Box, type: string) => (boxesIn(moov, bodyStart(parent), bodyEnd(parent)) ?? []).filter((child) => child.type === type);
    const root: Box = { type: 'root', start: 0, headerLength: 0, size: moov.length };
    for (const moovBox of find(root, 'moov')) {
        for (const trak of find(moovBox, 'trak')) {
            for (const mdia of find(trak, 'mdia')) {
                for (const minf of find(mdia, 'minf')) {
                    for (const stbl of find(minf, 'stbl')) {
                        for (const table of [...find(stbl, 'stco'), ...find(stbl, 'co64')]) {
                            const entryLength = table.type === 'co64' ? 8 : 4;
                            const countOffset = bodyStart(table) + 4;
                            const count = readUint32BE(moov, countOffset);
                            for (let index = 0; index < count; index++) {
                                const offset = countOffset + 4 + index * entryLength;
                                if (entryLength === 8) {
                                    writeUint64BE(moov, offset, readUint64BE(moov, offset) + delta);
                                } else {
                                    const shifted = readUint32BE(moov, offset) + delta;
                                    if (shifted < 0 || shifted > 0xffff_ffff) {
                                        throw new TagWriteError('malformed', 'a 32 bit chunk offset no longer fits');
                                    }
                                    writeUint32BE(moov, offset, shifted);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

async function topLevelBoxes(source: ByteSource): Promise<Box[]> {
    const boxes: Box[] = [];
    let offset = 0;
    while (offset + 8 <= source.size) {
        const header = await source.read(offset, 16);
        if (header.length < 8) {
            break;
        }
        const size32 = readUint32BE(header, 0);
        const headerLength = size32 === 1 ? 16 : 8;
        const size = size32 === 1 ? readUint64BE(header, 8) : size32 === 0 ? source.size - offset : size32;
        if (size < headerLength || offset + size > source.size) {
            throw new TagWriteError('malformed', 'MP4 box runs past the end of the file');
        }
        boxes.push({ type: ascii(header, 4, 8), start: offset, headerLength, size });
        offset += size;
    }
    return boxes;
}

/** The new moov for `tags`, or a `TagWriteError` for a file that is not an MP4 or whose boxes do not add up: such a file is left as it is. */
export async function planMp4Tags(source: ByteSource, tags: AudioTags): Promise<BytePatch> {
    const top = await topLevelBoxes(source);
    const moovBox = top.find((candidate) => candidate.type === 'moov');
    if (!top.some((candidate) => candidate.type === 'ftyp') || !moovBox) {
        throw new TagWriteError('notMp4', 'Not an MP4 file');
    }
    const original = await source.read(moovBox.start, moovBox.size);
    const rebuilt = newMoov(original, { ...moovBox, start: 0 }, tags);
    if (top.some((candidate) => candidate.type === 'mdat' && candidate.start > moovBox.start)) {
        shiftChunkOffsets(rebuilt, rebuilt.length - original.length);
    }
    return { start: moovBox.start, end: moovBox.start + moovBox.size, content: rebuilt };
}

/** The whole file in memory: for small inputs and for the tests. The phone applies the plan by streaming. */
export async function writeMp4Tags(bytes: Uint8Array, tags: AudioTags): Promise<Uint8Array> {
    return applyPatch(bytes, await planMp4Tags(byteSourceOf(bytes), tags));
}

/** Reads back what `writeMp4Tags` wrote: text atoms by type and the track and disc numbers. For the tests and for verifying a file. */
export function readIlst(bytes: Uint8Array): Record<string, string | number[] | Uint8Array> {
    const top = boxesIn(bytes, 0, bytes.length) ?? [];
    const moov = top.find((candidate) => candidate.type === 'moov');
    const result: Record<string, string | number[] | Uint8Array> = {};
    if (!moov) {
        return result;
    }
    const dive = (parent: Box, type: string, skip = 0) => {
        const found = (boxesIn(bytes, bodyStart(parent) + skip, bodyEnd(parent)) ?? []).find((child) => child.type === type);
        return found;
    };
    const udta = dive(moov, 'udta');
    const meta = udta && dive(udta, 'meta');
    const ilst = meta && dive(meta, 'ilst', 4);
    for (const atom of ilst ? (boxesIn(bytes, bodyStart(ilst), bodyEnd(ilst)) ?? []) : []) {
        const data = (boxesIn(bytes, bodyStart(atom), bodyEnd(atom)) ?? []).find((child) => child.type === 'data');
        if (!data) {
            continue;
        }
        const payload = bytes.subarray(bodyStart(data) + 8, bodyEnd(data));
        const typeCode = readUint32BE(bytes, bodyStart(data));
        result[atom.type === '----' ? 'ISRC' : atom.type] = typeCode === 1 ? new TextDecoder().decode(payload) : atom.type === 'covr' ? payload : atom.type === 'trkn' || atom.type === 'disk' ? [(payload[2] << 8) | payload[3], (payload[4] << 8) | payload[5]] : Array.from(payload);
    }
    return result;
}
