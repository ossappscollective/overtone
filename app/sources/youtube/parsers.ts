import type { Album, AlbumType, Artist, ArtistLite, Artwork, Playlist, SourceRef, Track } from '~/core/model/types';
import { child, findRenderers, firstRenderer, isRecord, list, runsText, text, type Json } from './json';

const ARTIST_PAGE_TYPE = 'MUSIC_PAGE_TYPE_ARTIST';
const TYPE_LABELS = new Set(['song', 'video', 'album', 'single', 'ep', 'artist', 'playlist', 'episode', 'podcast']);

function ref(id: string): SourceRef {
    return { source: 'youtube', id };
}

export function parseDuration(value?: string): number {
    if (!value) {
        return 0;
    }
    const parts = value.trim().split(':');
    if (parts.length > 3 || parts.some((part) => !/^\d+$/.test(part.trim()))) {
        return 0;
    }
    return parts.reduce((seconds, part) => seconds * 60 + Number(part), 0) * 1000;
}

export function thumbnail(node: Json | undefined, key: string): Artwork | undefined {
    const thumbnails = list(child(node, key, 'musicThumbnailRenderer', 'thumbnail'), 'thumbnails');
    const last = thumbnails[thumbnails.length - 1];
    const url = text(last, 'url');
    return url ? { url } : undefined;
}

