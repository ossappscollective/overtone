import { DURATION_TOLERANCE_MS } from '../match/cluster';
import { normalizeIsrc } from '../match/normalize';
import type { Album, Artist, SourceRef, Track } from '../model/types';
import type { LinkStore } from '../hub/MusicHub';
import { pickAlbumCounterpart, pickArtistCounterpart, pickTrackCounterpart } from '../unify/bridge';
import { bridgeQuery } from '../unify/bridge';
import type { FavouritesStore } from './FavouritesStore';
import type { IdentityEntity, IdentityKind } from './identity';
import type { LikeDeclines, RemoteFavourites } from './RemoteFavourites';

export const RECONCILE_LIMIT = 15;
const KINDS: readonly IdentityKind[] = ['track', 'album', 'artist'];

/** What the Tidal catalog can be asked. Rejects when Tidal does not answer. */
export interface TidalLookup {
    byIsrc(isrc: string, signal?: AbortSignal): Promise<Track[]>;
    search(query: string, signal?: AbortSignal): Promise<{ tracks: Track[]; albums: Album[]; artists: Artist[] }>;
}

export interface ReconcilePorts {
    favourites: FavouritesStore;
    /** `entity_link`: the counterpart found, or a miss that is not asked again until the link store lets it expire (7 days). */
    links: LinkStore;
    declines: LikeDeclines;
    remote: RemoteFavourites;
    lookup: TidalLookup;
    now(): number;
}

export interface ReconcileResult {
    /** Searches made. */
    checked: number;
    matched: number;
    missed: number;
    /** Searches that got no answer: tried again at the next run. */
    failed: number;
}

const tidalRefOf = (entity: { refs: readonly SourceRef[] }) => entity.refs.find((ref) => ref.source === 'tidal');

/** The likes that have no Tidal ref, newest first. */
async function candidatesOf(favourites: FavouritesStore, kind: IdentityKind): Promise<IdentityEntity[]> {
    const liked = kind === 'track' ? await favourites.list('track') : kind === 'album' ? await favourites.list('album') : await favourites.list('artist');
    return liked.map((item) => item.entity).filter((entity) => !tidalRefOf(entity));
}

/**
 * Looks for the Tidal copy of liked songs, albums and artists that have none, and gives the like that ref, which queues the push (`LikeSync.record`). A track is looked up by ISRC first, then by title, artist and a length within 3 s.
 * A search that finds nothing is remembered in `entity_link` and not repeated before it expires. A run makes at most `limit` searches.
 */
export class LikeReconciler {
    constructor(private readonly ports: ReconcilePorts) {}

    async run(options: { limit?: number; signal?: AbortSignal } = {}): Promise<ReconcileResult> {
        const result: ReconcileResult = { checked: 0, matched: 0, missed: 0, failed: 0 };
        const limit = options.limit ?? RECONCILE_LIMIT;
        let consecutiveFailures = 0;
        for (const kind of KINDS) {
            for (const entity of await candidatesOf(this.ports.favourites, kind)) {
                if (result.checked + result.failed >= limit || consecutiveFailures >= 2 || options.signal?.aborted) {
                    return result;
                }
                const known = await this.knownCounterpart(entity);
                if (known === 'recent miss' || (await this.ports.declines.isDeclined('tidal', kind, entity.refs))) {
                    continue;
                }
                try {
                    const counterpart = known ?? (await this.find(entity, options.signal));
                    if (!known) {
                        result.checked++;
                    }
                    consecutiveFailures = 0;
                    await this.settle(entity, counterpart, result);
                } catch {
                    result.failed++;
                    consecutiveFailures++;
                }
            }
        }
        return result;
    }

    private async knownCounterpart(entity: IdentityEntity): Promise<IdentityEntity | 'recent miss' | undefined> {
        let missed = 0;
        for (const ref of entity.refs) {
            const link = await this.ports.links.get(ref, 'tidal');
            if (link) {
                return { ...entity, refs: [link] };
            }
            missed += link === null ? 1 : 0;
        }
        return entity.refs.length && missed === entity.refs.length ? 'recent miss' : undefined;
    }

    private async settle(entity: IdentityEntity, counterpart: IdentityEntity | undefined, result: ReconcileResult): Promise<void> {
        const found = counterpart && tidalRefOf(counterpart);
        for (const ref of entity.refs) {
            if (!(await this.ports.links.get(ref, 'tidal')) || !found) {
                await this.ports.links.put(ref, 'tidal', found ?? null);
            }
        }
        if (!counterpart || !found) {
            result.missed++;
            return;
        }
        if ((await this.ports.favourites.addRefs(counterpart, { target: entity })).length) {
            result.matched++;
        }
    }

    private async find(entity: IdentityEntity, signal?: AbortSignal): Promise<IdentityEntity | undefined> {
        if (entity.kind === 'track') {
            const isrc = normalizeIsrc(entity.isrc);
            if (isrc) {
                const byCode = (await this.ports.lookup.byIsrc(isrc, signal)).find((candidate) => normalizeIsrc(candidate.isrc) === isrc);
                if (byCode) {
                    return byCode;
                }
            }
            const { tracks } = await this.ports.lookup.search(bridgeQuery(entity), signal);
            return pickTrackCounterpart(entity, tracks.filter((candidate) => !entity.durationMs || !candidate.durationMs || Math.abs(candidate.durationMs - entity.durationMs) <= DURATION_TOLERANCE_MS))?.candidate;
        }
        if (entity.kind === 'album') {
            const { albums } = await this.ports.lookup.search(`${entity.artists[0]?.name ?? ''} ${entity.title}`.trim(), signal);
            return pickAlbumCounterpart(entity, albums)?.candidate;
        }
        const { artists } = await this.ports.lookup.search(entity.name, signal);
        return pickArtistCounterpart(entity, artists)?.candidate;
    }
}
