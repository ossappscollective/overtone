import { ApplicationSettings } from '@nativescript/core';
import { get, writable } from 'svelte/store';
import { retryDelayMs } from '~/core/library/LikeOutbox';
import type { Track } from '~/core/model/types';
import { ListenBrainzClient, type TokenCheck } from '~/core/scrobble/ListenBrainzClient';
import { ScrobbleOutbox } from '~/core/scrobble/ScrobbleOutbox';
import { type ScrobbleStatus, Scrobbler } from '~/core/scrobble/Scrobbler';
import { nativeHttp } from '../http';
import { libraryPort } from '../library/port';
import { nativeVault } from '../secureVault';

// the token is the only secret: it lives in the vault and is never logged, shown or written to preferences
const TOKEN_KEY = 'listenbrainz_token';
const KEY_ENABLED = 'listenbrainz_enabled';
const KEY_USER = 'listenbrainz_user';
const KEY_STATUS = 'listenbrainz_status';

function storedStatus(): ScrobbleStatus {
    try {
        return { pending: 0, ...JSON.parse(ApplicationSettings.getString(KEY_STATUS, '{}')) };
    } catch {
        return { pending: 0 };
    }
}

export const listenBrainzEnabled = writable<boolean>(ApplicationSettings.getBoolean(KEY_ENABLED, false));
/** The ListenBrainz user the saved token belongs to (not a secret). */
export const listenBrainzUser = writable<string>(ApplicationSettings.getString(KEY_USER, ''));
export const scrobbleStatus = writable<ScrobbleStatus>(storedStatus());

listenBrainzEnabled.subscribe((value) => ApplicationSettings.setBoolean(KEY_ENABLED, value));
listenBrainzUser.subscribe((value) => ApplicationSettings.setString(KEY_USER, value));

const outbox = new ScrobbleOutbox(libraryPort);

export const scrobbler = new Scrobbler({
    client: new ListenBrainzClient(nativeHttp),
    outbox,
    token: () => nativeVault.get(TOKEN_KEY),
    enabled: () => get(listenBrainzEnabled),
    now: Date.now,
    report: (status) => {
        scrobbleStatus.set(status);
        ApplicationSettings.setString(KEY_STATUS, JSON.stringify(status));
    },
    initial: storedStatus()
});

let retryTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleRetry() {
    retryTimer ??= setTimeout(() => {
        retryTimer = undefined;
        void flushScrobbles();
    }, retryDelayMs(2));
}

/** Sends what is queued; what fails is tried again after a wait. Never throws. */
export async function flushScrobbles(force = false): Promise<void> {
    try {
        const { sent, failed, dropped } = await scrobbler.flush({ force });
        DEV_LOG && console.log('[scrobble] flushed', sent, failed, dropped);
        if (failed) {
            scheduleRetry();
        }
    } catch (error) {
        console.error('scrobble flush failed', error);
    }
}

/** What the player reports: "playing now" at the start, the listen when the track is left. Neither throws. */
export function scrobbleStarted(track: Track): void {
    void scrobbler.started(track).catch((error) => console.error('scrobble now playing failed', error));
}

export function scrobbleListened(track: Track, listenedMs: number): void {
    void scrobbler
        .listened(track, listenedMs)
        .then(() => get(scrobbleStatus).lastError && scheduleRetry())
        .catch((error) => console.error('scrobble failed', error));
}

export const hasListenBrainzToken = (): boolean => !!nativeVault.get(TOKEN_KEY);

/** Checks the token with ListenBrainz. A valid one is saved, remembered by its user name and switches scrobbling on. */
export async function connectListenBrainz(token: string): Promise<TokenCheck> {
    const trimmed = token.trim();
    const check = await new ListenBrainzClient(nativeHttp).validateToken(trimmed);
    if (check.kind === 'valid') {
        nativeVault.set(TOKEN_KEY, trimmed);
        listenBrainzUser.set(check.userName);
        listenBrainzEnabled.set(true);
        void flushScrobbles(true);
    }
    return check;
}

/** Forgets the token. Listens still waiting stay in the outbox until a token is saved again. */
export function disconnectListenBrainz(): void {
    nativeVault.remove(TOKEN_KEY);
    listenBrainzUser.set('');
    listenBrainzEnabled.set(false);
}

/** "Submit pending": sends everything waiting now and says what happened in one line. */
export async function submitPendingScrobbles(): Promise<string> {
    if (!hasListenBrainzToken()) {
        return 'Add a ListenBrainz token first';
    }
    if (!get(listenBrainzEnabled)) {
        return 'Scrobbling is off';
    }
    try {
        const { sent, failed, dropped } = await scrobbler.flush({ force: true });
        const { lastError } = get(scrobbleStatus);
        if (!sent && !failed && !dropped) {
            return lastError ?? 'Nothing is waiting';
        }
        return [sent ? `Submitted ${sent}` : '', failed ? `${failed} could not be sent${lastError ? `: ${lastError}` : ''}` : '', dropped ? `${dropped} refused` : ''].filter(Boolean).join(' · ');
    } catch (error) {
        console.error('scrobble submit failed', error);
        return 'Could not reach ListenBrainz';
    }
}
