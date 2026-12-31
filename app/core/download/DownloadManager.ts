import type { AudioTier, SourceId, SourceRef, Track } from '../model/types';
import { type HttpPort, type StreamContext, type StreamInfo, AbortError, StreamError, isAbortError } from '../source';
import { TagWriteError } from './bytes';
import { EXTENSION_OF, type Container, sniffContainer } from './container';
import { type DownloadRecord, type RemoteSource, SqlDownloadStore, downloadKey, localIdOf } from './DownloadStore';
import { planFlacTags } from './flac';
import { HlsError } from './hls';
import { type HlsResume, downloadHls } from './hlsDownload';
import { planMp4Tags } from './mp4';
import { type FilePort, type TransferPort, TransferError } from './ports';
import { type AudioTags, type TagAlbumInfo, displayTitle, tagsOf } from './tags';
import { type DownloadContext, type NamingKind, type NamingSettings, kindOfDownload, templateOf } from './naming';
import { MANUAL, addReasons, dropReason } from './reasons';
import { relativePath } from './template';

export type DownloadStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

export interface DownloadItem {
    key: string;
    source: RemoteSource;
    sourceId: string;
    track: Track;
    status: DownloadStatus;
    /** 0..1, 0 until the size is known. */
    progress: number;
    bytes: number;
    bytesTotal: number;
    error?: string;
    path?: string;
    quality?: string;
    /** Tier of the finished file and the ceiling it was made under (`stale.ts` compares them with today's). */
    tier?: string;
    ceiling?: string;
    /** Why the file is kept (`reasons.ts`); it goes when the last one is released. */
    reasons: string[];
    /** What it was started from, which template names it. Only known until the app restarts: a download resumed after that is named as an album track. */
    kind?: NamingKind;
    playlist?: string;
    /** Position in the playlist, from 1. */
    index?: number;
}

/** What to do when a file is already where a download belongs and it is not that download's own file. */
export type ExistingFilePolicy = 'rename' | 'overwrite' | 'skip';

export interface DownloadSettings {
    /** Used when `naming` is not given. */
    template: string;
    /** One template per kind of download and layout; wins over `template`. */
    naming?: NamingSettings;
    /** Default `rename`: the new file gets the id of its song in its name, nothing is lost. */
    onExisting?: ExistingFilePolicy;
    /** Writes the cover as `cover.jpg` next to the songs of a folder, when `fetchCover` can get it. */
    writeCover?: boolean;
    /** Fetches the lyrics of a song once it is downloaded, so they show offline. */
    saveLyrics?: boolean;
    /** Quality ceiling per source. */
    maxTier: Record<RemoteSource, AudioTier>;
    /** Sources in the order a track with several refs is downloaded from. */
    sourceOrder: readonly SourceId[];
}

export interface DownloadPorts {
    store: SqlDownloadStore;
    /** One source's stream for a ref, as `Source.resolveStream`. Called again for each attempt: urls expire. */
    resolveStream(ref: SourceRef, context: StreamContext): Promise<StreamInfo>;
    http: HttpPort;
    transfer: TransferPort;
    files: FilePort;
    settings(): DownloadSettings;
    /** False holds the queue (wifi only on mobile data); call `kick()` when it may be true again. */
    allowed?(): boolean;
    fetchCover?(track: Track, signal?: AbortSignal): Promise<Uint8Array | undefined>;
    /** Looks the lyrics up and keeps them where the lyrics view reads them. */
    fetchLyrics?(track: Track, signal?: AbortSignal): Promise<void>;
    albumInfo?(track: Track, signal?: AbortSignal): Promise<TagAlbumInfo>;
    now?(): number;
}

/** What a track row shows: a download in progress, a finished one, or one that gave up. */
export type TrackDownload = { status: 'queued' } | { status: 'running'; progress: number } | { status: 'done' } | { status: 'failed'; error?: string };

const SHOWN_FIRST: readonly DownloadStatus[] = ['done', 'running', 'queued', 'failed'];

