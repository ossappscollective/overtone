<script lang="ts">
    import type { Artwork as ArtworkModel } from '~/core/model/types';
    import { ARTWORK_RADIUS } from '~/utils/platform';
    import Artwork from './Artwork.svelte';

    interface Props {
        title: string;
        subtitle?: string;
        artwork?: ArtworkModel;
        size?: number;
        onTap?: () => void;
        [key: string]: any;
    }
    const { artwork = undefined, onTap = undefined, size = 164, subtitle = undefined, title, ...rest }: Props = $props();
</script>

<stacklayout accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title} accessible={true} margin="0 6" ontap={onTap} width={size} {...rest}>
    <gridlayout>
        <Artwork {artwork} radius={ARTWORK_RADIUS.card} {size} />
        {#if !artwork?.titleInImage}
            <stacklayout class="mpMixScrim" borderBottomLeftRadius={size * ARTWORK_RADIUS.card} borderBottomRightRadius={size * ARTWORK_RADIUS.card} height={size * 0.62} verticalAlignment="bottom" />
            <label class="mpMixTitle" lineBreak="end" margin="0 14 12 14" maxLines={3} text={title} textWrap={true} verticalAlignment="bottom" />
        {/if}
    </gridlayout>
    {#if subtitle}
        <label class="mpCardSub" lineBreak="end" marginTop={8} maxLines={1} text={subtitle} />
    {/if}
</stacklayout>
