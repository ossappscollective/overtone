<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import { tokenColors } from '~/helpers/tokens';
    import { ARTWORK_RADIUS, isAndroid, isIOS } from '~/utils/platform';
    import type { RecentSearch } from '~/core/library/RecentSearchStore';
    import { openExplore, openFeed, openGenre } from '../browse/navigation';
    import Artwork from '../common/Artwork.svelte';
    import Chip from '../common/Chip.svelte';
    import Icon from '../common/Icon.svelte';
    import { segmentClass, segmentOf } from '../common/segment';
    import SectionHeader from '../common/SectionHeader.svelte';
    import ShapedIcon from '../common/ShapedIcon.svelte';
    import { genreColor, recentRowOf } from './searchModel';

    interface Props {
        recents: RecentSearch[];
        genres: string[];
        onOpenRecent: (entry: RecentSearch) => void;
        onRemoveRecent: (entry: RecentSearch) => void;
        onClearRecents: () => void;
        onGenre: (name: string) => void;
    }
    const { genres, onClearRecents, onGenre, onOpenRecent, onRemoveRecent, recents }: Props = $props();

    const GENRES_SHOWN = 12;
    let showAllGenres = $state(false);
    // a genre Tidal lists opens its page; one it does not (a YouTube Music mood) searches its name
    async function tapGenre(name: string) {
        if (!(await openGenre(name))) {
            onGenre(name);
        }
    }
    const visibleGenres = $derived(showAllGenres ? genres : genres.slice(0, GENRES_SHOWN));
    const genreRows = $derived(Array.from({ length: Math.ceil(visibleGenres.length / 2) }, () => 'auto').join(','));
</script>

<stacklayout>
    {#if recents.length}
        <gridlayout class="mpSectionHead" columns="*,auto">
            <label class="mpSectionTitle" accessibilityRole={AccessibilityRole.Header} text="Recent searches" verticalAlignment="middle" />
            <label class="mpSectionAction" accessibilityLabel="Clear recent searches" col={1} ontap={onClearRecents} text="Clear" verticalAlignment="middle" />
        </gridlayout>
        <stacklayout>
            {#each recents as entry, index (entry.id)}
                {@const row = recentRowOf(entry)}
                <gridlayout class={`mpRecentRow ${segmentClass(segmentOf(index, recents.length))}`} accessibilityLabel={`${row.title}, ${row.subtitle}`} accessible={true} columns="auto,*,auto" ontap={() => onOpenRecent(entry)}>
                    {#if row.shape === 'query'}
                        <ShapedIcon icon="ph-magnifying-glass" size={48} />
                    {:else if entry.kind !== 'query'}
                        <Artwork class={row.shape === 'artist' && isAndroid ? 'mpCookieArtist' : ''} artwork={entry.entity.artwork} radius={row.shape === 'artist' ? (isAndroid ? 0 : undefined) : ARTWORK_RADIUS.track} round={row.shape === 'artist' && isIOS} size={48} />
                    {/if}
                    <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                        <label class="mpRecentTitle" lineBreak="end" maxLines={1} text={row.title} />
                        <label class="mpRecentSub" lineBreak="end" maxLines={1} text={row.subtitle} />
                    </stacklayout>
                    <gridlayout accessibilityLabel={`Remove ${row.title}`} accessibilityRole={AccessibilityRole.Button} accessible={true} col={2} height={40} ontap={() => onRemoveRecent(entry)} width={40}>
                        <Icon class="mpRecentRemove" horizontalAlignment="center" name="ph-x" size={18} verticalAlignment="middle" />
                    </gridlayout>
                </gridlayout>
            {/each}
        </stacklayout>
    {/if}

    <wraplayout padding="8 14 0">
        <Chip icon="ph-compass" margin="0 2" onTap={() => void openExplore()} text="Explore" />
        <Chip icon="ph-bell" margin="0 2" onTap={() => void openFeed()} text="Feed" />
    </wraplayout>

    <SectionHeader actionText={showAllGenres ? 'Show less' : 'Show all'} onTap={genres.length > GENRES_SHOWN ? () => (showAllGenres = !showAllGenres) : undefined} title="Browse all" />
    <gridlayout columns="*,*" margin="0 15" rows={genreRows}>
        {#each visibleGenres as genre, index (genre)}
            <gridlayout class="mpGenreTile" accessibilityLabel={genre} accessibilityRole={AccessibilityRole.Button} accessible={true} backgroundColor={genreColor(genre)} col={index % 2} ontap={() => tapGenre(genre)} row={Math.floor(index / 2)}>
                <label class="mpGenreTitle" lineBreak="end" maxLines={2} text={genre} textWrap={true} verticalAlignment="top" />
                <stacklayout backgroundColor={$tokenColors.onImageScrim} borderRadius={14} height={52} horizontalAlignment="right" margin="0 -12 -14 0" opacity={0.18} rotate={-18} verticalAlignment="bottom" width={52} />
            </gridlayout>
        {/each}
    </gridlayout>
</stacklayout>
