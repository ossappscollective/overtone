<script lang="ts">
    import type { Artwork as ArtworkModel } from '~/core/model/types';
    import { ARTWORK_RADIUS } from '~/utils/platform';
    import Artwork from '../common/Artwork.svelte';

    interface Props {
        /** The first covers of the playlist; up to four are drawn, a single one fills the square. */
        covers: readonly ArtworkModel[];
        size?: number;
        /** Corner radius of the square as a fraction of `size`; the album cover's by default. */
        radius?: number;
        [key: string]: any;
    }
    const { covers, radius = ARTWORK_RADIUS.cover, size = 208, ...rest }: Props = $props();
    const half = $derived(Math.floor((size - 1) / 2));
    const round = $derived(size * radius);
    // the outer corner of each tile is the square's own, in the order of Artwork `corners`: top left, top right, bottom right, bottom left
    const cornersOf = (slot: number): [number, number, number, number] => [slot === 0 ? round : 0, slot === 1 ? round : 0, slot === 3 ? round : 0, slot === 2 ? round : 0];
</script>

<!-- 2 x 2 with a 1 pt gap -->
<gridlayout columns={`${half + 1},${half + 1}`} height={size} rows={`${half + 1},${half + 1}`} width={size} {...rest}>
    {#if covers.length < 2}
        <Artwork artwork={covers[0]} colSpan={2} corners={[round, round, round, round]} rowSpan={2} {size} />
    {:else}
        {#each [0, 1, 2, 3] as slot (slot)}
            <Artwork artwork={covers[slot % covers.length]} col={slot % 2} corners={cornersOf(slot)} margin={`0 ${slot % 2 ? 0 : 1} ${slot < 2 ? 1 : 0} 0`} row={Math.floor(slot / 2)} size={half} />
        {/each}
    {/if}
</gridlayout>
