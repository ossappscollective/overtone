/** Public values of the official desktop client, the same ones TidalSwift uses. The PKCE login has no client secret; the device-code login uses the limited input client, whose secret is provisioned at build time (see `TIDAL_DEVICE_CLIENT_SECRET`). */
export const TIDAL = {
    desktopClientId: 'mhPVJJEBNRzVjr2p',
    /** The only public client Tidal accepts for `device_authorization` (the desktop client answers "not a Limited Input Device client"). */
    deviceClientId: '4ywnjRfroi84hz7i',
    deviceAuthorizeUrl: 'https://auth.tidal.com/v1/oauth2/device_authorization',
    authorizeUrl: 'https://login.tidal.com/authorize',
    tokenUrl: 'https://auth.tidal.com/v1/oauth2/token',
    profileUrl: 'https://login.tidal.com/oauth2/me',
    redirectUri: 'tidal://login/auth',
    scope: 'r_usr+w_usr',
    apiUrl: 'https://api.tidal.com/v1',
    apiV2Url: 'https://api.tidal.com/v2',
    openApiUrl: 'https://openapi.tidal.com/v2',
    imageUrl: 'https://resources.tidal.com/images',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) TIDAL/2.43.2 Chrome/150.0.7871.129 Electron/43.2.0 Safari/537.36',
    /** The v2 endpoints answer 400 without it. */
    clientVersion: '2026.09.15',
    apiToken: '_DSTon1kC8pABnTw'
} as const;
