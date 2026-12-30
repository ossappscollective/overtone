<script lang="ts">
    import type { Video } from '~/core/model/types';
    import VideoThumb from './VideoThumb.svelte';
    import { videoSubtitle } from './videoText';

    interface Props {
        video: Video;
        /** Width of the thumbnail: 224 in rails. */
        width?: number;
        onTap?: () => void;
        onLongPress?: () => void;
        [key: string]: any;
    }
    const { onLongPress = undefined, onTap = undefined, video, width = 224, ...rest }: Props = $props();
    const line = $derived(videoSubtitle(video));
</script>

<stacklayout accessibilityLabel={`${video.title}, ${line}, video`} accessible={true} margin="0 6" onlongPress={onLongPress} ontap={onTap} {width} {...rest}>
    <VideoThumb {video} {width} />
    <label class="mpCardTitle" lineBreak="end" marginTop={8} maxLines={1} text={video.title} />
    <label class="mpCardSub" lineBreak="end" maxLines={1} text={line} />
</stacklayout>
