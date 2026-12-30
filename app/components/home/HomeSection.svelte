<script lang="ts" generics="Data">
    import type { Snippet } from 'svelte';
    import type { HomeSection } from '~/core/home/buildHome';
    import Callout from '../common/Callout.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import { ARTWORK_RADIUS } from '~/utils/platform';

    interface Props {
        title: string;
        section: HomeSection<Data>;
        /** Card width of the skeleton rail: 136 albums, 164 mixes, 92 artists. */
        skeletonSize?: number;
        round?: boolean;
        /** Opens the full list ("Show all" on Android, the header chevron on iOS). */
        onTap?: () => void;
        onRetry?: () => void;
        /** False when the content brings its own headers (one per seed artist); the loading and failed states still show `title`. */
        header?: boolean;
        ready: Snippet<[Data]>;
    }
    const { header = true, onRetry = undefined, onTap = undefined, ready, round = false, section, skeletonSize = 136, title }: Props = $props();
</script>

<!-- A section that is empty is not drawn at all; one that fails says so in a Callout and offers a retry, the rest of the page stays -->
{#if section.state !== 'empty'}
    <stacklayout>
        {#if header || section.state !== 'ready'}
            <SectionHeader onTap={section.state === 'ready' ? onTap : undefined} {title} />
        {/if}
        {#if section.state === 'loading'}
            <stacklayout accessibilityLabel={`Loading ${title}`} accessible={true} orientation="horizontal" padding="0 14">
                {#each [0, 1, 2] as index (index)}
                    <stacklayout class="mpSkeleton" borderRadius={round ? skeletonSize / 2 : skeletonSize * ARTWORK_RADIUS.card} height={skeletonSize} margin="0 6" opacity={1 - index * 0.2} width={skeletonSize} />
                {/each}
            </stacklayout>
        {:else if section.state === 'failed'}
            <Callout action="Retry" icon="ph-cloud-slash" margin="0 20" onAction={onRetry} text={`Could not load ${title.toLowerCase()}.`} />
        {:else}
            {@render ready(section.data)}
            {#if section.failedSources.length}
                <Callout icon="ph-cloud-slash" margin="8 20 0" text={`No answer from ${section.failedSources.join(', ')}.`} />
            {/if}
        {/if}
    </stacklayout>
{/if}
