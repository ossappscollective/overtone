/** Client identities for the `player` endpoint. VISIONOS and IOS_PRODUCER need neither a PO token nor the JS player (state of Musify 10.8 / yt-dlp, 2026-08): when YouTube blocks one, the next one is tried. */
export interface PlayerClient {
    name: string;
    userAgent: string;
    context: Record<string, unknown>;
}

export const VISIONOS: PlayerClient = {
    name: 'visionOS',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
    context: {
        client: {
            clientName: 'VISIONOS',
            clientVersion: '1.02',
            deviceMake: 'Apple',
            deviceModel: 'RealityDevice17,1',
            userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
            osName: 'visionOS',
            osVersion: '26.5.23O471',
            hl: 'en',
            timeZone: 'UTC',
            utcOffsetMinutes: 0
        }
    }
};

export const IOS_PRODUCER: PlayerClient = {
    name: 'iosProducer',
    userAgent: 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    context: {
        client: {
            clientName: 'IOS_PRODUCER',
            clientVersion: '0.147.945',
            deviceMake: 'Apple',
            deviceModel: 'iPhone16,2',
            userAgent: 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
            osName: 'iPhone',
            osVersion: '18.3.2.22D82',
            hl: 'en',
            timeZone: 'UTC',
            utcOffsetMinutes: 0
        }
    }
};

export const DEFAULT_PLAYER_CLIENTS: readonly PlayerClient[] = [VISIONOS, IOS_PRODUCER];

/** YouTube Music's own web client, used for search, browse and radio. */
export const WEB_REMIX_CONTEXT = {
    client: {
        clientName: 'WEB_REMIX',
        clientVersion: '1.20240101.01.00',
        hl: 'en'
    }
};

export const SEARCH_FILTER = {
    songs: 'EgWKAQIIAWoMEA4QChADEAQQCRAF',
    artists: 'EgWKAQIgAWoMEA4QChADEAQQCRAF',
    albums: 'EgWKAQIYAWoMEA4QChADEAQQCRAF',
    playlists: 'EgeKAQQoAEABagwQDhAKEAMQBBAJEAU%3D'
} as const;

export const INNERTUBE_BASE = 'https://www.youtube.com/youtubei/v1';
