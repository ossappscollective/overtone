<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import type { Album, Artist } from '~/core/model/types';
    import { windowSize } from '~/variables';
    import AlbumCard from './common/AlbumCard.svelte';
    import AppScreen from './common/AppScreen.svelte';
    import ArtistCircle from './common/ArtistCircle.svelte';
    import { openEntityMenu } from './common/entityMenu';
    import { stableId } from './common/listKeys';
    import { drawUnderPadding, pageBottom } from './common/safeArea';
    import SourceBadges from './common/SourceBadges.svelte';

    /** "View all" of a rail of the Artist page: a grid of every album, or every artist as avatars. */
    const { albums = [], artists = [], title }: { albums?: Album[]; artists?: Artist[]; title: string } = $props();
    const columns = $derived(artists.length ? 3 : 2);
    const cell = $derived(Math.floor(($windowSize.width - 32) / columns));
    const items = $derived<(Album | Artist)[]>(artists.length ? artists : albums);

    async function open(item: Album | Artist) {
        if (item.kind === 'album') {
            navigate({ page: (await import('./AlbumPage.svelte')).default, props: { album: item } });
        } else {
            navigate({ page: (await import('./ArtistPage.svelte')).default, props: { artist: item } });
        }
    }
</script>

<AppScreen bottom={false} large={true} onBack={() => goBack()} miniPlayer={true} {title}>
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
</AppScreen>
