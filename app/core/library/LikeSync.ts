import type { Album, Artist, SourceRef, Track } from '../model/types';
import type { SourceAccount } from '../source';
import type { FavouriteChange, FavouritesStore } from './FavouritesStore';
import type { IdentityKind } from './identity';
import type { LikeOutbox } from './LikeOutbox';
import type { LikeDeclines, RemoteFavourites } from './RemoteFavourites';

const KINDS: readonly IdentityKind[] = ['track', 'album', 'artist'];
/** A dead network fails every entry: a pass gives up after this many failures in a row and the entries wait for their backoff. */
const MAX_CONSECUTIVE_FAILURES = 3;
/** An answer that drops more than this many items, and more than half of what the account listed before, is taken for a truncated fetch, not for the user unliking all that. */
const MASS_UNLIKE_MIN = 10;

export interface LikeSyncPorts {
    favourites: FavouritesStore;
    outbox: LikeOutbox;
    remote: RemoteFavourites;
    declines: LikeDeclines;
    /** The Tidal account, undefined while the user is signed out. */
    account(): SourceAccount | undefined;
    now(): number;
}

export interface FlushResult {
    sent: number;
    failed: number;
}

export type PullResult = { imported: Record<IdentityKind, number>; removed: Record<IdentityKind, number> };

/** Where a liked item stands against the Tidal account: `local` has no Tidal ref (kept on this device), `pending` waits in the outbox, `synced` is on the account. */
export type LikeState = 'synced' | 'pending' | 'local';

export function likeStateOf(entity: { refs: readonly SourceRef[] }, pending: ReadonlyMap<string, boolean>): LikeState {
    const tidalRefs = entity.refs.filter((ref) => ref.source === 'tidal');
    if (!tidalRefs.length) {
        return 'local';
    }
    return tidalRefs.some((ref) => pending.get(`tidal:${ref.id}`) === true) ? 'pending' : 'synced';
}

/** Whether the favourites of the account are worth fetching again: never done, forced, or older than `minIntervalMs`. */
export function shouldPull(lastPullAt: number | undefined, now: number, minIntervalMs: number, force = false): boolean {
    return force || lastPullAt === undefined || now - lastPullAt >= minIntervalMs;
}

/**
 * Keeps the favourites of the app and of the Tidal account together. Push: every like or unlike that has a Tidal ref is queued in the outbox and sent by `flush`, which survives being offline or signed out.
 * Pull: the account's favourites are imported into the local ones, and what the account had at the previous pull and no longer has is unliked here (only its Tidal refs; see `unlikeVanished`). Local likes the account never had are kept
 * (they may predate the sign in), and what the user unliked but has not synced yet is not brought back.
 */
export class LikeSync {
    private flushing: Promise<FlushResult> | undefined;

    constructor(private readonly ports: LikeSyncPorts) {}

    /** Queues a like or unlike for each Tidal ref the change touched. Other sources stay local. */
    async record(change: FavouriteChange): Promise<void> {
        const tidalRefs = change.refs.filter((ref) => ref.source === 'tidal');
        if (change.liked && !change.learned) {
            await this.ports.declines.clear('tidal', change.entity.kind, change.entity.refs);
        }
        const pending = await this.ports.outbox.pendingFor(change.entity.kind);
        for (const ref of new Map(tidalRefs.map((candidate) => [candidate.id, candidate])).values()) {
            // already on the account and nothing queued against it: a like found by a later match, or imported, has nothing to send
            if (change.liked && !pending.has(`tidal:${ref.id}`) && (await this.ports.remote.has('tidal', change.entity.kind, ref.id))) {
                continue;
            }
            await this.ports.outbox.enqueue('tidal', ref.id, change.liked, { ...change.entity, refs: [ref] });
        }
    }

    /** Whether a like is on the account, waiting to be sent, or has no Tidal copy; undefined when the entity is not liked. */
    async stateOf(entity: Track | Album | Artist): Promise<LikeState | undefined> {
        const refs = await this.ports.favourites.likedRefs(entity);
        return refs.length ? likeStateOf({ refs }, await this.ports.outbox.pendingFor(entity.kind)) : undefined;
    }

