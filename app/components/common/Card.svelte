<script lang="ts">
    import type { Snippet } from 'svelte';

    interface Props {
        children?: Snippet;
        /** `tonal`: the tint container. The default is the surface. */
        tone?: 'surface' | 'tonal';
        /** A grouped card of rows: no padding, no margin of its own beyond the gutter. */
        group?: boolean;
        [key: string]: any;
    }
    const { children, group = false, tone = 'surface', ...rest }: Props = $props();
    const cardClass = $derived(group ? 'mpGroup' : tone === 'tonal' ? 'mpCard mpCardTonal' : 'mpCard');
</script>

<stacklayout class={cardClass} {...rest}>
    {@render children?.()}
</stacklayout>
