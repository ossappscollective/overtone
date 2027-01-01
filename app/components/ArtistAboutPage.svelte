<script lang="ts">
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import type { Artist, ArtistPage } from '~/core/model/types';
    import { SOURCE_LABEL } from '~/core/library/availability';
    import { artworkUrl } from '~/core/model/artwork';
    import { pageBottom } from './common/pageInsets';
    import AppScreen from './common/AppScreen.svelte';
    import ArtistCircle from './common/ArtistCircle.svelte';
    import { entityMenuItems } from './common/entityMenu';
    import SectionHeader from './common/SectionHeader.svelte';
    import SourceBadges from './common/SourceBadges.svelte';
    import MiniPlayer from './player/MiniPlayer.svelte';

    /** `page` is the one the Artist screen already loaded: the biography and the similar artists are in it. */
    const { page }: { page: ArtistPage } = $props();
    let expanded = $state(false);

    const artist = $derived(page.artist);
    const stats = $derived([
        { value: String(page.albums.filter((album) => album.type !== 'single' && album.type !== 'ep').length), label: 'albums' },
        { value: String(page.albums.filter((album) => album.type === 'single' || album.type === 'ep').length), label: 'singles and EPs' },
        { value: String(new Set(artist.refs.map((ref) => ref.source)).size), label: 'sources' }
    ]);
    const sourceLine = $derived.by(() => {
        if (!page.bio || !page.bioSource) {
            return '';
        }
        const others = [...new Set(artist.refs.map((ref) => ref.source))].filter((source) => source !== page.bioSource);
        return `Biography from ${SOURCE_LABEL[page.bioSource]}${others.length ? ` · also on ${others.map((source) => SOURCE_LABEL[source]).join(', ')}` : ''}`;
    });

    async function openArtist(item: Artist) {
        const ArtistPage = (await import('./ArtistPage.svelte')).default;
        navigate({ page: ArtistPage, props: { artist: item } });
    }
</script>

<AppScreen bottom={false} onBack={() => goBack()} rows="*,auto" title={artist.name}>
    {#snippet actions()}
        <appBarItem class="mpBarIcon" icon="font://ph-dots-three" menu={() => entityMenuItems(artist)} text="More" />
    {/snippet}
    <scrollview>
        <stacklayout paddingBottom={($pageBottom?.list ?? 0) + 16}>
            {#if page.similar.length}
                <SectionHeader title="Fans also like" />
                <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                    <stacklayout orientation="horizontal" padding="0 12">
                        {#each page.similar as similar (similar.refs[0].source + similar.refs[0].id)}
                            <stacklayout>
                                <ArtistCircle artist={similar} onTap={() => openArtist(similar)} />
                                <SourceBadges horizontalAlignment="center" marginTop={4} refs={similar.refs} />
                            </stacklayout>
                        {/each}
                    </stacklayout>
                </scrollview>
            {/if}
            <SectionHeader title="About" />
            <stacklayout class="mpAboutCard" margin="0 20">
                <image borderRadius={18} decodeWidth={1080} fadeDuration={150} height={150} src={artworkUrl(artist.artwork, 800)} stretch="aspectFill" />
                <gridlayout columns="*,*,*" padding="16 16 8">
                    {#each stats as stat, index (stat.label)}
                        <stacklayout col={index}>
                            <label class="mpStatValue" text={stat.value} />
                            <label class="mpStatLabel" lineBreak="end" maxLines={1} text={stat.label} />
                        </stacklayout>
                    {/each}
                </gridlayout>
                {#if page.bio}
                    <label class="mpBioText" lineBreak="end" maxLines={expanded ? 1000 : 5} padding="8 16 0" text={page.bio} textWrap={true} />
                    <label class="mpReadMore" ontap={() => (expanded = !expanded)} padding="8 16 4" text={expanded ? 'Show less' : 'Read more'} />
                    <label class="mpDetailNote" padding="4 16 16" text={sourceLine} />
                {:else}
                    <label class="mpBioText mpMuted" padding="8 16 16" text="No biography for this artist." />
                {/if}
            </stacklayout>
        </stacklayout>
    </scrollview>
    <gridlayout paddingBottom={$pageBottom?.miniPlayer ?? 0} verticalAlignment="bottom"><MiniPlayer /></gridlayout>
</AppScreen>