type Listener = (items: readonly DownloadItem[]) => void;

interface Job {
    item: DownloadItem;
    controller?: AbortController;
}

const MAX_ATTEMPTS = 3;
const PROGRESS_INTERVAL_MS = 250;
const REMOTE: readonly SourceId[] = ['tidal', 'youtube'];

const isRemote = (ref: SourceRef): ref is SourceRef & { source: RemoteSource } => REMOTE.includes(ref.source);
const safeName = (text: string) => text.replace(/[^\w-]/g, '_');

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/** Network and server failures are worth another attempt with a fresh stream; a refused or unreadable stream is not. */
function isRetryable(error: unknown): boolean {
    if (isAbortError(error) || error instanceof HlsError || error instanceof TagWriteError) {
        return false;
    }
    if (error instanceof StreamError) {
        return error.reason === 'network';
    }
    return true;
}

/**
 * The download queue. Pipeline of one item: resolve the best stream under the quality ceiling, download it to a temp file (resumable), write tags and cover, move it into the library layout, record it in `download`
 * and as a `local_track` row (so the track plays as a `local` ref, "offline first"). State lives in the `download` table: a restart picks the queue up where it stopped.
 */
export class DownloadManager {
    private readonly jobs = new Map<string, Job>();
    /** Final paths promised to a download, so two that finish together never pick the same one. */
    private readonly claimed = new Map<string, string>();
    private readonly listeners = new Set<Listener>();
    private running = 0;
    private lastEmit = 0;

    constructor(
        private readonly ports: DownloadPorts,
        private readonly concurrency = 2
    ) {}

    /** Loads the persisted queue: finished downloads for the lists, unfinished ones go back to `queued`. */
    async start(): Promise<void> {
        for (const record of await this.ports.store.list()) {
            if (!record.track || this.jobs.has(downloadKey(record.source, record.sourceId))) {
                continue;
            }
            const item = this.itemOf(record);
            this.jobs.set(item.key, { item });
        }
        this.emit(true);
        this.pump();
    }

    subscribe(listener: Listener): () => void {
        this.listeners.add(listener);
        listener(this.list());
        return () => this.listeners.delete(listener);
    }

    list(): DownloadItem[] {
        return [...this.jobs.values()].map((job) => job.item);
    }

    /** The `local` ref of the finished download of `track`, if there is one. */
    downloadedRef(track: Track): SourceRef | undefined {
        for (const ref of track.refs.filter(isRemote)) {
            if (this.jobs.get(downloadKey(ref.source, ref.id))?.item.status === 'done') {
                return { source: 'local', id: localIdOf(ref.source, ref.id), origin: ref.source };
            }
        }
        return undefined;
    }

    /** The download that stands for `track` (a track with several refs has one per ref, the furthest along wins), if there is one. */
    stateOf(track: Track): TrackDownload | undefined {
        const items = track.refs.filter(isRemote).flatMap((ref) => this.jobs.get(downloadKey(ref.source, ref.id))?.item ?? []);
        const item = SHOWN_FIRST.flatMap((status) => items.filter((candidate) => candidate.status === status))[0];
        switch (item?.status) {
            case 'running':
                return { status: 'running', progress: item.progress };
            case 'failed':
                return { status: 'failed', error: item.error };
            case 'queued':
            case 'done':
                return { status: item.status };
            default:
                return undefined;
        }
    }

    /** Key of the finished download of `track`, to remove it. */
    keyOf(track: Track): string | undefined {
        return track.refs.filter(isRemote).map((ref) => downloadKey(ref.source, ref.id)).find((key) => this.jobs.get(key)?.item.status === 'done');
    }

    /** The files of finished downloads were moved (`relocateDownloads`): learn their new paths from the store. */
    async reloadPaths(): Promise<void> {
        for (const record of await this.ports.store.list()) {
            const job = this.jobs.get(downloadKey(record.source, record.sourceId));
            if (job && record.status === 'done' && job.item.path !== record.path) {
                job.item = { ...job.item, path: record.path };
            }
        }
        this.emit(true);
    }

