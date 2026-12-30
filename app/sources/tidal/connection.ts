import { TidalLoginError } from './auth';
import { TidalApiError } from './client';
import type { ClientCheck } from './clientCheck';

/** One line for "Test connection" when the call failed: what Tidal answered and what to try. */
export function connectionFailureText(error: unknown): string {
    if (error instanceof TidalApiError) {
        const detail = error.message && !/^Tidal answered \d+$/.test(error.message) ? ` (${error.message})` : '';
        return error.status === 401 || error.status === 403 ? `Tidal answered ${error.status}${detail}. Sign out and sign in again.` : `Tidal answered ${error.status}${detail}. Try again in a moment.`;
    }
    if (error instanceof TidalLoginError) {
        return error.code === 'not-logged-in' ? 'Not signed in to Tidal.' : `Tidal refused the session (${error.message}). Sign in again.`;
    }
    return `Could not reach Tidal (${error instanceof Error ? error.message : String(error)}). Check your connection.`;
}

/** The error line of the token sheet for a client Tidal did not accept. */
export function clientFailureText(check: Extract<ClientCheck, { kind: 'rejected' | 'unreachable' }>): string {
    return check.kind === 'rejected' ? `Tidal rejected this client (${check.status}: ${check.message}). Check the client ID and the secret, then paste them again.` : `Could not reach Tidal (${check.message}). Check your connection.`;
}
