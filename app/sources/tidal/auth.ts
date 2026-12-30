import { type RandomBytes, base64Url, sha256, utf8Bytes } from '~/core/crypto';
import type { HttpPort } from '~/core/source';
import { TIDAL } from './config';
import { type DeviceCodeGrant, type DeviceGrantBody, parseDeviceGrant, pollDeviceToken } from './deviceLogin';

export interface TidalTokens {
    accessToken: string;
    refreshToken: string;
    /** Epoch ms. */
    expiresAt: number;
    userId?: number;
    countryCode?: string;
    /** The client the tokens were issued to: refresh must use the same one. Absent means the desktop client. */
    clientId?: string;
}

/** Where the tokens live between launches: the keychain on iOS, encrypted preferences on Android. */
export interface TokenStore {
    load(): Promise<TidalTokens | undefined>;
    save(tokens: TidalTokens | undefined): Promise<void>;
}

export class TidalLoginError extends Error {
    constructor(
        message: string,
        readonly code: 'denied' | 'invalid-callback' | 'exchange-failed' | 'not-logged-in' | 'cancelled' | 'timeout' | 'expired' | 'not-configured'
    ) {
        super(message);
        this.name = 'TidalLoginError';
    }
}

export interface PkceSession {
    verifier: string;
    url: string;
}

interface TokenResponse {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    user?: { userId?: number; countryCode?: string };
    error?: string;
    error_description?: string;
}

const REFRESH_MARGIN_MS = 60_000;

const delay = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

function queryString(parameters: Record<string, string>): string {
    return Object.entries(parameters)
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
        .join('&');
}

