// Byte level helpers shared by the tag writers. Everything works on `Uint8Array` so it runs in node and on the phone.

/** Random access to a file: the writers read only the parts they need, so a 100 MB track is never loaded whole. */
export interface ByteSource {
    readonly size: number;
    read(offset: number, length: number): Promise<Uint8Array>;
}

/** The whole result of a tag write: bytes `[start, end)` of the original are replaced by `content`, the rest of the file is copied as it is. */
export interface BytePatch {
    start: number;
    end: number;
    content: Uint8Array;
}

export class TagWriteError extends Error {
    constructor(
        readonly reason: 'notFlac' | 'notMp4' | 'truncated' | 'blockTooLarge' | 'malformed',
        message: string
    ) {
        super(message);
        this.name = 'TagWriteError';
    }
}

export function byteSourceOf(bytes: Uint8Array): ByteSource {
    return {
        size: bytes.length,
        read: async (offset, length) => bytes.slice(offset, Math.min(bytes.length, offset + length))
    };
}

export function applyPatch(original: Uint8Array, patch: BytePatch): Uint8Array {
    const result = new Uint8Array(patch.start + patch.content.length + (original.length - patch.end));
    result.set(original.subarray(0, patch.start), 0);
    result.set(patch.content, patch.start);
    result.set(original.subarray(patch.end), patch.start + patch.content.length);
    return result;
}

export function concat(parts: readonly Uint8Array[]): Uint8Array {
    const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
}

/** By hand: the NativeScript runtime has no `TextEncoder`. */
export function utf8(text: string): Uint8Array {
    const bytes: number[] = [];
    for (const character of text) {
        const code = character.codePointAt(0) ?? 0;
        if (code < 0x80) {
            bytes.push(code);
        } else if (code < 0x800) {
            bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        } else if (code < 0x10000) {
            bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        } else {
            bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        }
    }
    return Uint8Array.from(bytes);
}

export function ascii(bytes: Uint8Array, start = 0, end = bytes.length): string {
    let text = '';
    for (let index = start; index < end; index++) {
        text += String.fromCharCode(bytes[index]);
    }
    return text;
}

export function fourCC(text: string): Uint8Array {
    return Uint8Array.from(text, (character) => character.charCodeAt(0) & 0xff);
}

export function uint32BE(value: number): Uint8Array {
    return Uint8Array.of((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

export function uint16BE(value: number): Uint8Array {
    return Uint8Array.of((value >>> 8) & 0xff, value & 0xff);
}

export function uint32LE(value: number): Uint8Array {
    return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}

export function readUint32BE(bytes: Uint8Array, offset: number): number {
    return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

/** Offsets beyond 2^32 stay exact: a double holds 53 bits. */
export function readUint64BE(bytes: Uint8Array, offset: number): number {
    return readUint32BE(bytes, offset) * 0x1_0000_0000 + readUint32BE(bytes, offset + 4);
}

export function writeUint32BE(bytes: Uint8Array, offset: number, value: number) {
    bytes.set(uint32BE(value), offset);
}

export function writeUint64BE(bytes: Uint8Array, offset: number, value: number) {
    writeUint32BE(bytes, offset, Math.floor(value / 0x1_0000_0000));
    writeUint32BE(bytes, offset + 4, value >>> 0);
}