    isDownloaded(track: Track): boolean {
        return !!this.downloadedRef(track);
    }

    /** Queues what is not downloaded or queued yet; what is there already only gains `reasons` (one text or several). */
    async enqueue(tracks: readonly Track[], context?: DownloadContext, reasons: string | readonly string[] = MANUAL): Promise<{ queued: number; skipped: number }> {
        const wanted = typeof reasons === 'string' ? [reasons] : [...reasons];
        let queued = 0;
        let skipped = 0;
        const { sourceOrder } = this.ports.settings();
        const kind = kindOfDownload(context, tracks.length);
        for (const [position, track] of tracks.entries()) {
            const remote = track.refs.filter(isRemote).sort((first, second) => sourceOrder.indexOf(first.source) - sourceOrder.indexOf(second.source));
            const known = remote.map((ref) => this.jobs.get(downloadKey(ref.source, ref.id))).find((job) => job && job.item.status !== 'failed' && job.item.status !== 'cancelled');
            if (!remote.length || known) {
                skipped++;
                if (known) {
                    await this.addReasons(known.item, wanted);
                }
                continue;
            }
            const [ref] = remote;
            const previous = this.jobs.get(downloadKey(ref.source, ref.id));
            const all = addReasons(previous?.item.reasons ?? [], wanted);
            await this.ports.store.queue(ref.source, ref.id, track, all);
            const item: DownloadItem = { ...this.newItem(ref.source, ref.id, track), reasons: all, kind, playlist: context?.playlist, index: position + 1 };
            this.jobs.set(item.key, { item });
            queued++;
        }
        this.emit(true);
        this.pump();
        return { queued, skipped };
    }

    private async addReasons(item: DownloadItem, added: readonly string[]): Promise<void> {
        const all = addReasons(item.reasons, added);
        if (all.length !== item.reasons.length) {
            item.reasons = all;
            await this.ports.store.setReasons(item.source, item.sourceId, all);
        }
    }

    /** Takes `reason` off each download that has it and deletes those nothing else keeps (a download still running is cancelled). Resolves with how many were deleted. */
    async release(keys: readonly string[], reason: string): Promise<number> {
        let removed = 0;
        for (const key of keys) {
            const item = this.jobs.get(key)?.item;
            if (!item?.reasons.includes(reason)) {
                continue;
            }
            const rest = dropReason(item.reasons, reason);
            if (rest.length) {
                item.reasons = rest;
                await this.ports.store.setReasons(item.source, item.sourceId, rest);
                continue;
            }
            await this.remove(key);
            removed++;
        }
        this.emit(true);
        return removed;
    }

    /** Deletes the finished files and downloads them again with the reasons they had, under the ceiling of today. Resolves with how many were started. */
    async redownload(keys: readonly string[]): Promise<number> {
        const again = keys.flatMap((key) => {
            const item = this.jobs.get(key)?.item;
            return item?.status === 'done' ? [item] : [];
        });
        for (const item of again) {
            await this.remove(item.key);
            await this.enqueue([item.track], undefined, item.reasons);
        }
        return again.length;
    }

    cancel(key: string): void {
        const job = this.jobs.get(key);
        if (!job || job.item.status === 'done') {
            return;
        }
        job.item.status = 'cancelled';
        job.controller?.abort();
        if (!job.controller) {
            void this.discard(job.item);
        }
        this.jobs.delete(key);
        this.emit(true);
    }

    cancelAll(): void {
        for (const job of [...this.jobs.values()]) {
            if (job.item.status === 'queued' || job.item.status === 'running') {
                this.cancel(job.item.key);
            }
        }
    }

    retry(key: string): void {
        const job = this.jobs.get(key);
        if (!job || job.item.status !== 'failed') {
            return;
        }
        job.item = { ...job.item, status: 'queued', error: undefined };
        void this.ports.store.setProgress(job.item.source, job.item.sourceId, { status: 'queued', error: null, attempts: 0 });
        this.emit(true);
        this.pump();
    }

