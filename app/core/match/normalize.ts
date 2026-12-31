import type { Album, ArtistLite, Track } from '../model/types';

const COMBINING_MARKS = /[̀-ͯ]/g;
// Where `normalize()` does nothing (the iOS engine has no ICU) the accents of Latin-1 and Latin Extended-A are folded from this table instead.
const FOLD_FROM = 'àáâãäåçèéêëìíîïñòóôõöøùúûüýÿāăąćĉċčďđēĕėęěĝğġģĥħĩīĭįıĵķĺļľŀłńņňōŏőŕŗřśŝşšţťŧũūŭůűųŵŷźżž';
const FOLD_TO = 'aaaaaaceeeeiiiinoooooouuuuyyaaaccccddeeeeegggghhiiiiijklllllnnnooorrrsssstttuuuuuuwyzzz';
const FOLD_MULTI: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe' };
const FOLDABLE = new RegExp(`[${FOLD_FROM}ßæœ]`, 'g');
// Everything that is not a letter or a digit, as ranges: unicode property escapes are a syntax error on iOS. Emoji are surrogate pairs.
const SEPARATORS = /[\ud83c-\ud83e][\udc00-\udfff]|[\u0000-\u001f\u0021-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00a9\u00ab-\u00b1\u00b4\u00b6-\u00b8\u00bb-\u00bf\u00d7\u00f7\u2010-\u2027\u2030-\u205e\u20a0-\u20cf\u2190-\u2bff\u2e00-\u2e7f\u3000-\u3004\u3008-\u3020\u3030\u303d-\u303f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]/g;

/** Lower case, accents folded, `&` read as `and`, punctuation turned into single spaces. Keeps every Unicode letter and digit, so non-Latin titles still compare. */
export function foldText(text: string): string {
    return text
        .normalize('NFKD')
        .replace(COMBINING_MARKS, '')
        .normalize('NFC')
        .toLowerCase()
        .replace(FOLDABLE, (char) => FOLD_MULTI[char] ?? FOLD_TO[FOLD_FROM.indexOf(char)])
        .replace(/&/g, ' and ')
        .replace(SEPARATORS, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

const FEATURING = /\b(?:feat|ft|featuring)\b\.?\s.*$/i;

/** Words that describe an edition of a recording, not another recording. `live`, `acoustic`, `remix`, `instrumental`, `demo` are deliberately absent. */
const EDITION_NOISE = [
    /\b(?:\d{4}\s+)?(?:digital\s+)?remaster(?:ed)?(?:\s+\d{4})?(?:\s+version)?\b/,
    /\b(?:super\s+)?deluxe(?:\s+(?:edition|version))?\b/,
    /\bexpanded(?:\s+edition)?\b/,
    /\banniversary(?:\s+(?:edition|version))?\b/,
    /\bbonus(?:\s+track)?\b/,
    /\bexplicit\b/,
    /\bclean(?:\s+version)?\b/,
    /\bmono\b/,
    /\bstereo\b/,
    /\bsingle\b/,
    /\bep\b/
];

const BRACKETED = /[([{][^)\]}]*[)\]}]/g;
const TRAILING_DASH_SEGMENT = /\s[-–—]\s[^-–—]*$/;

function isEditionNoise(text: string): boolean {
    if (FEATURING.test(text)) {
        return true;
    }
    let remaining = foldText(text);
    for (const pattern of EDITION_NOISE) {
        remaining = remaining.replace(pattern, ' ');
    }
    return remaining.replace(/\b(?:version|edition|track|the)\b/g, ' ').trim() === '';
}

/** The edition text pulled out of a title, so it can be shown while the title itself is compared. */
export function splitVersion(title: string): { core: string; version?: string } {
    const versions: string[] = [];
    let core = title.replace(BRACKETED, (segment) => {
        const inner = segment.slice(1, -1);
        if (isEditionNoise(inner)) {
            versions.push(inner.trim());
            return ' ';
        }
        return segment;
    });
    const dash = TRAILING_DASH_SEGMENT.exec(core);
    if (dash && isEditionNoise(dash[0].replace(/^\s[-–—]\s/, ''))) {
        versions.push(dash[0].replace(/^\s[-–—]\s/, '').trim());
        core = core.slice(0, dash.index);
    }
    core = core.replace(FEATURING, '');
    core = core.replace(/\s+/g, ' ').trim();
    return { core: core || title.trim(), version: versions.length ? versions.join(', ') : undefined };
}

/** What identifies the song once edition text and featured artists are gone. */
export function coreTitle(title: string): string {
    return foldText(splitVersion(title).core);
}

export function artistKey(name: string): string {
    const folded = foldText(name);
    return folded.startsWith('the ') ? folded.slice(4) : folded;
}

export function primaryArtistKey(artists: readonly ArtistLite[]): string {
    return artists.length ? artistKey(artists[0].name) : '';
}

export function normalizeIsrc(isrc?: string): string | undefined {
    const cleaned = isrc?.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return cleaned && cleaned.length === 12 ? cleaned : undefined;
}

export function normalizeUpc(upc?: string): string | undefined {
    const digits = upc?.replace(/\D/g, '').replace(/^0+/, '');
    return digits && digits.length >= 8 ? digits : undefined;
}

/** Same title, same lead artist. The duration is checked separately because a bucket would split two values that straddle its edge. */
export function trackFingerprint(track: Pick<Track, 'title' | 'artists'>): string {
    return `${coreTitle(track.title)}|${primaryArtistKey(track.artists)}`;
}

export function albumFingerprint(album: Pick<Album, 'title' | 'artists'>): string {
    return `${coreTitle(album.title)}|${primaryArtistKey(album.artists)}`;
}
