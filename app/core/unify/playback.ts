import type { SourceRef, Track } from '../model/types';
import { StreamError, type StreamContext, type StreamInfo } from '../source';
import type { LocalCopyKind } from '../player/localCopy';
import { type PriorityConfig, sortRefs } from './priority';

export interface ResolveAttempt {
    ref: SourceRef;
    error: StreamError;
}

export interface ResolvedPlayback {
    ref: SourceRef;
    stream: StreamInfo;
    /** Refs tried before this one, so the UI can say "played from YouTube, Tidal was unavailable". */
    skipped: ResolveAttempt[];
    /** Set when a downloaded or scanned file of this device plays in place of the streamed source. */
    copy?: LocalCopyKind;
}

export class NoPlayableSourceError extends Error {
    constructor(
        readonly track: Track,
        readonly attempts: ResolveAttempt[]
    ) {
        super(`No source can play "${track.title}"`);
        this.name = 'NoPlayableSourceError';
    }
}

export type StreamResolver = (ref: SourceRef, context: StreamContext) => Promise<StreamInfo>;

function toStreamError(error: unknown, ref: SourceRef): StreamError {
    if (error instanceof StreamError) {
        return error;
    }
    return new StreamError('unknown', error instanceof Error ? error.message : String(error), ref);
}

/**
 * Walks the refs in priority order and returns the first that resolves. A ref that fails for a reason another source could cure (unavailable, region, login) is skipped and flagged `available: false`; a network failure stops the walk, since the next source would fail the same way.
 */
export async function resolvePlayback(track: Track, config: PriorityConfig, resolve: StreamResolver, context: StreamContext): Promise<ResolvedPlayback> {
    const skipped: ResolveAttempt[] = [];
    for (const ref of sortRefs(track.refs, config)) {
        try {
            const stream = await resolve(ref, context);
            return { ref, stream, skipped };
        } catch (error) {
            const streamError = toStreamError(error, ref);
            skipped.push({ ref, error: streamError });
            ref.available = false;
            if (!streamError.isWorthFallingBack) {
                break;
            }
        }
    }
    throw new NoPlayableSourceError(track, skipped);
}
