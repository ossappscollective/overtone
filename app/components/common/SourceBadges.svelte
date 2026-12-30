<script lang="ts">
    import type { SourceRef } from '~/core/model/types';
    import { parseSourceCode, toSourceCode } from '~/core/ui/sourceCode';
    import SourceBadge from './SourceBadge.svelte';

    interface Props {
        /** The sources of an item. Badges only show when there is more than one (or something plays): a single-source browse shows none. */
        refs?: SourceRef[];
        playing?: SourceRef;
        /** The same as a string: UPPERCASE plays, lowercase is the fallback (`Ty`). Replaces `refs` / `playing`. */
        code?: string;
        size?: number;
        [key: string]: any;
    }
    const { code = undefined, playing = undefined, refs = [], size = 15, ...rest }: Props = $props();
    const badges = $derived(parseSourceCode(code ?? ((new Set(refs.map((ref) => ref.source)).size > 1 || playing) ? toSourceCode(refs, playing?.source) : '')));
</script>

{#if badges.length}
    <stacklayout orientation="horizontal" verticalAlignment="middle" {...rest}>
        {#each badges as badge (badge.source)}
            <SourceBadge active={badge.plays} {size} source={badge.source} />
        {/each}
    </stacklayout>
{/if}
