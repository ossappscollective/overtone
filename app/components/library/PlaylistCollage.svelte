<script lang="ts">
    import type { Artwork as ArtworkModel } from '~/core/model/types';
    import { pick } from '~/utils/platform';
    import Artwork from '../common/Artwork.svelte';

    interface Props {
        /** The first covers of the playlist: up to four. */
        cover: readonly ArtworkModel[];
        size?: number;
        [key: string]: any;
    }
    const { cover, size = 56, ...rest }: Props = $props();
    const cell = $derived((size - 1) / 2);
    const outer = pick(12, 14);
    // each cell rounds its outer corner only (top left, top right, bottom right, bottom left)
    const CORNERS: [number, number, number, number][] = [
        [outer, 0, 0, 0],
        [0, outer, 0, 0],
        [0, 0, 0, outer],
        [0, 0, outer, 0]
    ];
</script>

<gridlayout columns={`${cell},${cell}`} height={size} rows={`${cell},${cell}`} width={size} {...rest}>
    {#each CORNERS as corners, index (index)}
        <Artwork artwork={cover[index]} {corners} col={index % 2} margin={`${index > 1 ? 1 : 0} 0 0 ${index % 2 ? 1 : 0}`} row={Math.floor(index / 2)} size={cell} />
    {/each}
</gridlayout>
