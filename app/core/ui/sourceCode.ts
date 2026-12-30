import type { SourceId, SourceRef } from '~/core/model/types';

const LETTER_SOURCE: Record<string, SourceId> = { t: 'tidal', y: 'youtube', l: 'local' };
const SOURCE_LETTER: Record<SourceId, string> = { tidal: 't', youtube: 'y', local: 'l' };

export interface SourceBadgeSpec {
    source: SourceId;
    /** Filled badge: the source that will play. Otherwise an outlined fallback. */
    plays: boolean;
}

/** `Ty` = Tidal plays, YouTube is the fallback: UPPERCASE plays, lowercase is the fallback. */
export function parseSourceCode(code: string): SourceBadgeSpec[] {
    return [...code].flatMap((letter) => {
        const source = LETTER_SOURCE[letter.toLowerCase()];
        return source ? [{ source, plays: letter !== letter.toLowerCase() }] : [];
    });
}

/** The code of the refs of an item; the playing source (the first ref by default) in capitals. */
export function toSourceCode(refs: readonly Pick<SourceRef, 'source'>[], playing?: SourceId) {
    const active = playing ?? refs[0]?.source;
    const sources = [...new Set(refs.map((ref) => ref.source))];
    return sources.map((source) => (source === active ? SOURCE_LETTER[source].toUpperCase() : SOURCE_LETTER[source])).join('');
}
