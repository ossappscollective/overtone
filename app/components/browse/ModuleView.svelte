<script lang="ts">
    import type { Track, Video } from '~/core/model/types';
    import type { BrowseItem, BrowseModule } from '~/sources/tidal/pages';
    import AlbumCard from '../common/AlbumCard.svelte';
    import ArtistCircle from '../common/ArtistCircle.svelte';
    import Chip from '../common/Chip.svelte';
    import { openEntityMenu } from '../common/entityMenu';
    import MixCard from '../common/MixCard.svelte';
    import RowGroup from '../common/RowGroup.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import TrackRow from '../common/TrackRow.svelte';
    import VideoCards from '../video/VideoCards.svelte';
    import { openBrowseItem, openBrowseTarget } from './navigation';
    import { cardOf, plainText } from './cards';

    interface Props {
        module: BrowseModule;
        /** Songs shown as rows before "View all". */
        trackLimit?: number;
    }
    const { module, trackLimit = 5 }: Props = $props();

    const tracks = $derived(module.items.filter((item): item is Track => item.kind === 'track'));
    const videos = $derived(module.items.filter((item): item is Video => item.kind === 'video'));
    const viewAll = $derived(module.viewAll);
    const onViewAll = $derived(viewAll ? () => void openBrowseTarget(viewAll) : undefined);
    const rail = $derived(module.layout !== 'tracks' && module.layout !== 'links');
    const longPress = (item: BrowseItem) => (event: { object: unknown }) => {
        if (item.kind === 'album' || item.kind === 'track') {
            void openEntityMenu(event.object as never, item);
        }
    };
</script>

<stacklayout>
    {#if module.layout === 'text'}
        {#if module.title}
            <SectionHeader title={module.title} />
        {/if}
        <label class="mpBody" margin="4 20 8" text={plainText(module.text ?? '')} textWrap={true} />
    {:else if module.layout === 'videos'}
        {#if module.title}
            <SectionHeader onTap={onViewAll} title={module.title} />
        {/if}
        <VideoCards {videos} />
    {:else}
        {#if module.title}
            <SectionHeader onTap={onViewAll} title={module.title} />
        {/if}
        {#if module.subtitle && module.layout !== 'links'}
            <label class="mpCaption" margin="0 20 6" text={plainText(module.subtitle)} textWrap={true} />
        {/if}
        {#if module.layout === 'tracks'}
            <RowGroup items={tracks.slice(0, trackLimit)}>
                {#snippet row(track, segment)}
                    <TrackRow onLongPress={longPress(track)} onTap={() => openBrowseItem(track, tracks)} {segment} {track} />
                {/snippet}
            </RowGroup>
        {:else if module.layout === 'links'}
            <wraplayout padding="0 14">
                {#each module.items as item, index (index)}
                    {#if item.kind === 'link'}
                        <Chip margin="0 2" onTap={() => openBrowseTarget(item.target)} text={item.title} />
                    {/if}
                {/each}
            </wraplayout>
        {:else if rail}
            <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                <stacklayout orientation="horizontal" padding="0 14">
                    {#each module.items as item, index (index)}
                        {#if item.kind === 'album'}
                            <AlbumCard album={item} onLongPress={longPress(item)} onTap={() => openBrowseItem(item)} size={module.layout === 'highlight' ? 200 : undefined} />
                        {:else if item.kind === 'artist'}
                            <ArtistCircle artist={item} onTap={() => openBrowseItem(item)} />
                        {:else}
                            {@const card = cardOf(item)}
                            {#if card}
                                <MixCard artwork={card.artwork} onTap={() => openBrowseItem(item, tracks)} size={module.layout === 'promotions' || module.layout === 'highlight' ? 220 : undefined} subtitle={card.subtitle} title={card.title} />
                            {/if}
                        {/if}
                    {/each}
                </stacklayout>
            </scrollview>
        {/if}
    {/if}
</stacklayout>
