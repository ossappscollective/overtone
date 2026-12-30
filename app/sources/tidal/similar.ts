import type { TidalArtistJson } from './mappers';

interface ResourceId {
    id: string;
    type: string;
}

interface Resource extends ResourceId {
    attributes?: { name?: string; files?: { href?: string }[] };
    relationships?: { profileArt?: { data?: ResourceId[] } };
}

interface SimilarArtistsBody {
    data?: ResourceId[];
    included?: Resource[];
}

const IMAGE_PATH = /\/images\/((?:[0-9a-f]+\/){4}[0-9a-f]+)\/\d+x\d+\.jpg$/i;

/** `https://resources.tidal.com/images/aaaa/bbbb/cccc/dddd/eeee/320x320.jpg` is the picture `aaaa-bbbb-cccc-dddd-eeee` of the v1 api. */
function pictureOf(art: Resource | undefined): string | null {
    const href = art?.attributes?.files?.find((file) => file.href && IMAGE_PATH.test(file.href))?.href;
    const path = href?.match(IMAGE_PATH)?.[1];
    return path ? path.replace(/\//g, '-') : null;
}

/** The `similarArtists` relationship of the v2 api (`/artists/{id}/relationships/similarArtists?include=similarArtists,similarArtists.profileArt`) as the v1 artist shape. The v1 `/artists/{id}/similar` answers 404. */
export function parseSimilarArtists(body: SimilarArtistsBody): TidalArtistJson[] {
    const included = new Map((body.included ?? []).map((resource) => [`${resource.type}:${resource.id}`, resource] as const));
    return (body.data ?? []).flatMap((entry) => {
        const artist = included.get(`artists:${entry.id}`);
        const id = Number(entry.id);
        if (!artist?.attributes?.name || !Number.isFinite(id)) {
            return [];
        }
        const art = included.get(`artworks:${artist.relationships?.profileArt?.data?.[0]?.id}`);
        return [{ id, name: artist.attributes.name, picture: pictureOf(art) }];
    });
}
