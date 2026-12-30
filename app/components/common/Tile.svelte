<script lang="ts">
    import type { Artwork as ArtworkModel, SourceId } from '~/core/model/types';
    import { pick } from '~/utils/platform';
    import Artwork from './Artwork.svelte';
    import Icon from './Icon.svelte';

    interface Props {
        title: string;
        artwork?: ArtworkModel;
        /** A tile without artwork (Liked songs, Downloads): a primary gradient with this glyph. Written as a literal `ph-name`. */
        icon?: string;
        /** The source dot at the right, when the tile belongs to one source. */
        source?: SourceId;
        onTap?: () => void;
        [key: string]: any;
    }
    const { artwork = undefined, icon = undefined, onTap = undefined, source = undefined, title, ...rest }: Props = $props();
    const radius = pick(16, 20);
    const SOURCE_CLASS: Record<SourceId, string> = { tidal: 'mpSourceTidal', youtube: 'mpSourceYouTube', local: 'mpSourceLocal' };
</script>

<gridlayout class="mpTile" accessibilityLabel={title} accessible={true} borderRadius={radius} columns="56,*,auto" ontap={onTap} {...rest}>
    {#if icon}
        <gridlayout class="mpTileGradient" borderBottomLeftRadius={radius} borderTopLeftRadius={radius} height={56} width={56}>
            <Icon class="mpTileGlyph" fill={true} horizontalAlignment="center" name={icon} size={24} verticalAlignment="middle" />
        </gridlayout>
    {:else}
        <Artwork {artwork} corners={[radius, 0, 0, radius]} size={56} />
    {/if}
    <label class="mpTileTitle" col={1} lineBreak="end" margin="0 8 0 12" maxLines={2} text={title} textWrap={true} verticalAlignment="middle" />
    {#if source}
        <stacklayout class={`mpSourceDot ${SOURCE_CLASS[source]}`} col={2} height={7} margin="0 12 0 0" verticalAlignment="middle" width={7} />
    {/if}
</gridlayout>