    /** Deletes the file, the `download` row and the `local_track` row of a finished download. */
    async remove(key: string): Promise<void> {
        const job = this.jobs.get(key);
        if (!job) {
            return;
        }
        if (job.item.status === 'running' || job.item.status === 'queued') {
            this.cancel(key);
            return;
        }
        this.jobs.delete(key);
        for (const [path, owner] of this.claimed) {
            if (owner === key) {
                this.claimed.delete(path);
            }
        }
        if (job.item.path) {
            await this.ports.files.remove(job.item.path).catch(() => undefined);
        }
        await this.ports.store.remove(job.item.source, job.item.sourceId);
        this.emit(true);
    }

    async removeAll(): Promise<void> {
        for (const key of [...this.jobs.keys()]) {
            await this.remove(key);
        }
    }

    /** Starts what the queue now allows: after the network changed, or the setting that holds it. */
    kick(): void {
        this.pump();
    }

    private newItem(source: RemoteSource, sourceId: string, track: Track): DownloadItem {
        return { key: downloadKey(source, sourceId), source, sourceId, track, status: 'queued', progress: 0, bytes: 0, bytesTotal: 0, reasons: [MANUAL] };
    }

    private itemOf(record: DownloadRecord): DownloadItem {
        const done = record.status === 'done';
        return {
            ...this.newItem(record.source, record.sourceId, record.track as Track),
            // a download that was running when the app died resumes: its temp file is still there
            status: record.status === 'running' ? 'queued' : record.status,
            bytes: record.bytes,
            bytesTotal: record.bytesTotal,
            progress: done ? 1 : record.bytesTotal ? record.bytes / record.bytesTotal : 0,
            error: record.error,
            path: done ? record.path : undefined,
            quality: [record.codec, record.tier].filter(Boolean).join(' ') || undefined,
            tier: record.tier,
            ceiling: record.ceiling,
            reasons: record.reasons
        };
    }

    private pump(): void {
        if (this.ports.allowed && !this.ports.allowed()) {
            return;
        }
        for (const job of this.jobs.values()) {
            if (this.running >= this.concurrency) {
                return;
            }
            if (job.item.status === 'queued' && !job.controller) {
                this.running++;
                job.controller = new AbortController();
                void this.run(job).finally(() => {
                    this.running--;
                    job.controller = undefined;
                    this.pump();
                });
            }
        }
    }

    private emit(force: boolean): void {
        const now = (this.ports.now ?? Date.now)();
        if (!force && now - this.lastEmit < PROGRESS_INTERVAL_MS) {
            return;
        }
        this.lastEmit = now;
        const snapshot = this.list();
        this.listeners.forEach((listener) => listener(snapshot));
    }

    private tempPathOf(item: DownloadItem): string {
        return `${this.ports.files.tempRoot()}/${item.source}-${safeName(item.sourceId)}.part`;
    }

    private async discard(item: DownloadItem): Promise<void> {
        await this.ports.transfer.discard(this.tempPathOf(item)).catch(() => undefined);
        await this.ports.files.remove(this.tempPathOf(item)).catch(() => undefined);
        await this.ports.store.remove(item.source, item.sourceId).catch(() => undefined);
    }

    private async run(job: Job): Promise<void> {
        const { item } = job;
        const signal = job.controller?.signal;
        const { store } = this.ports;
        try {
            item.status = 'running';
            await store.setProgress(item.source, item.sourceId, { status: 'running', error: null });
            this.emit(true);
            const result = await this.downloadWithRetries(item, signal);
            if (signal?.aborted) {
                throw new AbortError();
            }
            const finished = await this.finish(item, result.stream, result.bytes, result.codec, signal);
            item.status = 'done';
            item.progress = 1;
            item.path = finished.path;
            item.bytes = finished.bytes;
            item.bytesTotal = finished.bytes;
            item.quality = [finished.codec, finished.tier].filter(Boolean).join(' ') || undefined;
            item.tier = finished.tier;
            item.ceiling = finished.ceiling;
        } catch (error) {
            if (isAbortError(error) || signal?.aborted) {
                await this.discard(item);
                return;
            }
            item.status = 'failed';
            item.error = messageOf(error);
            await store.setProgress(item.source, item.sourceId, { status: 'failed', error: item.error }).catch(() => undefined);
        }
        this.emit(true);
    }

