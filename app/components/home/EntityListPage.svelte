<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { Entity } from '~/core/model/types';
    import AppScreen from '../common/AppScreen.svelte';
    import EmptyState from '../common/EmptyState.svelte';
    import EntityRow from '../common/EntityRow.svelte';
    import { rowKey, stableId } from '../common/listKeys';
    import { drawUnderPadding, pageBottom } from '../common/pageInsets';
    import Skeleton from '../common/Skeleton.svelte';
    import { openEntity } from './openEntity';

    interface Props {
        title: string;
        load: () => Promise<Entity[]>;
    }
    const { load, title }: Props = $props();

    let items = $state.raw<Entity[] | undefined>();
    let error = $state<string | undefined>();
    const rows = $derived((items ?? []).map((item, index) => ({ item, key: `${rowKey(title, item)}:${index}` })));

    async function run() {
        error = undefined;
        try {
            items = await load();
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        }
    }
    onMount(run);
</script>

<AppScreen bottom={false} large={true} onBack={() => goBack()} rows="auto,*" miniPlayer={true} {title}>
    <CollectionView items={rows} itemIdGenerator={(row) => stableId(row.key)} onloaded={drawUnderPadding} paddingBottom={$pageBottom?.list ?? 0} row={1}>
        {#snippet children({ item: row })}
            <EntityRow item={row.item} ontap={() => openEntity(row.item)} />
        {/snippet}
    </CollectionView>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={run} row={1} text={error} title="Could not load this list" />
    {:else if !items}
        <Skeleton row={1} rows={6} verticalAlignment="top" />
    {:else if !items.length}
        <EmptyState icon="ph-music-notes-simple" row={1} title="Nothing here yet" />
    {/if}
</AppScreen>
