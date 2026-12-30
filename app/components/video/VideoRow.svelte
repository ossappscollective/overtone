<script lang="ts">
    import type { Video } from '~/core/model/types';
    import ListRow from '../common/ListRow.svelte';
    import type { Segment } from '../common/segment';
    import VideoThumb from './VideoThumb.svelte';
    import { videoSubtitle } from './videoText';

    interface Props {
        video: Video;
        segment?: Segment;
        onTap?: () => void;
        onLongPress?: () => void;
        [key: string]: any;
    }
    const { onLongPress = undefined, onTap = undefined, segment = undefined, video, ...rest }: Props = $props();
</script>

<ListRow {onLongPress} {onTap} {segment} subtitle={videoSubtitle(video)} title={video.title} {...rest}>
    {#snippet leading()}
        <VideoThumb {video} width={112} />
    {/snippet}
</ListRow>
