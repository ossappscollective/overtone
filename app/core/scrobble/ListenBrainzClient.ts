import type { HttpPort, HttpResponse } from '../source';
import { type Listen, toPayload } from './listen';

export const DEFAULT_API_ROOT = 'https://api.listenbrainz.org/1';

/** What the user typed for a self-hosted server as the API root (`…/1`), or undefined when it is not an http address. */
export function listenBrainzApiRoot(input: string): string | undefined {
    const trimmed = input.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) {
        return undefined;
    }
    return /\/1$/.test(trimmed) ? trimmed : `${trimmed}/1`;
}

export type TokenCheck = { kind: 'valid'; userName: string } | { kind: 'invalid'; message: string } | { kind: 'unreachable'; message: string };

export type SubmitResult =
    | { kind: 'ok' }
    /** 401: the token was revoked or is wrong; retrying cannot help until the user fixes it. */
    | { kind: 'invalid-token' }
    /** 400: ListenBrainz refuses this payload for good. */
    | { kind: 'rejected'; message: string }
    /** Offline, rate limited or a server error: try again later (`afterMs` when the server said when). */
    | { kind: 'retry'; message: string; afterMs?: number };

function headerOf(response: HttpResponse, name: string): string | undefined {
    const wanted = name.toLowerCase();
    return Object.entries(response.headers).find(([key]) => key.toLowerCase() === wanted)?.[1];
}

async function errorOf(response: HttpResponse): Promise<string | undefined> {
    try {
        const body = await response.json<{ error?: string; message?: string }>();
        return body.error ?? body.message;
    } catch {
        return undefined;
    }
}

/** The part of the ListenBrainz API the app uses, over the injected `HttpPort`. The token only ever goes into the Authorization header and is never part of a message. */
export class ListenBrainzClient {
    constructor(
        private readonly http: HttpPort,
        private readonly apiRoot: () => string = () => DEFAULT_API_ROOT
    ) {}

    async validateToken(token: string, signal?: AbortSignal): Promise<TokenCheck> {
        try {
            const response = await this.http.request({ url: `${this.apiRoot()}/validate-token`, headers: { Authorization: `Token ${token}` }, cache: { policy: 'noCache' }, signal });
            const body = await response.json<{ valid?: boolean; user_name?: string; message?: string }>();
            return body.valid && body.user_name ? { kind: 'valid', userName: body.user_name } : { kind: 'invalid', message: body.message ?? 'Invalid token' };
        } catch (error) {
            return { kind: 'unreachable', message: this.scrub(error, token) };
        }
    }

    submit(token: string, listens: readonly Listen[], signal?: AbortSignal): Promise<SubmitResult> {
        return this.send(token, listens.length === 1 ? 'single' : 'import', listens.map((listen) => toPayload(listen)), signal);
    }

    playingNow(token: string, listen: Listen, signal?: AbortSignal): Promise<SubmitResult> {
        return this.send(token, 'playing_now', [toPayload(listen, { playingNow: true })], signal);
    }

    private async send(token: string, type: 'single' | 'import' | 'playing_now', payload: unknown[], signal?: AbortSignal): Promise<SubmitResult> {
        let response: HttpResponse;
        try {
            response = await this.http.request({ url: `${this.apiRoot()}/submit-listens`, method: 'POST', headers: { Authorization: `Token ${token}` }, body: { listen_type: type, payload }, cache: { policy: 'noCache' }, signal });
        } catch (error) {
            return { kind: 'retry', message: this.scrub(error, token) };
        }
        if (response.status >= 200 && response.status < 300) {
            return { kind: 'ok' };
        }
        if (response.status === 401) {
            return { kind: 'invalid-token' };
        }
        const message = await errorOf(response);
        if (response.status === 429) {
            const seconds = Number(headerOf(response, 'x-ratelimit-reset-in') ?? headerOf(response, 'retry-after'));
            return { kind: 'retry', message: 'Rate limited', ...(Number.isFinite(seconds) && seconds > 0 ? { afterMs: seconds * 1000 } : {}) };
        }
        if (response.status >= 400 && response.status < 500) {
            return { kind: 'rejected', message: message ?? `HTTP ${response.status}` };
        }
        return { kind: 'retry', message: message ?? `HTTP ${response.status}` };
    }

    private scrub(error: unknown, token: string): string {
        return (error instanceof Error ? error.message : String(error)).split(token).join('***');
    }
}
