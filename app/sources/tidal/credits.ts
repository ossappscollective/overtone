import type { TidalClient } from './client';
import { getJson } from './http';

export interface Credit {
    role: string;
    contributors: { name: string; /** Set when Tidal knows the contributor as an artist. */ artistId?: string }[];
}

interface TidalCreditJson {
    type?: string;
    contributors?: { id?: number | null; name?: string }[];
}

/** `tracks/{id}/credits` and `albums/{id}/credits`: a list of roles, each with the people credited. Roles nobody is credited for are dropped. */
export function parseCredits(json: unknown): Credit[] {
    if (!Array.isArray(json)) {
        return [];
    }
    return (json as TidalCreditJson[]).flatMap((credit) => {
        const contributors = (credit.contributors ?? []).flatMap((contributor) => {
            const name = contributor.name?.trim();
            return name ? [{ name, ...(contributor.id ? { artistId: String(contributor.id) } : {}) }] : [];
        });
        return credit.type && contributors.length ? [{ role: credit.type, contributors }] : [];
    });
}

export async function trackCredits(client: TidalClient, trackId: string, signal?: AbortSignal): Promise<Credit[]> {
    return parseCredits(await getJson(client, `tracks/${trackId}/credits`, {}, { signal }));
}

export async function albumCredits(client: TidalClient, albumId: string, signal?: AbortSignal): Promise<Credit[]> {
    return parseCredits(await getJson(client, `albums/${albumId}/credits`, {}, { signal }));
}