    /** `stateOf` for items that carry the refs of their like (a liked list): one outbox read for all of them. */
    async statesOf(entities: readonly (Track | Album | Artist)[]): Promise<LikeState[]> {
        const pending = new Map<IdentityKind, Map<string, boolean>>();
        for (const kind of KINDS) {
            pending.set(kind, await this.ports.outbox.pendingFor(kind));
        }
        return entities.map((entity) => likeStateOf(entity, pending.get(entity.kind) ?? new Map()));
    }

    /** Sends what is due. A pass started while another runs joins it. */
    flush(): Promise<FlushResult> {
        this.flushing ??= this.run().finally(() => (this.flushing = undefined));
        return this.flushing;
    }

    private async run(): Promise<FlushResult> {
        const result = { sent: 0, failed: 0 };
        const account = this.ports.account();
        if (!account) {
            return result;
        }
        let consecutive = 0;
        for (const entry of await this.ports.outbox.due(this.ports.now())) {
            try {
                await account.setFavourite(entry.entity, entry.liked);
                await this.ports.outbox.complete(entry.id);
                await (entry.liked ? this.ports.remote.add(entry.source, entry.kind, entry.sourceId) : this.ports.remote.remove(entry.source, entry.kind, entry.sourceId));
                result.sent++;
                consecutive = 0;
            } catch (error) {
                await this.ports.outbox.fail(entry.id, error instanceof Error ? error.message : String(error), this.ports.now());
                result.failed++;
                if (++consecutive >= MAX_CONSECUTIVE_FAILURES) {
                    break;
                }
            }
        }
        return result;
    }

    /** Imports the account's favourites and mirrors what it dropped. Throws, and changes nothing for the kind that failed, when the account cannot be read. */
    async pull(signal?: AbortSignal): Promise<PullResult> {
        const imported: Record<IdentityKind, number> = { track: 0, album: 0, artist: 0 };
        const removed: Record<IdentityKind, number> = { track: 0, album: 0, artist: 0 };
        const account = this.ports.account();
        if (!account) {
            return { imported, removed };
        }
        for (const kind of KINDS) {
            const remote = await account.favourites(kind, signal);
            const pending = await this.ports.outbox.pendingFor(kind);
            const remoteIds = new Set(remote.flatMap((entity) => entity.refs.filter((ref) => ref.source === 'tidal').map((ref) => ref.id)));
            const previous = await this.ports.remote.ids('tidal', kind);
            const vanished = [...previous].filter((id) => !remoteIds.has(id) && !pending.has(`tidal:${id}`));
            if (this.isTrustworthy(previous.size, remoteIds.size, vanished.length)) {
                removed[kind] = await this.unlikeVanished(kind, vanished);
                await this.ports.remote.replace('tidal', kind, remoteIds);
            } else {
                await this.ports.remote.replace('tidal', kind, new Set([...previous, ...remoteIds]));
            }
            const base = this.ports.now();
            for (const [index, entity] of remote.entries()) {
                const tidalId = entity.refs.find((ref) => ref.source === 'tidal')?.id;
                if (tidalId && pending.get(`tidal:${tidalId}`) === false) {
                    continue;
                }
                // the account lists newest first and gives no like date here: keep that order with one millisecond per place
                if (await this.ports.favourites.like(entity, { at: base - index, silent: true })) {
                    imported[kind]++;
                }
            }
        }
        return { imported, removed };
    }

    /** An empty answer after a non empty one, or one that lost most of the list, is more likely a broken fetch than the user unliking everything: remove nothing then. */
    private isTrustworthy(previous: number, current: number, vanished: number): boolean {
        if (!vanished) {
            return true;
        }
        if (!current) {
            return false;
        }
        return vanished <= MASS_UNLIKE_MIN || vanished <= previous / 2;
    }

    /**
     * What the account had at the last pull and no longer has was removed there. Its Tidal refs leave the likes. A like that has a ref of another source (liked through YouTube too) stays, and Tidal is not offered it again;
     * a like that was only ever local is not in the previous set, so it is never touched here.
     */
    private async unlikeVanished(kind: IdentityKind, ids: readonly string[]): Promise<number> {
        const touched = await this.ports.favourites.removeRefs(
            kind,
            ids.map((id) => ({ source: 'tidal' as const, id }))
        );
        let unliked = 0;
        for (const { remaining } of touched) {
            if (remaining.length) {
                await this.ports.declines.decline('tidal', kind, remaining);
            } else {
                unliked++;
            }
        }
        return unliked;
    }
}
