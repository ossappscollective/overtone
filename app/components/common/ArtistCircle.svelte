<script lang="ts">
    import type { Artist } from '~/core/model/types';
    import { isAndroid, isIOS } from '~/utils/platform';
    import Artwork from './Artwork.svelte';

    interface Props {
        artist: Artist;
        size?: number;
        onTap?: () => void;
        [key: string]: any;
    }
    const { artist, onTap = undefined, size = 92, ...rest }: Props = $props();
</script>

<!-- iOS: a circle. Android: a 9 lobe cookie (a clip path of the container, see _android.scss) -->
<stacklayout accessibilityLabel={artist.name} accessible={true} margin="0 8" ontap={onTap} width={size} {...rest}>
    <Artwork class={isAndroid ? 'mpCookieArtist' : ''} artwork={artist.artwork} radius={isAndroid ? 0 : undefined} round={isIOS} {size} />
    <label class="mpArtistName" horizontalAlignment="center" lineBreak="end" marginTop={8} maxLines={1} text={artist.name} textAlignment="center" />
</stacklayout>
