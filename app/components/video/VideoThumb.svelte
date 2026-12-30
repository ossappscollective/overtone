<script lang="ts">
    import type { Video } from '~/core/model/types';
    import { formatDuration } from '~/core/ui/quality';
    import { ARTWORK_RADIUS } from '~/utils/platform';

    interface Props {
        video: Video;
        /** Width in dp; the height is 16:9. */
        width?: number;
        [key: string]: any;
    }
    const { video, width = 160, ...rest }: Props = $props();
    const height = $derived(Math.round((width * 9) / 16));
    const radius = $derived(height * ARTWORK_RADIUS.card);
</script>

<gridlayout class="mpVideoThumb" borderRadius={radius} {height} {width} {...rest}>
    {#if video.artwork}
        <image borderRadius={radius} decodeWidth={width * 2} fadeDuration={150} {height} src={video.artwork.url} stretch="aspectFill" {width} />
    {/if}
    <label class="mpVideoBadge" horizontalAlignment="right" text={formatDuration(video.durationMs)} verticalAlignment="bottom" />
</gridlayout>
