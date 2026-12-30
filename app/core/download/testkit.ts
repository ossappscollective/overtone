// Fakes for the download tests: the file system in a Map, a scripted transfer, and an MP4 / FLAC the writers can tag.
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { migrate } from '../db/migrations';
import type { HttpPort, StreamContext, StreamInfo } from '../source';
import { type BytePatch, applyPatch, byteSourceOf } from './bytes';
import type { FilePort, TransferPort } from './ports';

export const text = (value: string) => Array.from(value, (character) => character.charCodeAt(0));
export const u32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
export const box = (type: string, ...body: number[][]) => {
    const content = body.flat();
    return [...u32(content.length + 8), ...text(type), ...content];
};

/** ftyp + moov (with an stco) + mdat padded so the file passes the "not a stub" check. */
export function m4aFile(payload = 'AUDIO'): Uint8Array {
    const ftyp = box('ftyp', text('M4A '), u32(0), text('M4A mp42isom'));
    const mdat = box('mdat', [...text(payload), ...new Array(600).fill(7)]);
    const moov = (offset: number) => box('moov', box('mvhd', new Array(20).fill(0)), box('trak', box('mdia', box('minf', box('stbl', box('stco', u32(0), u32(1), u32(offset)))))));
    return Uint8Array.from([...ftyp, ...moov(ftyp.length + moov(0).length + 8), ...mdat]);
}

export function flacFile(): Uint8Array {
    const streamInfo = Array.from({ length: 34 }, (_, index) => index + 1);
    return Uint8Array.from([...text('fLaC'), 0x80, 0, 0, 34, ...streamInfo, ...new Array(600).fill(0xff)]);
}

export class MemoryFiles implements FilePort {
    readonly files = new Map<string, Uint8Array>();
    libraryRoot = () => '/library';
    tempRoot = () => '/temp';
    exists = async (path: string) => this.files.has(path);
    size = async (path: string) => this.files.get(path)?.length ?? 0;
    remove = async (path: string) => void this.files.delete(path);
    /** Where a moved file really ends up, for a port whose files have an address of their own. */
    redirect: (to: string) => string = (to) => to;
    move = async (from: string, to: string) => {
        const bytes = this.files.get(from);
        if (!bytes) {
            throw new Error(`no file at ${from}`);
        }
        const target = this.redirect(to);
        this.files.set(target, bytes);
        this.files.delete(from);
        return target === to ? undefined : target;
    };
    writeNextTo = async (path: string, name: string, bytes: Uint8Array) => {
        const target = `${path.slice(0, path.lastIndexOf('/'))}/${name}`;
        if (!this.files.has(target)) {
            this.files.set(target, bytes);
        }
    };
    append = async (path: string, bytes: Uint8Array) => {
        const current = this.files.get(path) ?? new Uint8Array();
        const joined = new Uint8Array(current.length + bytes.length);
        joined.set(current);
        joined.set(bytes, current.length);
        this.files.set(path, joined);
    };
    source = (path: string) => byteSourceOf(this.files.get(path) ?? new Uint8Array());
    applyPatch = async (path: string, patch: BytePatch) => void this.files.set(path, applyPatch(this.files.get(path) ?? new Uint8Array(), patch));
}

export class FakeTransfer implements TransferPort {
    /** Bytes by url. A url that is missing answers 403 like an expired signature. */
    readonly bodies = new Map<string, Uint8Array>();
    readonly requested: string[] = [];
    discarded: string[] = [];
    /** Runs before each request; throw to fail it, or return a promise to hold it. */
    beforeRequest: (url: string, signal?: AbortSignal) => Promise<void> | void = () => undefined;

    constructor(private readonly files: MemoryFiles) {}

    downloadFile: TransferPort['downloadFile'] = async ({ url, tempPath, signal, onProgress }) => {
        this.requested.push(url);
        await this.beforeRequest(url, signal);
        const body = this.bodies.get(url);
        if (!body) {
            const { TransferError } = await import('./ports');
            throw new TransferError(403, 'Forbidden');
        }
        onProgress?.(body.length, body.length);
        this.files.files.set(tempPath, body);
        return body.length;
    };

    fetchBytes: TransferPort['fetchBytes'] = async (url, _headers, signal) => {
        this.requested.push(url);
        await this.beforeRequest(url, signal);
        const body = this.bodies.get(url);
        if (!body) {
            const { TransferError } = await import('./ports');
            throw new TransferError(403, 'Forbidden');
        }
        return body;
    };

    discard = async (tempPath: string) => void this.discarded.push(tempPath);
}

export function playlistHttp(playlists: Record<string, string>): HttpPort {
    return {
        request: async ({ url }) => {
            const body = playlists[url];
            return { status: body === undefined ? 404 : 200, headers: {}, text: async () => body ?? '', json: async () => ({}) as never };
        }
    };
}

export async function migratedPort() {
    const port = createNodeSqlitePort();
    await migrate(port);
    return port;
}

export type Resolver = (ref: { source: string; id: string }, context: StreamContext) => Promise<StreamInfo>;
