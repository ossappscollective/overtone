import type { Entity, SourceRef } from '~/core/model/types';

function linkOf(entity: Entity, ref: SourceRef): string | undefined {
    if (ref.source === 'tidal') {
        return `https://tidal.com/browse/${entity.kind}/${ref.id}`;
    }
    if (ref.source !== 'youtube') {
        return undefined;
    }
    switch (entity.kind) {
        case 'track':
            return `https://music.youtube.com/watch?v=${ref.id}`;
        case 'artist':
            return `https://music.youtube.com/channel/${ref.id}`;
        default:
            return `https://music.youtube.com/playlist?list=${ref.id}`;
    }
}

/** The text of the share sheet: the title and the first public link the entity has (Tidal, then YouTube Music); a local file only shares its title. */
export function shareText(entity: Entity): string {
    const title = entity.kind === 'artist' ? entity.name : entity.kind === 'playlist' ? entity.title : `${entity.title} · ${entity.artists.map((artist) => artist.name).join(', ')}`;
    const link = [...entity.refs].sort((first, second) => (first.source === 'tidal' ? 0 : 1) - (second.source === 'tidal' ? 0 : 1)).map((ref) => linkOf(entity, ref)).find(Boolean);
    return link ? `${title}\n${link}` : title;
}