function parseQuery(url: string): Record<string, string> {
    const query = url.split('?')[1]?.split('#')[0] ?? '';
    const result: Record<string, string> = {};
    for (const pair of query.split('&').filter(Boolean)) {
        const [key, value = ''] = pair.split('=');
        result[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
    }
    return result;
}

/** PKCE login as the official desktop client, then silent refresh. Mirrors `DesktopLogin.swift` and `Session.refreshAccessToken`. */
export class TidalAuth {
    private tokens?: TidalTokens;
    private refreshing?: Promise<TidalTokens>;

    constructor(
        private readonly http: HttpPort,
        private readonly store: TokenStore,
        private readonly randomBytes: RandomBytes,
        private readonly clientUniqueKey: string,
        private readonly now: () => number = Date.now,
        /** Secret of the device-code client, provisioned at build time. Empty: the code login is unavailable. */
        private readonly deviceClientSecret = '',
        /** A client the user entered in Settings, read at each use: its secret replaces the built-in one, its id the built-in id when given. */
        private readonly customClient: () => { id?: string; secret?: string } | undefined = () => undefined
    ) {}

    async restore(): Promise<boolean> {
        this.tokens = await this.store.load();
        return !!this.tokens;
    }

    get isLoggedIn(): boolean {
        return !!this.tokens?.refreshToken;
    }

    get session(): Pick<TidalTokens, 'userId' | 'countryCode'> {
        return { userId: this.tokens?.userId, countryCode: this.tokens?.countryCode };
    }

    begin(): PkceSession {
        const verifier = base64Url(this.randomBytes(32));
        const challenge = base64Url(sha256(utf8Bytes(verifier)));
        const query = queryString({
            client_id: TIDAL.desktopClientId,
            client_unique_key: this.clientUniqueKey,
            code_challenge: challenge,
            code_challenge_method: 'S256',
            redirect_uri: TIDAL.redirectUri,
            response_type: 'code',
            scope: TIDAL.scope.replace('+', ' ')
        });
        return { verifier, url: `${TIDAL.authorizeUrl}?${query}` };
    }

    async complete(callbackUrl: string, verifier: string): Promise<TidalTokens> {
        if (!callbackUrl.toLowerCase().startsWith('tidal://login/auth')) {
            throw new TidalLoginError('Tidal sent an unexpected login callback', 'invalid-callback');
        }
        const query = parseQuery(callbackUrl);
        if (query.error) {
            throw new TidalLoginError(query.error_description ?? query.error, 'denied');
        }
        if (!query.code) {
            throw new TidalLoginError('Tidal sent an unexpected login callback', 'invalid-callback');
        }
        const tokens = await this.exchange({
            grant_type: 'authorization_code',
            client_id: TIDAL.desktopClientId,
            client_unique_key: this.clientUniqueKey,
            code: query.code,
            code_verifier: verifier,
            redirect_uri: TIDAL.redirectUri,
            scope: TIDAL.scope.replace('+', ' ')
        }, TIDAL.desktopClientId);
        return tokens.userId && tokens.countryCode ? tokens : this.populateUser();
    }

    /** Signs in with a refresh token of the desktop client that the user pasted. A refresh proves it before anything is kept: when Tidal refuses it, the session that was there stays. The token is never logged. */
    async loginWithRefreshToken(refreshToken: string): Promise<TidalTokens> {
        const token = refreshToken.trim();
        if (!token) {
            throw new TidalLoginError('Paste a refresh token first', 'exchange-failed');
        }
        const previous = this.tokens;
        // the exchange keeps what the old tokens knew (the user, a missing new refresh token): start from the pasted one alone
        this.tokens = { accessToken: '', refreshToken: token, expiresAt: 0 };
        try {
            const tokens = await this.exchange({ grant_type: 'refresh_token', client_id: TIDAL.desktopClientId, refresh_token: token, scope: TIDAL.scope.replace('+', ' ') }, TIDAL.desktopClientId);
            return tokens.userId && tokens.countryCode ? tokens : await this.populateUser();
        } catch (error) {
            this.tokens = previous;
            await this.store.save(previous);
            throw error;
        }
    }

    /** `populateVariablesForAccessToken` of TidalSwift: the token response does not always carry the user. */
    private async populateUser(): Promise<TidalTokens> {
        const tokens = this.tokens;
        if (!tokens) {
            throw new TidalLoginError('Not logged in to Tidal', 'not-logged-in');
        }
        const response = await this.http.request({
            url: TIDAL.profileUrl,
            headers: { Authorization: tokens.accessToken, 'X-Tidal-Token': TIDAL.apiToken, 'User-Agent': TIDAL.userAgent },
            cache: { policy: 'noCache' }
        });
        const profile = response.status < 400 ? await response.json<{ userId?: number; countryCode?: string }>() : undefined;
        if (!profile?.userId || !profile.countryCode) {
            await this.logout();
            throw new TidalLoginError('Tidal did not return the account', 'exchange-failed');
        }
        const complete: TidalTokens = { ...tokens, userId: profile.userId, countryCode: profile.countryCode };
        this.tokens = complete;
        await this.store.save(complete);
        return complete;
    }

    async logout() {
        this.tokens = undefined;
        await this.store.save(undefined);
    }

    /** A valid `Authorization` header value, refreshed first when the token is about to expire. */
    async authorization(): Promise<string> {
        if (!this.tokens) {
            throw new TidalLoginError('Not logged in to Tidal', 'not-logged-in');
        }
        if (this.tokens.expiresAt - this.now() < REFRESH_MARGIN_MS) {
            await this.refresh();
        }
        return this.bearer(this.tokens?.accessToken ?? '');
    }

    /** Concurrent callers share one refresh. */
    refresh(): Promise<TidalTokens> {
        this.refreshing ??= this.performRefresh().finally(() => {
            this.refreshing = undefined;
        });
        return this.refreshing;
    }

    private bearer(token: string): string {
        return token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    }

    private async performRefresh(): Promise<TidalTokens> {
        const refreshToken = this.tokens?.refreshToken;
        if (!refreshToken) {
            throw new TidalLoginError('Not logged in to Tidal', 'not-logged-in');
        }
        const clientId = this.tokens?.clientId ?? TIDAL.desktopClientId;
        const form: Record<string, string> = { grant_type: 'refresh_token', client_id: clientId, refresh_token: refreshToken, scope: TIDAL.scope.replace('+', ' ') };
        if (clientId !== TIDAL.desktopClientId) {
            // the device client is confidential: Tidal refuses its refresh without the secret
            const secret = this.secretOf(clientId);
            if (!secret) {
                throw new TidalLoginError('This build cannot refresh a code sign in: the Tidal client secret is missing', 'not-configured');
            }
            form.client_secret = secret;
        }
        return this.exchange(form, clientId);
    }

    /** The client the code login uses: the custom one when the user gave a secret, else the built-in one. */
    private deviceClient(): { id: string; secret: string } {
        const custom = this.customClient();
        return custom?.secret ? { id: custom.id || TIDAL.deviceClientId, secret: custom.secret } : { id: TIDAL.deviceClientId, secret: this.deviceClientSecret };
    }

    /** The secret of a client that issued tokens, so a refresh keeps working after the custom client changed. */
    private secretOf(clientId: string): string | undefined {
        return [this.deviceClient(), { id: TIDAL.deviceClientId, secret: this.deviceClientSecret }].find((client) => client.id === clientId && client.secret)?.secret;
    }

    /** The refresh token of the signed in session when it was issued to this client, so a secret can be verified with a refresh. */
    refreshTokenOf(clientId: string): string | undefined {
        const tokens = this.tokens;
        return tokens?.refreshToken && (tokens.clientId ?? TIDAL.desktopClientId) === clientId ? tokens.refreshToken : undefined;
    }

    get deviceLoginAvailable(): boolean {
        return !!this.deviceClient().secret;
    }

    /** Step 1 of the code login: the user code to show and the page to open. Needs no secret. */
    async requestDeviceCode(signal?: AbortSignal): Promise<DeviceCodeGrant> {
        const response = await this.http.request({
            url: TIDAL.deviceAuthorizeUrl,
            method: 'POST',
            form: { client_id: this.deviceClient().id, scope: TIDAL.scope.replace('+', ' ') },
            headers: { 'User-Agent': TIDAL.userAgent },
            cache: { policy: 'noCache' },
            signal
        });
        const body = await response.json<DeviceGrantBody>();
        if (response.status >= 400) {
            throw new TidalLoginError(body.error_description ?? 'Tidal refused the sign in code request', 'exchange-failed');
        }
        return parseDeviceGrant(body, this.now());
    }

    /** Step 2: polls until the user approved the code on the verification page, then stores the tokens. */
    async completeDeviceLogin(grant: DeviceCodeGrant, signal?: AbortSignal, sleep: (milliseconds: number) => Promise<void> = delay): Promise<TidalTokens> {
        const client = this.deviceClient();
        if (!client.secret) {
            throw new TidalLoginError('This build cannot finish a code sign in: the Tidal client secret is missing', 'not-configured');
        }
        const body = await pollDeviceToken<TokenResponse>({
            grant,
            now: this.now,
            sleep,
            signal,
            request: async () => {
                const response = await this.http.request({
                    url: TIDAL.tokenUrl,
                    method: 'POST',
                    form: {
                        client_id: client.id,
                        client_secret: client.secret,
                        device_code: grant.deviceCode,
                        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
                        scope: TIDAL.scope.replace('+', ' ')
                    },
                    headers: { 'User-Agent': TIDAL.userAgent },
                    cache: { policy: 'noCache' },
                    signal
                });
                return { status: response.status, body: await response.json<TokenResponse>() };
            }
        });
        const tokens = await this.acceptTokens(body, client.id);
        return tokens.userId && tokens.countryCode ? tokens : this.populateUser();
    }

    private async exchange(form: Record<string, string>, clientId: string): Promise<TidalTokens> {
        const response = await this.http.request({ url: TIDAL.tokenUrl, method: 'POST', form, headers: { 'User-Agent': TIDAL.userAgent } });
        const body = await response.json<TokenResponse>();
        if (response.status >= 400) {
            throw new TidalLoginError(body.error_description ?? 'Tidal rejected the login', 'exchange-failed');
        }
        return this.acceptTokens(body, clientId);
    }

    private async acceptTokens(body: TokenResponse, clientId: string): Promise<TidalTokens> {
        if (!body.access_token) {
            throw new TidalLoginError(body.error_description ?? 'Tidal rejected the login', 'exchange-failed');
        }
        const previous = this.tokens;
        const tokens: TidalTokens = {
            accessToken: this.bearer(body.access_token),
            refreshToken: body.refresh_token ?? previous?.refreshToken ?? '',
            expiresAt: this.now() + (body.expires_in ?? 3600) * 1000,
            userId: body.user?.userId ?? previous?.userId,
            countryCode: body.user?.countryCode ?? previous?.countryCode
        };
        if (clientId !== TIDAL.desktopClientId) {
            tokens.clientId = clientId;
        }
        this.tokens = tokens;
        await this.store.save(tokens);
        return tokens;
    }
}
