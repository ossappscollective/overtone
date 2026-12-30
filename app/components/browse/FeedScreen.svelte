<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import { tidalBrowse } from '~/services/tidal/browse';
    import type { FeedEntry } from '~/sources/tidal/feed';
    import AppScreen from '../common/AppScreen.svelte';
    import Callout from '../common/Callout.svelte';
    import EmptyState from '../common/EmptyState.svelte';
    import EntityRow from '../common/EntityRow.svelte';
    import { rowKey, stableId } from '../common/listKeys';
    import { drawUnderPadding, pageBottom } from '../common/pageInsets';
    import Skeleton from '../common/Skeleton.svelte';
    import { openEntity } from '../home/openEntity';

    // New releases of the artists the user follows (and the mixes Tidal made from the history), newest first.
    let entries = $state.raw<FeedEntry[] | undefined>();
    let fallback = $state(false);
    let error = $state<string | undefined>();
    let refreshing = $state(false);
    const rows = $derived((entries ?? []).map((entry, index) => ({ entity: entry.kind === 'album' ? entry.album : entry.mix, key: `feed:${index}` })));

    async function run() {
        error = undefined;
        try {
            const result = await tidalBrowse.feed();
            entries = result.entries;
            fallback = result.fallback;
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        } finally {
            refreshing = false;
        }
    }
    function refresh() {
        refreshing = true;
        return run();
    }
    onMount(() => void run());
</script>

<AppScreen bottom={false} large={true} onBack={() => goBack()} miniPlayer={true} rows="auto,*" title="Feed">
    {#if fallback}
        <Callout icon="ph-info" margin="0 20 8" text="No activity yet: the latest releases of the artists you follow." />
    {/if}
    <uirefreshlayout {refreshing} onrefresh={refresh} row={1}>
        <CollectionView items={rows} itemIdGenerator={(row) => stableId(`${rowKey('feed', row.entity)}:${row.key}`)} onloaded={drawUnderPadding} paddingBottom={$pageBottom?.list ?? 0}>
            {#snippet children({ item: row })}
                <EntityRow item={row.entity} ontap={() => openEntity(row.entity)} />
            {/snippet}
        </CollectionView>
    </uirefreshlayout>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={run} row={1} text={error} title="Could not load the feed" />
    {:else if !entries}
        <Skeleton row={1} rows={6} verticalAlignment="top" />
    {:else if !entries.length}
        <EmptyState icon="ph-bell" row={1} text="Follow artists to see their new releases here." title="Nothing new yet" />
    {/if}
</AppScreen>
