<script lang="ts">
    import type { Video } from '~/core/model/types';
    import VideoCard from './VideoCard.svelte';
    import { openVideo } from './openVideo';
    import { openVideoMenu } from './videoMenu';

    interface Props {
        videos: readonly Video[];
    }
    const { videos }: Props = $props();
</script>

<scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
    <stacklayout orientation="horizontal" padding="0 14">
        {#each videos.slice(0, 12) as video, index (`${video.refs[0].id}:${index}`)}
            <VideoCard onLongPress={() => void openVideoMenu(video)} onTap={() => void openVideo(video)} {video} />
        {/each}
    </stacklayout>
</scrollview>
