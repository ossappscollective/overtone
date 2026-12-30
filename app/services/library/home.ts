import { type HomeModel, type HomePorts, loadHome } from '~/core/home/buildHome';
import { hub } from '../app';
import { favourites, playHistory } from './stores';
import { loadAlbumItems, loadTrackItems } from './snapshot';

const ports: HomePorts = {
    now: Date.now,
    recentTracks: async (limit) => (await playHistory.recentTracks(limit)).map((recent) => recent.track),
    recentAlbums: async (limit) => (await playHistory.recentAlbums(limit)).map((recent) => recent.album),
    recentArtists: async (limit) => (await playHistory.recentArtists(limit)).map((recent) => recent.artist),
    libraryTracks: loadTrackItems,
    libraryAlbums: loadAlbumItems,
    likedTracks: async () => (await favourites.list('track')).map((item) => item.entity),
    get sources() {
        return hub.enabledSources();
    },
    similarArtists: async (seed) => (await hub.artist(seed)).similar
};

/** Loads every Home section in parallel; `onUpdate` gets the whole model as each one settles (`loading` sections are the skeletons). */
export function loadHomeFeed(onUpdate: (model: HomeModel) => void): Promise<HomeModel> {
    return loadHome(ports, onUpdate);
}
