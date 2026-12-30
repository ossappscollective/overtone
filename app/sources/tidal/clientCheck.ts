import type { HttpPort } from '~/core/source';
import { TIDAL } from './config';

export type ClientCheck =
    /** The secret was accepted by a refresh of a session issued to this client. */
    | { kind: 'valid' }
    /** Tidal does not know the client ID, or refused its secret. */
    | { kind: 'rejected'; status: number; message: string }
    /** The client ID is known to Tidal; the secret cannot be told apart from a wrong one before a sign in uses it. */
    | { kind: 'id-only' }
    | { kind: 'unreachable'; message: string };

interface Answer {
    error?: string;
    error_description?: string;
    userMessage?: string;
}

const messageOf = (answer: Answer, status: number) => answer.userMessage ?? answer.error_description ?? `Tidal answered ${status}`;

/**
 * What Tidal lets be checked before a sign in. `device_authorization` needs only the client ID and answers 200 for a client it knows. The token endpoint answers the same 400 / 401 for a good secret and a wrong one (measured with the built-in secret: `client_credentials`, `refresh_token` and `device_code` grants alike), so the secret is only verified when `refreshToken` belongs to a session issued to this very client: its refresh then succeeds or says `invalid_client`.
 */
export async function checkDeviceClient(http: HttpPort, clientId: string, credentials?: { secret: string; refreshToken?: string }, signal?: AbortSignal): Promise<ClientCheck> {
    const post = (url: string, form: Record<string, string>) => http.request({ url, method: 'POST', form, headers: { 'User-Agent': TIDAL.userAgent }, cache: { policy: 'noCache' }, signal });
    try {
        const registered = await post(TIDAL.deviceAuthorizeUrl, { client_id: clientId, scope: TIDAL.scope.replace('+', ' ') });
        if (registered.status >= 400) {
            return { kind: 'rejected', status: registered.status, message: messageOf(await registered.json<Answer>().catch((): Answer => ({})), registered.status) };
        }
        if (!credentials?.refreshToken) {
            return { kind: 'id-only' };
        }
        const refreshed = await post(TIDAL.tokenUrl, { grant_type: 'refresh_token', client_id: clientId, client_secret: credentials.secret, refresh_token: credentials.refreshToken, scope: TIDAL.scope.replace('+', ' ') });
        if (refreshed.status >= 200 && refreshed.status < 300) {
            return { kind: 'valid' };
        }
        const answer = await refreshed.json<Answer>().catch((): Answer => ({}));
        return refreshed.status === 401 || answer.error === 'invalid_client' ? { kind: 'rejected', status: refreshed.status, message: messageOf(answer, refreshed.status) } : { kind: 'id-only' };
    } catch (error) {
        return { kind: 'unreachable', message: error instanceof Error ? error.message : String(error) };
    }
}
