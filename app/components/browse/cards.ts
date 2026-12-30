import type { Artwork } from '~/core/model/types';
import type { BrowseItem } from '~/sources/tidal/pages';

export interface CardText {
    title: string;
    subtitle?: string;
    artwork?: Artwork;
}

/** What a square card (MixCard) shows for an item that has no card of its own: playlists and mixes, promotions, songs and videos in a mixed rail. Undefined for items a rail cannot show. */
export function cardOf(item: BrowseItem): CardText | undefined {
    switch (item.kind) {
        case 'playlist':
            return { title: item.title, subtitle: item.description ?? item.owner ?? (item.trackCount ? `${item.trackCount} songs` : undefined), artwork: item.artwork };
        case 'promotion':
            return { title: item.title, subtitle: item.subtitle ?? item.eyebrow, artwork: item.artwork };
        case 'track':
        case 'video':
            return { title: item.title, subtitle: item.artists.map((artist) => artist.name).join(', '), artwork: item.artwork };
        default:
            return undefined;
    }
}

/** Module texts hold a little html (`<b>`, `<br/>`, entities). */
export function plainText(html: string): string {
    return html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .trim();
}
