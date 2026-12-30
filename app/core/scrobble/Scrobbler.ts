import { trackFingerprint } from '../match/normalize';
import type { Track } from '../model/types';
import type { ListenBrainzClient, SubmitResult } from './ListenBrainzClient';
import type { ScrobbleOutbox } from './ScrobbleOutbox';
import { type Listen, listenOf, MIN_SCROBBLE_TRACK_MS, shouldScrobble } from './listen';

/** ListenBrainz takes up to 1000 listens per request; 100 keeps a request small on a bad connection. */
export const BATCH_SIZE = 100;

export interface ScrobbleStatus {
    /** Epoch ms of the last successful submission, with how many listens it carried. */
    lastAt?: number;
    lastCount?: number;
    /** Why the last attempt failed; cleared by the next success. */
    lastError?: string;
    /** Listens still waiting in the outbox. */
    pending: number;
}

export interface FlushResult {
    sent: number;
    /** Left in the outbox for a later try. */
    failed: number;
    /** Refused by ListenBrainz for good, or failed too many times. */
    dropped: number;
}

export interface ScrobblerPorts {
    client: Pick<ListenBrainzClient, 'submit' | 'playingNow'>;
    outbox: ScrobbleOutbox;
    /** The user's token, undefined when none is saved. */
    token(): string | undefined;
    enabled(): boolean;
    now(): number;
    /** Called after every pass and every queued listen, to show and keep the status. */
    report(status: ScrobbleStatus): void;
    initial?: ScrobbleStatus;
}

const REJECTED_TOKEN = 'ListenBrainz rejected the token';

/**
 * Scrobbles what the player plays to ListenBrainz, whichever source it came from. The local play history stays the truth: this only queues a copy of each qualifying listen in the outbox and
 * sends it when it can. Nothing here throws; a failure leaves the listens queued for the next pass.
 */
export class Scrobbler {
    private flushing: Promise<FlushResult> | undefined;
    private status: ScrobbleStatus;
    private playingSince?: { key: string; at: number };

    constructor(private readonly ports: ScrobblerPorts) {
        this.status = ports.initial ?? { pending: 0 };
    }

    private active(): string | undefined {
        return this.ports.enabled() ? this.ports.token() : undefined;
    }

    /** A track began: remembers the time (the listen is dated to its start) and tells ListenBrainz it is playing now. */
    async started(track: Track): Promise<void> {
        this.playingSince = { key: trackFingerprint(track), at: this.ports.now() };
        const token = this.active();
        if (!token || (track.durationMs > 0 && track.durationMs < MIN_SCROBBLE_TRACK_MS)) {
            return;
        }
        const result = await this.ports.client.playingNow(token, listenOf(track, this.playingSince.at)).catch((): SubmitResult => ({ kind: 'ok' }));
        if (result.kind === 'invalid-token') {
            await this.setStatus({ lastError: REJECTED_TOKEN });
        }
    }

    /** A track was left after `listenedMs`: queues it when it counts, then sends what is due. */
    async listened(track: Track, listenedMs: number): Promise<void> {
        const start = this.playingSince?.key === trackFingerprint(track) ? this.playingSince.at : this.ports.now() - listenedMs;
        this.playingSince = undefined;
        if (!this.active() || !shouldScrobble(track, listenedMs)) {
            return;
        }
        await this.ports.outbox.enqueue(listenOf(track, start));
        await this.flush();
    }

    /** Sends the outbox in batches. `force` ignores the wait after earlier failures ("Submit pending"). A call made while a pass runs joins it. */
    flush(options: { force?: boolean } = {}): Promise<FlushResult> {
        this.flushing ??= this.run(options.force ?? false).finally(() => (this.flushing = undefined));
        return this.flushing;
    }

    private async run(force: boolean): Promise<FlushResult> {
        const result: FlushResult = { sent: 0, failed: 0, dropped: 0 };
        const token = this.active();
        if (!token) {
            await this.setStatus({});
            return result;
        }
        if (force) {
            await this.ports.outbox.releaseAll();
        }
        let error: string | undefined;
        for (;;) {
            const batch = await this.ports.outbox.due(BATCH_SIZE, this.ports.now());
            if (!batch.length) {
                break;
            }
            const outcome = await this.sendBatch(token, batch, result);
            if (outcome) {
                error = outcome;
                break;
            }
        }
        await this.setStatus(result.sent ? { lastAt: this.ports.now(), lastCount: result.sent, lastError: error } : { lastError: error ?? this.status.lastError });
        return result;
    }

    /** Resolves with an error message when the pass must stop, undefined to go on. */
    private async sendBatch(token: string, batch: Awaited<ReturnType<ScrobbleOutbox['due']>>, result: FlushResult): Promise<string | undefined> {
        const { outbox } = this.ports;
        const answer = await this.ports.client.submit(token, batch.map((entry) => entry.listen));
        switch (answer.kind) {
            case 'ok':
                await outbox.complete(batch.map((entry) => entry.id));
                result.sent += batch.length;
                return undefined;
            case 'invalid-token':
                result.failed += batch.length;
                return REJECTED_TOKEN;
            case 'rejected': {
                if (batch.length === 1) {
                    await outbox.complete([batch[0].id]);
                    result.dropped++;
                    return undefined;
                }
                // one bad listen refuses the whole request: send them one by one to find it
                for (const entry of batch) {
                    const single = await this.sendBatch(token, [entry], result);
                    if (single) {
                        return single;
                    }
                }
                return undefined;
            }
            case 'retry':
                const dropped = await outbox.fail(batch.map((entry) => entry.id), answer.message, answer.afterMs, this.ports.now());
                result.dropped += dropped;
                result.failed += batch.length - dropped;
                return answer.message;
        }
    }

    private async setStatus(patch: Partial<ScrobbleStatus>): Promise<void> {
        this.status = { ...this.status, ...patch, pending: await this.ports.outbox.count() };
        if (!patch.lastError && 'lastError' in patch) {
            delete this.status.lastError;
        }
        this.ports.report(this.status);
    }
}