export function videoThumbnail(videoId: string): Artwork {
    return { url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` };
}

export function flexColumn(item: Json, index: number): Json | undefined {
    const column = list(item, 'flexColumns')[index];
    return child(column, 'musicResponsiveListItemFlexColumnRenderer', 'text');
}

function fixedColumnText(item: Json): string | undefined {
    const columns = list(item, 'fixedColumns');
    return runsText(child(columns[columns.length - 1], 'musicResponsiveListItemFixedColumnRenderer', 'text'));
}

export function trackVideoId(item: Json): string | undefined {
    return text(child(item, 'overlay', 'musicItemThumbnailOverlayRenderer', 'content', 'musicPlayButtonRenderer', 'playNavigationEndpoint', 'watchEndpoint'), 'videoId');
}

function browseEndpoint(run: unknown): Json | undefined {
    return child(run, 'navigationEndpoint', 'browseEndpoint');
}

function pageTypeOf(endpoint: Json | undefined): string | undefined {
    return text(child(endpoint, 'browseEndpointContextSupportedConfigs', 'browseEndpointContextMusicConfig'), 'pageType');
}

/** Splits the runs of a subtitle on the `•` runs and keeps the browse id of each segment's first linked run. */
interface Segment {
    text: string;
    browseId?: string;
    pageType?: string;
}

export function segments(node: unknown): Segment[] {
    const result: Segment[] = [];
    let current: Segment = { text: '' };
    const flush = () => {
        const trimmed = current.text.trim();
        if (trimmed) {
            result.push({ ...current, text: trimmed });
        }
        current = { text: '' };
    };
    for (const run of list(node, 'runs')) {
        const runText = text(run, 'text') ?? '';
        if (runText.trim() === '•') {
            flush();
            continue;
        }
        const endpoint = browseEndpoint(run);
        current.text += runText;
        const browseId = text(endpoint, 'browseId');
        if (browseId && !current.browseId) {
            current.browseId = browseId;
            current.pageType = pageTypeOf(endpoint);
        }
    }
    flush();
    return result;
}

function artistsFrom(parts: Segment[], fallbackName?: string, fallbackId?: string): ArtistLite[] {
    const linked = parts.filter((part) => part.browseId?.startsWith('UC'));
    if (linked.length) {
        return linked.map((part) => ({ name: part.text, refs: [ref(part.browseId as string)] }));
    }
    const named = parts.filter((part) => !TYPE_LABELS.has(part.text.toLowerCase()) && !/^\d+:\d+/.test(part.text) && !/^\d{4}$/.test(part.text));
    if (named.length) {
        return [{ name: named[0].text, refs: [] }];
    }
    return fallbackName ? [{ name: fallbackName, refs: fallbackId ? [ref(fallbackId)] : [] }] : [];
}

/** A row of a song shelf, an album tracklist or an artist's top songs. `albumTitle` and `albumId` fill the album when the row does not link one. */
export function parseTrackRow(item: Json, context: { artistName?: string; artistId?: string; album?: { title: string; id?: string }; artwork?: Artwork } = {}): Track | undefined {
    const videoId = trackVideoId(item);
    const title = runsText(flexColumn(item, 0));
    if (!videoId || !title) {
        return undefined;
    }
    const subtitle = segments(flexColumn(item, 1));
    const albumSegment = subtitle.find((part) => part.browseId?.startsWith('MPRE'));
    const artistSegments = subtitle.filter((part) => !part.browseId?.startsWith('MPRE'));
    const album = albumSegment ? { title: albumSegment.text, refs: [ref(albumSegment.browseId as string)] } : context.album ? { title: context.album.title, refs: context.album.id ? [ref(context.album.id)] : [] } : undefined;
    return {
        kind: 'track',
        title,
        artists: artistsFrom(artistSegments, context.artistName, context.artistId),
        album,
        durationMs: parseDuration(fixedColumnText(item)) || parseDuration(subtitle.map((part) => part.text).find((part) => /^\d+:\d+(:\d+)?$/.test(part))),
        artwork: thumbnail(item, 'thumbnail') ?? videoThumbnail(videoId),
        refs: [ref(videoId)]
    };
}

function releaseTypeOf(parts: string[]): AlbumType | undefined {
    for (const part of parts) {
        switch (part.toLowerCase()) {
            case 'album':
                return 'album';
            case 'single':
                return 'single';
            case 'ep':
                return 'ep';
        }
    }
    return undefined;
}

function releaseYearOf(parts: string[]): string | undefined {
    return parts.find((part) => /^(19|20)\d{2}$/.test(part));
}

/** A search-result row (musicResponsiveListItemRenderer) as an artist, album or playlist, told apart by its browse id. */
export function parseSearchRow(item: Json): Artist | Album | Playlist | undefined {
    const endpoint = child(item, 'navigationEndpoint', 'browseEndpoint');
    const browseId = text(endpoint, 'browseId');
    const title = runsText(flexColumn(item, 0));
    if (!browseId || !title) {
        return undefined;
    }
    const subtitle = segments(flexColumn(item, 1));
    const subtitleTexts = subtitle.map((part) => part.text);
    if (browseId.startsWith('UC') && pageTypeOf(endpoint) === ARTIST_PAGE_TYPE) {
        return { kind: 'artist', name: title.trim(), artwork: thumbnail(item, 'thumbnail'), refs: [ref(browseId)] };
    }
    if (browseId.startsWith('MPRE')) {
        return {
            kind: 'album',
            title: title.trim(),
            artists: artistsFrom(subtitle.filter((part) => !TYPE_LABELS.has(part.text.toLowerCase()) && !/^\d{4}$/.test(part.text))),
            type: releaseTypeOf(subtitleTexts),
            releaseDate: releaseYearOf(subtitleTexts),
            artwork: thumbnail(item, 'thumbnail'),
            refs: [ref(browseId)]
        };
    }
    if (browseId.startsWith('VL')) {
        return { kind: 'playlist', title: title.trim(), owner: subtitle.find((part) => !TYPE_LABELS.has(part.text.toLowerCase()))?.text, artwork: thumbnail(item, 'thumbnail'), refs: [ref(browseId.slice(2))] };
    }
    return undefined;
}

export function parseSearch(root: unknown): { tracks: Track[]; albums: Album[]; artists: Artist[]; playlists: Playlist[] } {
    const result = { tracks: [] as Track[], albums: [] as Album[], artists: [] as Artist[], playlists: [] as Playlist[] };
    const seen = new Set<string>();
    for (const item of findRenderers(root, 'musicResponsiveListItemRenderer')) {
        const track = parseTrackRow(item);
        if (track) {
            if (!seen.has(track.refs[0].id)) {
                seen.add(track.refs[0].id);
                result.tracks.push(track);
            }
            continue;
        }
        const entity = parseSearchRow(item);
        if (!entity || seen.has(`${entity.kind}:${entity.refs[0].id}`)) {
            continue;
        }
        seen.add(`${entity.kind}:${entity.refs[0].id}`);
        if (entity.kind === 'artist') {
            result.artists.push(entity);
        } else if (entity.kind === 'album') {
            result.albums.push(entity);
        } else if (entity.kind === 'playlist') {
            result.playlists.push(entity);
        }
    }
    return result;
}

export interface ArtistProfile {
    artist: Artist;
    description?: string;
    topTracks: Track[];
    releases: Album[];
    related: Artist[];
    /** Browse ids and params behind each "More" button of a release shelf: the full discography is one request each. */
    moreReleases: { browseId: string; params?: string }[];
}

export function parseArtistPage(root: unknown, requestedId: string): ArtistProfile {
    const header = firstRenderer(root, 'musicImmersiveHeaderRenderer') ?? firstRenderer(root, 'musicVisualHeaderRenderer');
    const name = (runsText(child(header, 'title')) ?? '').trim();
    const subscribeId = text(child(header, 'subscriptionButton', 'subscribeButtonRenderer'), 'channelId');
    const channelId = subscribeId?.startsWith('UC') ? subscribeId : requestedId;
    const shelf = firstRenderer(root, 'musicShelfRenderer');
    const topTracks: Track[] = [];
    const seen = new Set<string>();
    for (const item of findRenderers(shelf, 'musicResponsiveListItemRenderer')) {
        const track = parseTrackRow(item, { artistName: name, artistId: channelId });
        if (track && !seen.has(track.refs[0].id)) {
            seen.add(track.refs[0].id);
            topTracks.push(track);
        }
    }
    const moreReleases: ArtistProfile['moreReleases'] = [];
    for (const shelfHeader of findRenderers(root, 'musicCarouselShelfBasicHeaderRenderer')) {
        const endpoint = child(shelfHeader, 'moreContentButton', 'buttonRenderer', 'navigationEndpoint', 'browseEndpoint');
        const browseId = text(endpoint, 'browseId');
        if (browseId?.startsWith('MPAD')) {
            moreReleases.push({ browseId, params: text(endpoint, 'params') });
        }
    }
    return {
        artist: { kind: 'artist', name, artwork: thumbnail(header, 'thumbnail'), refs: [ref(channelId)] },
        description: runsText(child(header, 'description')),
        topTracks,
        releases: parseReleases(root, { name, id: channelId }),
        related: parseRelatedArtists(root).filter((related) => related.refs[0].id !== channelId),
        moreReleases
    };
}

export function parseReleases(root: unknown, owner: { name: string; id: string }): Album[] {
    const releases = new Map<string, Album>();
    for (const item of findRenderers(root, 'musicTwoRowItemRenderer')) {
        const browseId = text(child(item, 'navigationEndpoint', 'browseEndpoint'), 'browseId');
        if (!browseId?.startsWith('MPRE') || releases.has(browseId)) {
            continue;
        }
        const subtitle = segments(child(item, 'subtitle')).map((part) => part.text);
        releases.set(browseId, {
            kind: 'album',
            title: (runsText(child(item, 'title')) ?? '').trim(),
            artists: [{ name: owner.name, refs: [ref(owner.id)] }],
            type: releaseTypeOf(subtitle),
            releaseDate: releaseYearOf(subtitle),
            artwork: thumbnail(item, 'thumbnailRenderer'),
            refs: [ref(browseId)]
        });
    }
    return [...releases.values()];
}

export function parseRelatedArtists(root: unknown): Artist[] {
    const artists = new Map<string, Artist>();
    for (const item of findRenderers(root, 'musicTwoRowItemRenderer')) {
        const endpoint = child(item, 'navigationEndpoint', 'browseEndpoint');
        const browseId = text(endpoint, 'browseId');
        const name = runsText(child(item, 'title'))?.trim();
        if (!browseId?.startsWith('UC') || pageTypeOf(endpoint) !== ARTIST_PAGE_TYPE || !name || artists.has(browseId)) {
            continue;
        }
        artists.set(browseId, { kind: 'artist', name, artwork: thumbnail(item, 'thumbnailRenderer'), refs: [ref(browseId)] });
    }
    return [...artists.values()];
}

/** The playlist cards of the `FEmusic_home` carousels (mixes, charts), once each. Albums and artists on that page are left out. */
export function parseHomeMixes(root: unknown): Playlist[] {
    const playlists = new Map<string, Playlist>();
    for (const item of findRenderers(root, 'musicTwoRowItemRenderer')) {
        const browseId = text(child(item, 'navigationEndpoint', 'browseEndpoint'), 'browseId');
        const title = runsText(child(item, 'title'))?.trim();
        if (!browseId?.startsWith('VL') || !title || playlists.has(browseId)) {
            continue;
        }
        playlists.set(browseId, { kind: 'playlist', title, artwork: thumbnail(item, 'thumbnailRenderer'), refs: [ref(browseId.slice(2))] });
    }
    return [...playlists.values()];
}

export function parseAlbumPage(root: unknown, albumId: string): { album: Album; tracks: Track[] } {
    const header = firstRenderer(root, 'musicResponsiveHeaderRenderer') ?? firstRenderer(root, 'musicDetailHeaderRenderer');
    const strapline = segments(child(header, 'straplineTextOne'));
    const artists = artistsFrom(strapline);
    const subtitle = segments(child(header, 'subtitle')).map((part) => part.text);
    const title = (runsText(child(header, 'title')) ?? '').trim();
    const artwork = thumbnail(header, 'thumbnail');
    const tracks: Track[] = [];
    const seen = new Set<string>();
    let trackNumber = 0;
    for (const item of findRenderers(root, 'musicResponsiveListItemRenderer')) {
        const track = parseTrackRow(item, { artistName: artists[0]?.name, artistId: artists[0]?.refs[0]?.id, album: { title, id: albumId }, artwork });
        if (!track || seen.has(track.refs[0].id)) {
            continue;
        }
        seen.add(track.refs[0].id);
        trackNumber++;
        tracks.push({ ...track, trackNumber, artists: track.artists.length ? track.artists : artists, artwork: artwork ?? track.artwork });
    }
    return {
        album: { kind: 'album', title, artists, type: releaseTypeOf(subtitle), releaseDate: releaseYearOf(subtitle), artwork, trackCount: tracks.length, refs: [ref(albumId)] },
        tracks
    };
}

/** `next` returns the radio queue as playlistPanelVideoRenderer rows. */
export function parseRadio(root: unknown): Track[] {
    const tracks: Track[] = [];
    const seen = new Set<string>();
    for (const item of findRenderers(root, 'playlistPanelVideoRenderer')) {
        const videoId = text(item, 'videoId');
        const title = runsText(child(item, 'title'));
        if (!videoId || !title || seen.has(videoId)) {
            continue;
        }
        seen.add(videoId);
        const byline = segments(child(item, 'longBylineText'));
        const albumSegment = byline.find((part) => part.browseId?.startsWith('MPRE'));
        const thumbnails = list(child(item, 'thumbnail'), 'thumbnails');
        tracks.push({
            kind: 'track',
            title,
            artists: artistsFrom(byline.filter((part) => !part.browseId?.startsWith('MPRE'))),
            album: albumSegment ? { title: albumSegment.text, refs: [ref(albumSegment.browseId as string)] } : undefined,
            durationMs: parseDuration(runsText(child(item, 'lengthText'))),
            artwork: text(thumbnails[thumbnails.length - 1], 'url') ? { url: text(thumbnails[thumbnails.length - 1], 'url') as string } : videoThumbnail(videoId),
            refs: [ref(videoId)]
        });
    }
    return tracks;
}

export interface AudioFormat {
    url: string;
    mimeType: string;
    bitrate: number;
    itag?: number;
    audioQuality?: string;
    contentLength?: number;
}

export function parseAudioFormats(playerResponse: unknown): AudioFormat[] {
    const formats = list(child(playerResponse, 'streamingData'), 'adaptiveFormats');
    return formats.flatMap((format) => {
        if (!isRecord(format) || typeof format.url !== 'string' || typeof format.mimeType !== 'string' || !format.mimeType.startsWith('audio/')) {
            return [];
        }
        return [
            {
                url: format.url,
                mimeType: format.mimeType,
                bitrate: typeof format.bitrate === 'number' ? format.bitrate : 0,
                itag: typeof format.itag === 'number' ? format.itag : undefined,
                audioQuality: typeof format.audioQuality === 'string' ? format.audioQuality : undefined,
                contentLength: typeof format.contentLength === 'string' ? Number(format.contentLength) : undefined
            }
        ];
    });
}
