import type { SourceAccount } from '../source';
import type { FavouriteChange, FavouritesStore } from './FavouritesStore';
import type { IdentityKind } from './identity';
import type { LikeOutbox } from './LikeOutbox';

const KINDS: readonly IdentityKind[] = ['track', 'album', 'artist'];
/** A dead network fails every entry: a pass gives up after this many failures in a row and the entries wait for their backoff. */
const MAX_CONSECUTIVE_FAILURES = 3;

export interface LikeSyncPorts {
    favourites: FavouritesStore;
    outbox: LikeOutbox;
    /** The Tidal account, undefined while the user is signed out. */
    account(): SourceAccount | undefined;
    now(): number;
}

export interface FlushResult {
    sent: number;
    failed: number;
}

export type PullResult = { imported: Record<IdentityKind, number> };

/** Whether the favourites of the account are worth fetching again: never done, forced, or older than `minIntervalMs`. */
export function shouldPull(lastPullAt: number | undefined, now: number, minIntervalMs: number, force = false): boolean {
    return force || lastPullAt === undefined || now - lastPullAt >= minIntervalMs;
}

/**
 * Keeps the favourites of the app and of the Tidal account together. Push: every like or unlike that has a Tidal ref is queued in the outbox and sent by `flush`, which survives being offline or signed out.
 * Pull: the account's favourites are imported into the local ones. Local likes the account does not have are kept (they may predate the sign in), and what the user unliked but has not synced yet is not brought back.
 */
export class LikeSync {
    private flushing: Promise<FlushResult> | undefined;

    constructor(private readonly ports: LikeSyncPorts) {}

    /** Queues a like or unlike for each Tidal ref the change touched. Other sources stay local. */
    async record(change: FavouriteChange): Promise<void> {
        const tidalRefs = change.refs.filter((ref) => ref.source === 'tidal');
        for (const ref of new Map(tidalRefs.map((candidate) => [candidate.id, candidate])).values()) {
            await this.ports.outbox.enqueue('tidal', ref.id, change.liked, { ...change.entity, refs: [ref] });
        }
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

    /** Imports the account's favourites. Throws, and changes nothing for the kind that failed, when the account cannot be read. */
    async pull(signal?: AbortSignal): Promise<PullResult> {
        const imported: Record<IdentityKind, number> = { track: 0, album: 0, artist: 0 };
        const account = this.ports.account();
        if (!account) {
            return { imported };
        }
        for (const kind of KINDS) {
            const remote = await account.favourites(kind, signal);
            const pending = await this.ports.outbox.pendingFor(kind);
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
        return { imported };
    }
}
