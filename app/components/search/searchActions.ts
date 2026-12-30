import type { Entity } from '~/core/model/types';
import { hub, player, playTracks } from '~/services/app';
import { showToast } from '../common/toast';
import { openEntity, openPlaylist } from '../home/openEntity';

/** Play / Shuffle of the top result card: the songs of an artist or an album, the song itself, a playlist. */
export async function playTop(entity: Entity, shuffle: boolean): Promise<void> {
    try {
        if (entity.kind === 'playlist') {
            await openPlaylist(entity);
            return;
        }
        const tracks = entity.kind === 'track' ? [entity] : entity.kind === 'artist' ? (await hub.artist(entity)).topTracks : (await hub.album(entity)).tracks;
        if (!tracks.length) {
            await showToast('Nothing to play here');
            return;
        }
        player.setShuffle(shuffle);
        await playTracks(tracks, 0);
    } catch (error) {
        console.error('play top result', error);
        await showToast('Could not play this');
    }
}

export { openEntity };
