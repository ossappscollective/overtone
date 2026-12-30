<script lang="ts" generics="Item">
    import type { Snippet } from 'svelte';
    import { type Segment, segmentOf } from './segment';

    interface Props {
        items: readonly Item[];
        /** One row. Pass `segment` on to the row (TrackRow, ListRow, SwitchRow): Android draws the group as tonal segments, iOS as flat rows. */
        row: Snippet<[Item, Segment, number]>;
        [key: string]: any;
    }
    const { items, row, ...rest }: Props = $props();
</script>

<stacklayout {...rest}>
    {#each items as item, index (index)}
        {@render row(item, segmentOf(index, items.length), index)}
    {/each}
</stacklayout>
