import type { HomeCard } from '~/core/home/buildHome';
import { hub, playTracks } from '~/services/app';
import { playHistory } from '~/services/library';
import { showToast } from '../common/toast';
import { openEntityList, openPlaylist, openTrackList } from './openEntity';

/** A tap on a quick tile or a mix card. */
export async function openCard(card: HomeCard): Promise<void> {
    if (card.playlist) {
        await openPlaylist(card.playlist);
    } else if (card.seed) {
        const { seed } = card;
        try {
            const radio = await hub.radio(seed);
            await playTracks([seed, ...radio.filter((track) => track.key !== seed.key)], 0);
        } catch (error) {
            console.error('radio', seed.title, error);
            await showToast(`No radio for ${seed.title}`);
        }
    } else if (card.albums) {
        const { albums } = card;
        await openEntityList(card.title, async () => albums);
    } else if (card.tracks) {
        const { tracks } = card;
        await openTrackList(card.title, async () => tracks, card.kind === 'liked' ? { markSync: true, icon: 'ph-fill-heart' } : {});
    }
}

export async function openRecentlyPlayed(): Promise<void> {
    await openTrackList('Recently played', async () => (await playHistory.recentTracks(50)).map((recent) => recent.track));
}
