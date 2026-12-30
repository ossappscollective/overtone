<script lang="ts">
    import type { Video } from '~/core/model/types';
    import SectionHeader from '../common/SectionHeader.svelte';
    import VideoCards from './VideoCards.svelte';

    interface Props {
        videos: readonly Video[];
        title?: string;
        onShowAll?: () => void;
    }
    const { onShowAll = undefined, title = 'Videos', videos }: Props = $props();
</script>

{#if videos.length}
    <SectionHeader onTap={onShowAll} {title} />
    <VideoCards {videos} />
{/if}