    /** Every attempt resolves the stream again: a signed url that expired between attempts is the usual reason an attempt failed. */
    private async downloadWithRetries(item: DownloadItem, signal?: AbortSignal): Promise<{ stream: StreamInfo; bytes: number; codec?: string }> {
        const { ports } = this;
        const ref: SourceRef = { source: item.source, id: item.sourceId };
        const tempPath = this.tempPathOf(item);
        for (let attempt = 1; ; attempt++) {
            try {
                const stream = await ports.resolveStream(ref, { maxTier: ports.settings().maxTier[item.source], forDownload: true, signal });
                const record = await ports.store.get(item.source, item.sourceId);
                await ports.store.setProgress(item.source, item.sourceId, { attempts: attempt, tempPath });
                if (stream.kind === 'hls') {
                    const resume = parseResume(record?.resumeJson);
                    const result = await downloadHls({
                        manifestUrl: stream.url,
                        headers: stream.headers,
                        http: ports.http,
                        transfer: ports.transfer,
                        files: ports.files,
                        tempPath,
                        signal,
                        resume,
                        onProgress: ({ segmentsDone, totalSegments, bytes }) => {
                            item.bytes = bytes;
                            item.progress = segmentsDone / totalSegments;
                            this.emit(false);
                        },
                        onResume: (state) => {
                            if (state.segmentsDone % 5 === 0) {
                                void ports.store.setProgress(item.source, item.sourceId, { resumeJson: JSON.stringify(state), bytes: state.bytes });
                            }
                        }
                    });
                    return { stream, ...result };
                }
                const bytes = await ports.transfer.downloadFile({
                    url: stream.url,
                    headers: stream.headers,
                    tempPath,
                    signal,
                    onProgress: (received, total) => {
                        item.bytes = received;
                        item.bytesTotal = total;
                        item.progress = total > 0 ? received / total : 0;
                        this.emit(false);
                    }
                });
                return { stream, bytes };
            } catch (error) {
                if (attempt >= MAX_ATTEMPTS || !isRetryable(error) || signal?.aborted) {
                    throw error instanceof TransferError && error.status ? new Error(`${error.message} (HTTP ${error.status})`) : error;
                }
            }
        }
    }

