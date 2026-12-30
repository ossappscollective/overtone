<script lang="ts">
    import { File, View } from '@nativescript/core';
    import type { FinalEventData } from '@nativescript-community/ui-image';
    import type { Artwork } from '~/core/model/types';
    import { artworkUrl } from '~/core/model/artwork';
    import { dominantColor } from '../player/artworkTint';
    import Icon from './Icon.svelte';

    interface Props {
        artwork?: Artwork;
        size?: number;
        /** Artist: a circle. */
        round?: boolean;
        /** Album artwork has the larger corner radius of the design; a track the smaller one. */
        album?: boolean;
        /** Corner radius as a fraction of `size` (`ARTWORK_RADIUS` in utils/platform.ts). Replaces the radius of `album` / the default. */
        radius?: number;
        /** Radius of each corner in dp (top left, top right, bottom right, bottom left): a cover that sits flush in a tile. */
        corners?: [number, number, number, number];
        /** Extra css class of the container (the Android cookie clip). */
        class?: string;
        /** Called with the colour of the cover once it is drawn (the player backgrounds take 14 % of it). */
        onTint?: (color: string) => void;
        [key: string]: any;
    }
    const { album = false, artwork, class: extraClass = '', corners = undefined, onTint = undefined, radius = undefined, round = false, size = 48, ...rest }: Props = $props();
    const src = $derived(artworkUrl(artwork, size * 2));
    // a file that is gone (a local track whose cover moved) must not draw Glide's error square: the placeholder glyph takes its place
    // a local cover is an absolute path: one that is gone is known without asking the image view, which draws an error square for it
    const missing = $derived(!!src && src.startsWith('/') && !File.exists(src));
    let failed = $state(false);
    $effect(() => {
        void src;
        failed = false;
    });
    // the event fires just before the image view takes the bitmap: the colour is read once it has
    const onFinalImageSet = (event: FinalEventData) => {
        const view = event.object;
        setTimeout(() => {
            const color = onTint && view instanceof View ? dominantColor(view) : undefined;
            if (color) {
                onTint?.(color);
            }
        }, 0);
    };
    const shapeClass = $derived(round ? 'mpArtworkArtist' : album ? 'mpArtworkAlbum' : 'mpArtworkTrack');
    // the cookie clip-path of Android does not clip an <image>: an artist avatar falls back to a circle drawn by the corner radius of the image itself
    const avatar = $derived(extraClass.includes('mpCookieArtist'));
    const radii = $derived(
        avatar
            ? { borderRadius: size / 2 }
            : corners
              ? { borderTopLeftRadius: corners[0], borderTopRightRadius: corners[1], borderBottomRightRadius: corners[2], borderBottomLeftRadius: corners[3] }
              : radius !== undefined
                ? { borderRadius: size * radius }
                : {}
    );
</script>

<gridlayout class={`${shapeClass} ${extraClass}`} height={size} width={size} {...radii} {...rest}>
    {#if src && !failed && !missing}
        <image class={shapeClass} onfailure={() => {
                failed = true;
            }} onfinalImageSet={onTint ? onFinalImageSet : undefined} decodeWidth={size * 2} fadeDuration={150} height={size} {src} stretch="aspectFill" width={size} {...radii} />
    {:else if size >= 40}
        <Icon class="mpArtworkGlyph" horizontalAlignment="center" name={round ? 'ph-user' : 'ph-music-notes-simple'} size={Math.round(size * 0.42)} verticalAlignment="middle" />
    {/if}
</gridlayout>
