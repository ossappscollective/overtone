<script lang="ts">
    import type { Entity } from '~/core/model/types';
    import { isAndroid, isIOS } from '~/utils/platform';
    import Artwork from './Artwork.svelte';
    import { openEntityMenu } from './entityMenu';
    import SourceBadges from './SourceBadges.svelte';
    import TrackRow from './TrackRow.svelte';

    const { item, ontap }: { item: Entity; ontap?: (item: Entity) => void } = $props();

    const onLongPress = (event: { object: unknown }) => void openEntityMenu(event.object as never, item);

    const title = $derived(item.kind === 'artist' ? item.name : item.title);
    const subtitle = $derived.by(() => {
        switch (item.kind) {
            case 'album':
                return [item.artists[0]?.name, item.releaseDate?.slice(0, 4), item.type].filter(Boolean).join(' · ');
            case 'artist':
                return 'Artist';
            case 'playlist':
                return item.owner ?? 'Playlist';
            default:
                return '';
        }
    });
</script>

{#if item.kind === 'track'}
    <TrackRow onLongPress={onLongPress} onTap={() => ontap?.(item)} track={item} />
{:else}
    <gridlayout columns="auto,*,auto" height={64} padding="8 16" accessibilityLabel={`${title}, ${subtitle}`} accessible={true} onlongPress={onLongPress} ontap={() => ontap?.(item)}>
        <Artwork album={item.kind !== 'artist'} artwork={item.artwork} class={item.kind === 'artist' && isAndroid ? 'mpCookieArtist' : ''} radius={item.kind === 'artist' && isAndroid ? 0 : undefined} round={item.kind === 'artist' && isIOS} size={48} />
        <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
            <label class="mpBody" lineBreak="end" maxLines={1} text={title} />
            <label class="mpCaption" lineBreak="end" maxLines={1} text={subtitle} />
        </stacklayout>
        <SourceBadges refs={item.refs} />
    </gridlayout>
{/if}
