<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { Album, Artist, Entity } from '~/core/model/types';
    import { tidalBrowse } from '~/services/tidal/browse';
    import type { BrowseTarget } from '~/sources/tidal/pages';
    import { windowSize } from '~/variables';
    import { openBrowseItem } from './browse/navigation';
    import AlbumCard from './common/AlbumCard.svelte';
    import AppScreen from './common/AppScreen.svelte';
    import ArtistCircle from './common/ArtistCircle.svelte';
    import Button from './common/Button.svelte';
    import EmptyState from './common/EmptyState.svelte';
    import EntityRow from './common/EntityRow.svelte';
    import { openEntityMenu } from './common/entityMenu';
    import { rowKey, stableId } from './common/listKeys';
    import { drawUnderPadding, pageBottom } from './common/pageInsets';
    import Skeleton from './common/Skeleton.svelte';
    import SourceBadges from './common/SourceBadges.svelte';

    interface Props {
        title: string;
        albums?: Album[];
        artists?: Artist[];
        /** A paged list Tidal serves (a module's "View all", a genre's songs): rows, a batch at a time, with "Load more". */
        remote?: Extract<BrowseTarget, { type: 'list' }>;
    }
    /** "View all" of a rail of the Artist page: a grid of every album, or every artist as avatars. */
    const { albums = [], artists = [], remote = undefined, title }: Props = $props();
    const columns = $derived(artists.length ? 3 : 2);
    const cell = $derived(Math.floor(($windowSize.width - 32) / columns));
    const items = $derived<(Album | Artist)[]>(artists.length ? artists : albums);

    const BATCH = 50;
    let loaded = $state.raw<Entity[]>([]);
    let hasMore = $state(false);
    let started = $state(false);
    let loadingMore = $state(false);
    let error = $state<string | undefined>();
    let offset = 0;
    const rows = $derived(loaded.map((entity, index) => ({ entity, key: `${rowKey('all', entity)}:${index}` })));
    const tracks = $derived(loaded.filter((entity) => entity.kind === 'track'));

    async function loadMore() {
        if (!remote) {
            return;
        }
        error = undefined;
        loadingMore = true;
        try {
            const batch = await tidalBrowse.batch(remote, offset, BATCH);
            const entities = batch.items.filter((item): item is Entity => item.kind !== 'promotion' && item.kind !== 'link' && item.kind !== 'video');
            offset += batch.items.length;
            loaded = [...loaded, ...entities];
            hasMore = batch.items.length >= BATCH && (batch.total === undefined || offset < batch.total);
            started = true;
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        } finally {
            loadingMore = false;
        }
    }
    onMount(() => void loadMore());

    async function open(item: Album | Artist) {
        if (item.kind === 'album') {
            navigate({ page: (await import('./AlbumPage.svelte')).default, props: { album: item } });
        } else {
            navigate({ page: (await import('./ArtistPage.svelte')).default, props: { artist: item } });
        }
    }
</script>

<AppScreen bottom={false} large={true} onBack={() => goBack()} miniPlayer={true} rows={remote ? 'auto,*' : '*'} {title}>
    {#if remote}
        <CollectionView items={rows} itemIdGenerator={(row) => stableId(row.key)} onloaded={drawUnderPadding} paddingBottom={$pageBottom?.list ?? 0} row={1}>
            {#snippet children({ item: row })}
                <EntityRow item={row.entity} ontap={() => openBrowseItem(row.entity, tracks)} />
            {/snippet}
        </CollectionView>
        {#if error && !loaded.length}
            <EmptyState action="Retry" icon="ph-warning-circle" onAction={loadMore} row={1} text={error} title="Could not load this list" />
        {:else if !started}
            <Skeleton row={1} rows={6} verticalAlignment="top" />
        {:else if !loaded.length}
            <EmptyState icon="ph-music-notes-simple" row={1} title="Nothing here" />
        {:else if hasMore || error}
            <Button compact={true} disabled={loadingMore} horizontalAlignment="center" margin="0 0 16" onTap={loadMore} row={1} text={error ? 'Retry' : loadingMore ? 'Loading…' : 'Load more'} variant="tonal" verticalAlignment="bottom" />
        {/if}
    {:else}
        <CollectionView colWidth={`${100 / columns}%`} items={items} itemIdGenerator={(item) => stableId(`all:${item.refs[0].source}:${item.refs[0].id}`)} onloaded={drawUnderPadding} paddingBottom={$pageBottom?.list ?? 0} paddingLeft={10} paddingRight={10}>
            {#snippet children({ item })}
                {#if item.kind === 'album'}
                    <AlbumCard album={item} marginBottom={12} onLongPress={(event) => void openEntityMenu(event.object as never, item)} onTap={() => open(item)} size={cell - 24} />
                {:else if item.kind === 'artist'}
                    <stacklayout marginBottom={12}>
                        <ArtistCircle artist={item} onTap={() => open(item)} size={cell - 32} />
                        <SourceBadges horizontalAlignment="center" marginTop={4} refs={item.refs} />
                    </stacklayout>
                {/if}
            {/snippet}
        </CollectionView>
    {/if}
</AppScreen>
