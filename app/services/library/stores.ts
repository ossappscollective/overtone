import { SqlLinkStore } from '~/core/db/LinkStore';
import { FavouritesStore } from '~/core/library/FavouritesStore';
import { PlayHistoryStore } from '~/core/library/PlayHistoryStore';
import { PlaylistStore } from '~/core/library/PlaylistStore';
import { RecentSearchStore } from '~/core/library/RecentSearchStore';
import { libraryPort } from './port';

const links = new SqlLinkStore(libraryPort);

export const favourites = new FavouritesStore(libraryPort, links);
export const playlists = new PlaylistStore(libraryPort);
export const playHistory = new PlayHistoryStore(libraryPort);
export const recentSearches = new RecentSearchStore(libraryPort);
