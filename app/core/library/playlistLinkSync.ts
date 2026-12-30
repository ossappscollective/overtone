import type { SourceId, Track } from '../model/types';
import { IdentityIndex, identityOf } from './identity';
import { type PlaylistLink, type PlaylistLinkStore, planMirror } from './playlistLink';
import { type Resolution, SKIP_MESSAGE, type SkipReason, resolveOnSource } from './playlistLinkMatch';
import type { PlaylistStore } from './PlaylistStore';

const BATCH_SIZE = 50;
const LOOKUPS_AT_ONCE = 4;

/** What a source offers for one mirrored playlist. Only Tidal has it today: a source without a write client has no port. */
export interface RemotePlaylistPort {
    source: SourceId;
    create(title: string, description?: string): Promise<string>;
    tracks(remoteId: string): Promise<Track[]>;
    /** One batch, never a song the playlist holds. */
    add(remoteId: string, tracks: readonly Track[]): Promise<void>;
    removeAt(remoteId: string, index: number): Promise<void>;
    move(remoteId: string, from: number, to: number): Promise<void>;
    search(query: string): Promise<Track[]>;
    /** Whether `error` says the remote playlist is gone (deleted at the source). */
    isMissing?(error: unknown): boolean;
}

export interface SyncDeps {
    port: RemotePlaylistPort;
    links: PlaylistLinkStore;
    playlists: PlaylistStore;
}

export interface ExportOptions {
    /** Remove what the local playlist does not hold and rewrite the order. */
    mirror?: boolean;
    batchSize?: number;
    onProgress?: (done: number, total: number) => void;
}

export interface SkippedTrack {
    track: Track;
    reason: SkipReason;
}

export interface ExportResult {
    remoteId: string;
    created: boolean;
    added: number;
    alreadyThere: number;
    removed: number;
    skipped: SkippedTrack[];
}

export interface PullResult {
    added: number;
}

const refAt = (track: Track, source: SourceId) => track.refs.find((ref) => ref.source === source)?.id ?? '';

type Outcome = { state: 'there'; remoteId: string } | Resolution;

/** Runs `work` over `items` a few at a time; the results keep the order of `items`. */
async function inOrder<T, R>(items: readonly T[], work: (item: T) => Promise<R>, onDone: (done: number) => void): Promise<R[]> {
    const results = new Array<R>(items.length);
    let next = 0;
    let done = 0;
    await Promise.all(
        Array.from({ length: Math.min(LOOKUPS_AT_ONCE, items.length) }, async () => {
            while (next < items.length) {
                const index = next++;
                results[index] = await work(items[index]);
                onDone(++done);
            }
        })
    );
    return results;
}

/** The tracks of the linked remote playlist; `undefined`, with the link dropped, when the source says it was deleted. */
async function remoteTracksOf({ port, links }: SyncDeps, link: PlaylistLink): Promise<Track[] | undefined> {
    try {
        return await port.tracks(link.remoteId);
    } catch (error) {
        if (!port.isMissing?.(error)) {
            throw error;
        }
        await links.remove(link.playlistId, link.source);
        return undefined;
    }
}

/** Sends the local playlist to the linked remote one, creating it the first time. Adds what the remote lacks, in local order, and never removes anything unless `mirror`. */
export async function exportPlaylist(deps: SyncDeps, playlistId: string, options: ExportOptions = {}): Promise<ExportResult> {
    const { port, links, playlists } = deps;
    const info = await playlists.get(playlistId);
    if (!info) {
        throw new Error('Playlist not found');
    }
    let link = await links.get(playlistId, port.source);
    let remoteTracks: Track[] = [];
    if (link) {
        const found = await remoteTracksOf(deps, link);
        remoteTracks = found ?? [];
        link = found ? link : undefined;
    }
    const created = !link;
    if (!link) {
        link = { playlistId, source: port.source, remoteId: await port.create(info.name, info.description) };
        await links.set(link);
    }
    const { remoteId } = link;
    const remoteIndex = new IdentityIndex<string>();
    remoteTracks.forEach((track) => remoteIndex.add(refAt(track, port.source), identityOf(track), track.refs));

    const seen = new IdentityIndex<number>();
    const unique: Track[] = [];
    for (const { track } of await playlists.entries(playlistId)) {
        if (!seen.find(identityOf(track), track.refs).length) {
            seen.add(unique.length, identityOf(track), track.refs);
            unique.push(track);
        }
    }
    const total = unique.length;
    const outcomes = await inOrder(
        unique,
        async (track): Promise<Outcome> => {
            const [held] = remoteIndex.find(identityOf(track), track.refs);
            return held ? { state: 'there', remoteId: held } : resolveOnSource(track, port.source, port.search);
        },
        (done) => options.onProgress?.(done, total)
    );

    const result: ExportResult = { remoteId, created, added: 0, alreadyThere: 0, removed: 0, skipped: [] };
    const desired: string[] = [];
    const toAdd: Track[] = [];
    const held = new Set(remoteTracks.map((track) => refAt(track, port.source)));
    outcomes.forEach((outcome, index) => {
        if (outcome.state === 'skipped') {
            result.skipped.push({ track: unique[index], reason: outcome.reason });
            return;
        }
        if (!desired.includes(outcome.remoteId)) {
            desired.push(outcome.remoteId);
        }
        if (outcome.state === 'there') {
            result.alreadyThere++;
        } else if (!held.has(outcome.remoteId)) {
            held.add(outcome.remoteId);
            toAdd.push(outcome.track);
        } else {
            result.alreadyThere++;
        }
    });

    const size = options.batchSize ?? BATCH_SIZE;
    for (let start = 0; start < toAdd.length; start += size) {
        const batch = toAdd.slice(start, start + size);
        await port.add(remoteId, batch);
        result.added += batch.length;
    }

    if (options.mirror) {
        const { removals, moves } = planMirror((await port.tracks(remoteId)).map((track) => refAt(track, port.source)), desired);
        for (const index of removals) {
            await port.removeAt(remoteId, index);
        }
        for (const { from, to } of moves) {
            await port.move(remoteId, from, to);
        }
        result.removed = removals.length;
    }
    await links.markSynced(playlistId, port.source);
    return result;
}

