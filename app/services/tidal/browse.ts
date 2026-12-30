import { tidalAuth, tidalClient } from '~/services/app';
import { type FeedResult, loadFeed } from '~/sources/tidal/feed';
import { type BrowseBatch, type BrowsePage, type BrowseTarget, genrePage, genres, homeFeed, loadBatch, loadExplore, loadPage } from '~/sources/tidal/pages';

type ListTarget = Extract<BrowseTarget, { type: 'list' }>;

/** The browse calls (pages, feeds, genres, feed of new releases) bound to the app's Tidal client. */
export const tidalBrowse = {
    homeFeed: (slug: string, cursor?: string, signal?: AbortSignal): Promise<BrowsePage> => homeFeed(tidalClient, slug, { cursor, signal }),
    page: (path: string, signal?: AbortSignal): Promise<BrowsePage> => loadPage(tidalClient, path, { signal }),
    explore: (signal?: AbortSignal): Promise<BrowsePage> => loadExplore(tidalClient, { signal }),
    batch: (target: ListTarget, offset: number, limit: number, signal?: AbortSignal): Promise<BrowseBatch> => loadBatch(tidalClient, target, offset, limit, { signal }),
    feed: (signal?: AbortSignal): Promise<FeedResult> => {
        const { userId } = tidalAuth.session;
        if (!userId) {
            throw new Error('Sign in to Tidal to see the feed');
        }
        return loadFeed(tidalClient, userId, { signal });
    },
    /** The genre page of a genre name as the Search start lists it; undefined when Tidal has no such genre. */
    async genre(name: string, signal?: AbortSignal): Promise<BrowsePage | undefined> {
        const match = (await genres(tidalClient, signal)).find((genre) => genre.name.toLowerCase() === name.toLowerCase());
        return match ? genrePage(tidalClient, match, signal) : undefined;
    }
};
