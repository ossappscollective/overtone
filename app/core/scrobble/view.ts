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
