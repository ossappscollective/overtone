<script lang="ts">
    import { onMount } from 'svelte';
    import { type HomeCard, type HomeModel, loadingHome } from '~/core/home/buildHome';
    import { loadHomeFeed } from '~/services/library';
    import { browseMode } from '~/services/settings';
    import { selectedTab, TAB } from '~/services/tabs';
    import { pick } from '~/utils/platform';
    import { openExplore, openFeed } from './browse/navigation';
    import AlbumCard from './common/AlbumCard.svelte';
    import { tabBottom } from './common/pageInsets';
    import ArtistCircle from './common/ArtistCircle.svelte';
    import { openEntityMenu } from './common/entityMenu';
    import LargeHeader from './common/LargeHeader.svelte';
    import MixCard from './common/MixCard.svelte';
    import RowGroup from './common/RowGroup.svelte';
    import ScopeControl from './common/ScopeControl.svelte';
    import SectionHeader from './common/SectionHeader.svelte';
    import Tile from './common/Tile.svelte';
    import TrackRow from './common/TrackRow.svelte';
    import { openCard, openRecentlyPlayed } from './home/homeActions';
    import HomeSection from './home/HomeSection.svelte';
    import { openEntity, openEntityList, openTrackList, openViewHistory } from './home/openEntity';
    import { scopeHome } from './home/scope';
    import TidalSection from './home/TidalSection.svelte';

    // Reloaded when the tab is shown again after this long: what was played meanwhile moves the rails
    const RELOAD_AFTER_MS = 30_000;
    const TILE_COUNT = 6;
    const TILE_ICON: Partial<Record<HomeCard['kind'], string>> = { liked: 'ph-heart', downloads: 'ph-check-circle' };

    let model = $state.raw<HomeModel>(loadingHome());
    let loadedAt = 0;
    let tidalVersion = $state(0);
    let refreshing = $state(false);
    const scoped = $derived(scopeHome(model, $browseMode));

    async function reload() {
        loadedAt = Date.now();
        tidalVersion = loadedAt;
        await loadHomeFeed((next) => (model = next)).catch((error) => console.error('home feed', error));
    }

    async function refresh() {
        refreshing = true;
        await reload();
        refreshing = false;
    }

    onMount(() => void reload());
    $effect(() => {
        if ($selectedTab === TAB.home && loadedAt && Date.now() - loadedAt > RELOAD_AFTER_MS) {
            void reload();
        }
    });

    const subtitleOf = (card: HomeCard) => card.subtitle ?? (card.count ? `${card.count} songs` : undefined);
</script>

<uirefreshlayout {refreshing} onrefresh={refresh}>
    <scrollview>
        <stacklayout paddingBottom={pick(150, 24 + $tabBottom)}>
            <LargeHeader
                actions={[
                    { icon: 'ph-compass', label: 'Explore', onTap: () => void openExplore() },
                    { icon: 'ph-bell', label: 'Feed', onTap: () => void openFeed() },
                    { icon: 'ph-clock', label: 'Recently played', onTap: () => void openRecentlyPlayed() },
                    { icon: 'ph-clock-counter-clockwise', label: 'Recently opened', onTap: () => void openViewHistory() },
                    { icon: 'ph-user', label: 'Account', onTap: () => selectedTab.set(TAB.settings) }
                ]}
                title="Home" />
            <ScopeControl />

            {#if scoped.tiles.state !== 'empty'}
                <gridlayout columns="*,*" margin="18 15 0" rows="auto,auto,auto">
                    {#if scoped.tiles.state === 'ready'}
                        {#each scoped.tiles.data.filter((card) => card.kind !== 'recents').slice(0, TILE_COUNT) as card, index (card.id)}
                            <Tile artwork={card.cover[0]} col={index % 2} icon={TILE_ICON[card.kind]} margin="0 5 10" onTap={() => openCard(card)} row={Math.floor(index / 2)} source={card.source} title={card.title} />
                        {/each}
                    {:else}
                        {#each [0, 1, 2, 3, 4, 5] as index (index)}
                            <stacklayout class="mpSkeleton" col={index % 2} height={56} margin="0 5 10" opacity={1 - Math.floor(index / 2) * 0.25} row={Math.floor(index / 2)} />
                        {/each}
                    {/if}
                </gridlayout>
            {/if}

            <HomeSection
                onRetry={reload}
                onTap={() => scoped.jumpBackIn.state === 'ready' && void openEntityList('Jump back in', async () => (scoped.jumpBackIn.state === 'ready' ? scoped.jumpBackIn.data : []))}
                section={scoped.jumpBackIn}
                title="Jump back in">
                {#snippet ready(albums)}
                    <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                        <stacklayout orientation="horizontal" padding="0 14">
                            {#each albums as album (album.key ?? album.refs[0]?.id)}
                                <AlbumCard {album} onLongPress={(event) => void openEntityMenu(event.object as never, album)} onTap={() => openEntity(album)} />
                            {/each}
                        </stacklayout>
                    </scrollview>
                {/snippet}
            </HomeSection>

            <HomeSection onRetry={reload} section={scoped.madeForYou} skeletonSize={164} title="Made for you">
                {#snippet ready(cards)}
                    <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                        <stacklayout orientation="horizontal" padding="0 14">
                            {#each cards as card (card.id)}
                                <MixCard artwork={card.cover[0]} onTap={() => openCard(card)} subtitle={subtitleOf(card)} title={card.title} />
                            {/each}
                        </stacklayout>
                    </scrollview>
                {/snippet}
            </HomeSection>

            <TidalSection version={tidalVersion} />

            <HomeSection header={false} onRetry={reload} round={true} section={scoped.because} skeletonSize={92} title="Because you listened">
                {#snippet ready(groups)}
                    {#each groups as group (group.seed.key ?? group.seed.refs[0]?.id)}
                        <SectionHeader title={`Because you listened to ${group.seed.name}`} />
                        <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                            <stacklayout orientation="horizontal" padding="0 12">
                                {#each group.artists.slice(0, 12) as artist (artist.key ?? artist.refs[0]?.id)}
                                    <ArtistCircle {artist} onTap={() => openEntity(artist)} />
                                {/each}
                            </stacklayout>
                        </scrollview>
                    {/each}
                {/snippet}
            </HomeSection>

            <HomeSection
                onRetry={reload}
                onTap={() => scoped.fromDevice.state === 'ready' && void openTrackList('From your device', async () => (scoped.fromDevice.state === 'ready' ? scoped.fromDevice.data : []))}
                section={scoped.fromDevice}
                title="From your device">
                {#snippet ready(tracks)}
                    <RowGroup items={tracks.slice(0, 5)}>
                        {#snippet row(track, segment)}
                            <TrackRow onLongPress={(event) => void openEntityMenu(event.object as never, track)} onTap={() => openEntity(track, tracks)} {segment} {track} />
                        {/snippet}
                    </RowGroup>
                {/snippet}
            </HomeSection>
        </stacklayout>
    </scrollview>
</uirefreshlayout>