/** Adds to the local playlist what the linked remote one holds and it does not. */
export async function pullPlaylist(deps: SyncDeps, playlistId: string): Promise<PullResult> {
    const { port, links, playlists } = deps;
    const link = await links.get(playlistId, port.source);
    if (!link) {
        throw new Error(`Playlist is not linked to ${port.source}`);
    }
    const remoteTracks = await remoteTracksOf(deps, link);
    if (!remoteTracks) {
        throw new Error(`The ${port.source} playlist no longer exists`);
    }
    const { added } = await playlists.add(playlistId, remoteTracks);
    await links.markSynced(playlistId, port.source);
    return { added: added.length };
}

/** "Sync now": pull, then push the difference. Never removes anything. */
export async function syncPlaylist(deps: SyncDeps, playlistId: string, options: ExportOptions = {}): Promise<{ pulled: PullResult; pushed: ExportResult }> {
    const pulled = await pullPlaylist(deps, playlistId);
    return { pulled, pushed: await exportPlaylist(deps, playlistId, { ...options, mirror: false }) };
}

export interface RemoteCopy {
    source: SourceId;
    remoteId: string;
    title: string;
    description?: string;
    owner?: string;
    tracks: readonly Track[];
}

/** A new local playlist with every track of a source playlist, linked when `link` says the source can be written to and pulled again. */
export async function importPlaylist(deps: Pick<SyncDeps, 'links' | 'playlists'>, remote: RemoteCopy, options: { link: boolean }): Promise<{ playlistId: string; added: number }> {
    const created = await deps.playlists.create({ name: remote.title, description: remote.description, owner: remote.owner });
    const { added } = await deps.playlists.add(created.id, remote.tracks, { allowDuplicates: true });
    if (options.link) {
        await deps.links.set({ playlistId: created.id, source: remote.source, remoteId: remote.remoteId });
        await deps.links.markSynced(created.id, remote.source);
    }
    return { playlistId: created.id, added: added.length };
}

export function exportSummary(result: Pick<ExportResult, 'added' | 'skipped'>): string {
    return `${result.added} added, ${result.skipped.length} skipped`;
}

export function syncSummary({ pulled, pushed }: { pulled: PullResult; pushed: ExportResult }): string {
    const parts = [pulled.added ? `${pulled.added} added here` : '', pushed.added ? `${pushed.added} added to Tidal` : '', pushed.skipped.length ? `${pushed.skipped.length} skipped` : ''].filter(Boolean);
    return parts.length ? parts.join(', ') : 'Already in sync';
}

export interface ExportReport {
    title: string;
    name: string;
    summary: string;
    details: string;
    skipped: { key: string; title: string; subtitle: string }[];
}

/** What the result sheet shows for an export of the playlist `name`. */
export function exportReport(name: string, result: ExportResult): ExportReport {
    return {
        title: result.created ? 'Exported to Tidal' : 'Updated on Tidal',
        name,
        summary: exportSummary(result),
        details: [result.alreadyThere ? `${result.alreadyThere} already there` : '', result.removed ? `${result.removed} removed` : ''].filter(Boolean).join(' · '),
        skipped: result.skipped.map(({ track, reason }, index) => ({ key: `${index}:${track.refs[0]?.id ?? track.title}`, title: track.title, subtitle: [track.artists[0]?.name, SKIP_MESSAGE[reason]].filter(Boolean).join(' · ') }))
    };
}
