import type { TokenCheck } from './ListenBrainzClient';
import type { ScrobbleStatus } from './Scrobbler';

const plural = (count: number) => `${count} ${count === 1 ? 'listen' : 'listens'}`;

function ago(ms: number): string {
    const minutes = Math.floor(ms / 60_000);
    if (minutes < 1) {
        return 'just now';
    }
    if (minutes < 60) {
        return `${minutes} min ago`;
    }
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} days ago`;
}

/** The "Last submission" line of Settings. */
export function lastSubmissionText(status: ScrobbleStatus, now: number): string {
    if (status.lastError) {
        return `Failed: ${status.lastError}`;
    }
    return status.lastAt ? `${plural(status.lastCount ?? 0)} submitted ${ago(now - status.lastAt)}` : 'Nothing submitted yet';
}

export const pendingText = (pending: number): string => (pending ? `${plural(pending)} waiting` : 'Nothing waiting');

/** What Settings shows of a saved token: never the token itself, only its last four characters. */
export const maskedToken = (lastFour: string): string => (lastFour ? `•••• ${lastFour}` : 'Not set');

export const checkedText = (checkedAt: number | undefined, now: number): string => (checkedAt ? `checked ${ago(now - checkedAt)}` : 'not checked yet');

/** The server by its host: `listenbrainz.org` for the official API root, the address of a self-hosted one. */
export function serverName(apiRoot: string): string {
    const host = apiRoot.replace(/^https?:\/\//i, '').split('/')[0];
    return host.replace(/^api\./, '');
}

/** The error line of the token sheet: what the server answered and what to try. `addressProblem`: the message is about the address typed, say it as it is. */
export function tokenFailureText(check: Exclude<TokenCheck, { kind: 'valid' }>, name: string, addressProblem = false): string {
    if (addressProblem) {
        return check.message;
    }
    return check.kind === 'invalid' ? `${name} rejected this token (${check.message.replace(/\.$/, '')}). Check it in your profile settings, then paste it again.` : `Could not reach ${name} (${check.message}). Check the server address and your connection.`;
}

/** Where the user finds the token: the settings page of the server's web site (the API of the official one lives on the `api.` host). */
export function settingsUrl(apiRoot: string): string {
    const origin = /^(https?:\/\/[^/]+)/i.exec(apiRoot)?.[1] ?? apiRoot;
    return `${origin.replace('//api.', '//')}/settings/`;
}
