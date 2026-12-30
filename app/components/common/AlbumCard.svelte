<script lang="ts">
    import type { Album } from '~/core/model/types';
    import { ARTWORK_RADIUS } from '~/utils/platform';
    import Artwork from './Artwork.svelte';
    import SourceBadges from './SourceBadges.svelte';

    interface Props {
        album: Album;
        /** Width of the cover: 136 in rails, 112 compact. */
        size?: number;
        /** Source badges inside the bottom-left corner (shown when the album is on several sources). */
        badges?: boolean;
        onTap?: () => void;
        onLongPress?: (event: { object: unknown }) => void;
        [key: string]: any;
    }
    const { album, badges = true, onLongPress = undefined, onTap = undefined, size = 136, ...rest }: Props = $props();
    const line = $derived([album.artists[0]?.name, album.releaseDate?.slice(0, 4)].filter(Boolean).join(' · '));
</script>

<stacklayout accessibilityLabel={`${album.title}, ${line}`} accessible={true} margin="0 6" onlongPress={onLongPress} ontap={onTap} width={size} {...rest}>
    <gridlayout>
        <Artwork artwork={album.artwork} radius={ARTWORK_RADIUS.card} {size} />
        {#if badges}
            <SourceBadges horizontalAlignment="left" margin="0 0 8 8" refs={album.refs} size={18} verticalAlignment="bottom" />
        {/if}
    </gridlayout>
    <label class="mpCardTitle" lineBreak="end" marginTop={8} maxLines={1} text={album.title} />
    <label class="mpCardSub" lineBreak="end" maxLines={1} text={line} />
</stacklayout>
