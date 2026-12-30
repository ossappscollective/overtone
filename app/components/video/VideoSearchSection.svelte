<script lang="ts">
    import type { Video } from '~/core/model/types';
    import { offline } from '~/services/offline';
    import { browseMode } from '~/services/settings';
    import { tidalSession } from '~/services/tidal/TidalLoginService';
    import { searchTidalVideos } from '~/services/video/videos';
    import VideoRail from './VideoRail.svelte';

    const DEBOUNCE_MS = 400;
    const SHOWN = 12;

    interface Props {
        term: string;
    }
    const { term }: Props = $props();

    // videos only exist on Tidal: nothing to ask when it is signed out, out of scope or the app is offline
    const enabled = $derived($tidalSession.loggedIn && !$offline && ($browseMode === 'unified' || $browseMode === 'tidal'));
    let videos = $state.raw<Video[]>([]);

    $effect(() => {
        const query = term.trim();
        if (!enabled || !query) {
            videos = [];
            return;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => {
            searchTidalVideos(query, SHOWN, controller.signal).then(
                (found) => !controller.signal.aborted && (videos = found),
                () => !controller.signal.aborted && (videos = [])
            );
        }, DEBOUNCE_MS);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    });
</script>

<VideoRail {videos} />
