import { navigate } from '@shared/utils/svelte/ui';
import type { Track } from '~/core/model/types';
import { playTracks } from '~/services/app';
import { tidalBrowse } from '~/services/tidal/browse';
import type { BrowseItem, BrowsePage, BrowseTarget } from '~/sources/tidal/pages';
import { showToast } from '../common/toast';
import { openEntity } from '../home/openEntity';
import { openVideo } from '../video/openVideo';

export type PageLoader = (cursor?: string) => Promise<BrowsePage>;

/** The generic screen of a Tidal page: its modules, one after the other. `load` is asked again with `cursor` while the page has one. */
export async function openBrowsePage(title: string, load: PageLoader): Promise<void> {
    const PageScreen = (await import('./PageScreen.svelte')).default;
    navigate({ page: PageScreen, props: { title, load } });
}

/** "View all" of a module: every item of a paged list, a batch at a time. */
export async function openRemoteList(target: Extract<BrowseTarget, { type: 'list' }>): Promise<void> {
    const SeeAllPage = (await import('../SeeAllPage.svelte')).default;
    navigate({ page: SeeAllPage, props: { title: target.title ?? '', remote: target } });
}

export async function openBrowseTarget(target: BrowseTarget): Promise<void> {
    switch (target.type) {
        case 'page':
            return openBrowsePage(target.title ?? '', () => tidalBrowse.page(target.path));
        case 'list':
            return openRemoteList(target);
        case 'entity':
            return openEntity(target.entity);
        default:
            await showToast('This link opens in a browser');
    }
}

/** A tap on a card of a module. Songs play inside the module's songs, a video opens the video player. */
export async function openBrowseItem(item: BrowseItem, tracks: readonly Track[] = []): Promise<void> {
    switch (item.kind) {
        case 'promotion':
            if (item.target) {
                await openBrowseTarget(item.target);
            }
            return;
        case 'link':
            return openBrowseTarget(item.target);
        case 'video':
            return openVideo(item);
        case 'track': {
            const index = tracks.indexOf(item);
            return void (await playTracks(index >= 0 ? tracks : [item], Math.max(0, index)));
        }
        default:
            return openEntity(item);
    }
}

export const openExplore = () => openBrowsePage('Explore', () => tidalBrowse.explore());

/** A v2 home feed: For you (`static`), Staff picks (`editorial`). */
export const openTidalHome = (slug = 'static', title = 'From Tidal') => openBrowsePage(title, (cursor) => tidalBrowse.homeFeed(slug, cursor));

export async function openFeed(): Promise<void> {
    const FeedScreen = (await import('./FeedScreen.svelte')).default;
    navigate({ page: FeedScreen });
}

/** A genre tile: the genre page when Tidal has the genre; false when it has not (the caller searches the name instead). */
export async function openGenre(name: string): Promise<boolean> {
    try {
        const page = await tidalBrowse.genre(name);
        if (!page) {
            return false;
        }
        await openBrowsePage(name, async () => page);
        return true;
    } catch (error) {
        console.error('genre', name, error);
        return false;
    }
}
