import { action } from '@nativescript-community/ui-dialogs';
import type { Artist, Video } from '~/core/model/types';
import { get } from 'svelte/store';
import { ensureFavouriteVideos, favouriteVideoIds, setVideoFavourite } from '~/services/video/videos';
import { openEntity } from '../home/openEntity';
import { showToast } from '../common/toast';

const ARTIST_PREFIX = 'Go to ';

/** The long press menu of a video (TidalSwift's `VideoContextMenu`): favourite and go to the artist. */
export async function openVideoMenu(video: Video): Promise<void> {
    await ensureFavouriteVideos().catch(() => undefined);
    const favourite = get(favouriteVideoIds).has(video.refs[0].id);
    const artists = video.artists.filter((artist) => artist.refs.length);
    const choice = await action({ title: video.title, actions: [favourite ? 'Remove from favourites' : 'Add to favourites', ...artists.map((artist) => `${ARTIST_PREFIX}${artist.name}`)], cancelButtonText: 'Cancel' });
    if (choice === 'Add to favourites' || choice === 'Remove from favourites') {
        try {
            await setVideoFavourite(video, !favourite);
            await showToast(favourite ? 'Removed from favourites' : 'Added to favourites');
        } catch (error) {
            console.error('video favourite', error);
            await showToast('Could not change the favourite');
        }
        return;
    }
    const picked = artists.find((artist) => `${ARTIST_PREFIX}${artist.name}` === choice);
    if (picked) {
        const artist: Artist = { kind: 'artist', name: picked.name, refs: picked.refs };
        await openEntity(artist);
    }
}
