<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { Video } from '~/core/model/types';
    import AppScreen from '../common/AppScreen.svelte';
    import EmptyState from '../common/EmptyState.svelte';
    import { stableId } from '../common/listKeys';
    import { drawUnderPadding, pageBottom } from '../common/pageInsets';
    import { type Segment, segmentOf } from '../common/segment';
    import Skeleton from '../common/Skeleton.svelte';
    import { openVideo } from './openVideo';
    import VideoRow from './VideoRow.svelte';
    import { openVideoMenu } from './videoMenu';

    interface Props {
        title: string;
        load: () => Promise<Video[]>;
    }
    const { load, title }: Props = $props();

    let videos = $state.raw<Video[] | undefined>();
    let error = $state<string | undefined>();
    const rows = $derived((videos ?? []).map((video, index): { video: Video; key: string; segment: Segment } => ({ video, key: `${title}:${video.refs[0].id}:${index}`, segment: segmentOf(index, videos?.length ?? 0) })));

    async function run() {
        error = undefined;
        try {
            videos = await load();
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        }
    }
    onMount(run);
</script>

<AppScreen bottom={false} large={true} miniPlayer={true} onBack={() => goBack()} rows="auto,*" {title}>
    <CollectionView items={rows} itemIdGenerator={(row) => stableId(row.key)} onloaded={drawUnderPadding} paddingBottom={$pageBottom?.list ?? 0} row={1}>
        {#snippet children({ item: row })}
            <VideoRow onLongPress={() => void openVideoMenu(row.video)} onTap={() => void openVideo(row.video)} segment={row.segment} video={row.video} />
        {/snippet}
    </CollectionView>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={run} row={1} text={error} title="Could not load the videos" />
    {:else if !videos}
        <Skeleton row={1} rows={6} verticalAlignment="top" />
    {:else if !videos.length}
        <EmptyState icon="ph-video" row={1} text="Videos you favourite on Tidal show up here." title="No videos yet" />
    {/if}
</AppScreen>
