import { SqlLinkStore } from '~/core/db/LinkStore';
import { FavouritesStore } from '~/core/library/FavouritesStore';
import { PlayHistoryStore } from '~/core/library/PlayHistoryStore';
import { LikeDeclines, RemoteFavourites } from '~/core/library/RemoteFavourites';
import { PlaylistStore } from '~/core/library/PlaylistStore';
import { RecentSearchStore } from '~/core/library/RecentSearchStore';
import { libraryPort } from './port';

export const links = new SqlLinkStore(libraryPort);
export const remoteFavourites = new RemoteFavourites(libraryPort);
export const likeDeclines = new LikeDeclines(libraryPort);

export const favourites = new FavouritesStore(libraryPort, links, Date.now, { acceptRef: async (ref, kind, otherRefs) => !(await likeDeclines.isDeclined(ref.source, kind, otherRefs)) });
export const playlists = new PlaylistStore(libraryPort);
export const playHistory = new PlayHistoryStore(libraryPort);
export const recentSearches = new RecentSearchStore(libraryPort);