    private async finish(item: DownloadItem, stream: StreamInfo, bytes: number, hlsCodec: string | undefined, signal?: AbortSignal) {
        const { ports } = this;
        const { files, store } = ports;
        const tempPath = this.tempPathOf(item);
        const container = sniffContainer(await files.source(tempPath).read(0, 16));
        if (!container) {
            throw new Error('The downloaded file is not a known audio format');
        }
        const info = await ports.albumInfo?.(item.track, signal).catch(() => ({}) as TagAlbumInfo);
        const tagsWritten = await this.writeTags(tempPath, container, item.track, info ?? {}, signal);
        const extension = EXTENSION_OF[container];
        const settings = ports.settings();
        const ceiling = settings.maxTier[item.source];
        const relative = relativePath(
            settings.naming ? templateOf(settings.naming, item.kind ?? 'album') : settings.template,
            {
                artist: item.track.artists.map((artist) => artist.name).join(', '),
                albumArtist: info?.album?.artists.map((artist) => artist.name).join(', ') ?? '',
                album: item.track.album?.title ?? '',
                year: (info?.album?.releaseDate ?? '').slice(0, 4),
                disc: item.track.discNumber ?? 1,
                track: item.track.trackNumber ?? 0,
                title: displayTitle(item.track),
                id: item.sourceId,
                playlist: item.playlist,
                index: item.kind === 'playlist' ? item.index : undefined
            },
            extension
        );
        let finalPath = `${files.libraryRoot()}/${relative}`;
        const policy = settings.onExisting ?? 'rename';
        const ownedByOther = this.list().some((other) => other.path === finalPath && other.key !== item.key) || (this.claimed.get(finalPath) ?? item.key) !== item.key;
        // a file no download of ours owns: the policy decides. One that another download owns is never touched.
        const stray = !ownedByOther && (await files.exists(finalPath));
        if (stray && policy === 'skip') {
            await files.remove(tempPath).catch(() => undefined);
            const size = await files.size(finalPath);
            const codec = hlsCodec ?? stream.quality?.codec ?? extension;
            await store.complete(item.source, item.sourceId, item.track, { path: finalPath, codec, tier: stream.quality?.tier, ceiling, bytes: size, tagsWritten: false, mtimeMs: (ports.now ?? Date.now)() });
            return { path: finalPath, bytes: size, codec, tier: stream.quality?.tier, ceiling };
        }
        if (ownedByOther || (stray && policy === 'rename')) {
            finalPath = finalPath.replace(/\.[^./]+$/, ` [${safeName(item.sourceId)}].${extension}`);
        }
        this.claimed.set(finalPath, item.key);
        if (settings.writeCover) {
            await this.writeCoverFile(finalPath, item.track, signal);
        }
        finalPath = (await files.move(tempPath, finalPath)) ?? finalPath;
        if (settings.saveLyrics) {
            await this.ports.fetchLyrics?.(item.track, signal).catch((error) => {
                if (isAbortError(error)) {
                    throw error;
                }
            });
        }
        const size = await files.size(finalPath);
        const codec = hlsCodec ?? stream.quality?.codec ?? (container === 'mp4' ? 'aac' : container === 'webm' ? 'opus' : container);
        const tier = stream.quality?.tier;
        await store.complete(item.source, item.sourceId, item.track, {
            path: finalPath,
            codec,
            tier,
            ceiling,
            bytes: size || bytes,
            tagsWritten,
            mtimeMs: (ports.now ?? Date.now)(),
            bitrateKbps: stream.quality?.bitrateKbps
        });
        return { path: finalPath, bytes: size || bytes, codec, tier, ceiling };
    }

    /** Best effort, like the tags: a folder without its `cover.jpg` is still a folder of songs. */
    private async writeCoverFile(path: string, track: Track, signal?: AbortSignal): Promise<void> {
        const { files, fetchCover } = this.ports;
        if (!files.writeNextTo || !fetchCover) {
            return;
        }
        try {
            const cover = await fetchCover(track, signal);
            if (cover) {
                await files.writeNextTo(path, 'cover.jpg', cover);
            }
        } catch (error) {
            if (isAbortError(error)) {
                throw error;
            }
        }
    }

    /** Tags are best effort: a file that plays without them is kept, as TidalSwift keeps it. Returns whether they were written. */
    private async writeTags(tempPath: string, container: Container, track: Track, info: TagAlbumInfo, signal?: AbortSignal): Promise<boolean> {
        if (container !== 'flac' && container !== 'mp4') {
            return false;
        }
        try {
            const cover = await this.ports.fetchCover?.(track, signal).catch(() => undefined);
            const tags: AudioTags = tagsOf(track, info, cover);
            const source = this.ports.files.source(tempPath);
            const patch = container === 'flac' ? await planFlacTags(source, tags) : await planMp4Tags(source, tags);
            await this.ports.files.applyPatch(tempPath, patch);
            return true;
        } catch (error) {
            if (isAbortError(error) || signal?.aborted) {
                throw error;
            }
            return false;
        }
    }
}

function parseResume(json: string | undefined): HlsResume | undefined {
    try {
        return json ? (JSON.parse(json) as HlsResume) : undefined;
    } catch {
        return undefined;
    }
}
