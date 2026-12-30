import { TidalLoginError } from './auth';

export interface DeviceCodeGrant {
    deviceCode: string;
    /** What the user types on the verification page. */
    userCode: string;
    /** The page to open, with the code already filled in when Tidal gave that url. */
    verificationUrl: string;
    /** Epoch ms. */
    expiresAt: number;
    intervalMs: number;
}

export interface DeviceGrantBody {
    deviceCode?: string;
    userCode?: string;
    verificationUri?: string;
    verificationUriComplete?: string;
    expiresIn?: number;
    interval?: number;
    error_description?: string;
}

export interface DevicePollAnswer {
    status: number;
    body: { error?: string; error_description?: string };
}

const DEFAULT_INTERVAL_MS = 5000;
const SLOW_DOWN_STEP_MS = 5000;
const MAX_NETWORK_FAILURES = 3;

function withScheme(url: string) {
    return /^https?:\/\//.test(url) ? url : `https://${url}`;
}

/** Tidal answers the verification hosts without a scheme (`link.tidal.com/ALMFD`). */
export function parseDeviceGrant(body: DeviceGrantBody, now: number): DeviceCodeGrant {
    const page = body.verificationUriComplete ?? body.verificationUri;
    if (!body.deviceCode || !body.userCode || !page) {
        throw new TidalLoginError(body.error_description ?? 'Tidal did not return a sign in code', 'exchange-failed');
    }
    return {
        deviceCode: body.deviceCode,
        userCode: body.userCode,
        verificationUrl: withScheme(page),
        expiresAt: now + (body.expiresIn ?? 300) * 1000,
        intervalMs: body.interval ? body.interval * 1000 : DEFAULT_INTERVAL_MS
    };
}

export interface PollOptions<Body> {
    grant: DeviceCodeGrant;
    /** One call of the token endpoint with the device code. */
    request(): Promise<DevicePollAnswer & { body: Body }>;
    now(): number;
    sleep(milliseconds: number): Promise<void>;
    signal?: AbortSignal;
}

function cancelled() {
    return new TidalLoginError('Login cancelled', 'cancelled');
}

/** RFC 8628 polling: wait the interval, `authorization_pending` goes on, `slow_down` adds 5 s, anything else ends the login. */
export async function pollDeviceToken<Body extends DevicePollAnswer['body']>(options: PollOptions<Body>): Promise<Body> {
    const { grant, now, request, signal, sleep } = options;
    let intervalMs = grant.intervalMs;
    let failures = 0;
    while (true) {
        if (signal?.aborted) {
            throw cancelled();
        }
        if (now() + intervalMs >= grant.expiresAt) {
            throw new TidalLoginError('The sign in code expired, try again', 'expired');
        }
        await sleep(intervalMs);
        if (signal?.aborted) {
            throw cancelled();
        }
        let answer: DevicePollAnswer & { body: Body };
        try {
            answer = await request();
            failures = 0;
        } catch (error) {
            if (signal?.aborted) {
                throw cancelled();
            }
            if (++failures >= MAX_NETWORK_FAILURES) {
                throw error;
            }
            continue;
        }
        if (answer.status < 400 && !answer.body.error) {
            return answer.body;
        }
        const { error, error_description: description } = answer.body;
        switch (error) {
            case 'authorization_pending':
                break;
            case 'slow_down':
                intervalMs += SLOW_DOWN_STEP_MS;
                break;
            case 'expired_token':
                throw new TidalLoginError('The sign in code expired, try again', 'expired');
            case 'access_denied':
                throw new TidalLoginError('Tidal sign in was refused', 'denied');
            case 'invalid_client':
                throw new TidalLoginError('This build cannot finish a code sign in: the Tidal client secret is missing or wrong', 'not-configured');
            default:
                throw new TidalLoginError(description ?? 'Tidal rejected the sign in', 'exchange-failed');
        }
    }
}
