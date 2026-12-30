/** Why a file is on the device. A file stays while any reason is left (TidalSwift: favourites, albums, playlists and standalone tracks make up the wanted set). */
export const MANUAL = 'track';
export const FAVOURITES = 'favourites';
export const playlistReason = (playlistKey: string) => `playlist:${playlistKey}`;

/** A row from before reasons existed (or an unreadable one) was started by the user: it is never removed on its own. */
export function parseReasons(json: string | null | undefined): string[] {
    try {
        const parsed: unknown = json ? JSON.parse(json) : undefined;
        const reasons = Array.isArray(parsed) ? parsed.filter((reason): reason is string => typeof reason === 'string' && reason !== '') : [];
        return reasons.length ? reasons : [MANUAL];
    } catch {
        return [MANUAL];
    }
}

export const addReasons = (current: readonly string[], added: readonly string[]): string[] => [...new Set([...current, ...added])];

export const dropReason = (current: readonly string[], reason: string): string[] => current.filter((candidate) => candidate !== reason);

/** More files than this leaving at once, and more than half of all kept, is a list that failed to load, not the user emptying it: nothing is released then. */
const MASS_RELEASE_MIN = 10;

export const withoutMassRelease = (release: readonly string[], kept: number): string[] => (release.length > MASS_RELEASE_MIN && release.length * 2 > kept ? [] : [...release]);
