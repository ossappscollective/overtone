<script lang="ts">
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import { onDestroy, onMount } from 'svelte';
    import type { Album, Track } from '~/core/model/types';
    import { loadCredits } from '~/services/tidal/details';
    import type { Credit } from '~/sources/tidal/credits';
    import AppScreen from '../common/AppScreen.svelte';
    import EmptyState from '../common/EmptyState.svelte';
    import { pageBottom } from '../common/pageInsets';
    import Skeleton from '../common/Skeleton.svelte';
    import MiniPlayer from '../player/MiniPlayer.svelte';

    const { entity }: { entity: Track | Album } = $props();

    let credits = $state.raw<Credit[] | undefined>();
    let error = $state<string | undefined>();
    const controller = new AbortController();

    async function load() {
        error = undefined;
        try {
            credits = await loadCredits(entity, controller.signal);
        } catch (caught) {
            if (!controller.signal.aborted) {
                error = caught instanceof Error ? caught.message : String(caught);
            }
        }
    }

    async function openArtist(name: string, artistId: string) {
        const ArtistPage = (await import('../ArtistPage.svelte')).default;
        navigate({ page: ArtistPage, props: { artist: { kind: 'artist', name, refs: [{ source: 'tidal', id: artistId }] } } });
    }

    onMount(load);
    onDestroy(() => controller.abort());
</script>

<AppScreen bottom={false} onBack={() => goBack()} rows="*,auto" subtitle={entity.title} title="Credits">
    <scrollview>
        <stacklayout paddingBottom={($pageBottom?.list ?? 0) + 16}>
            {#each credits ?? [] as credit (credit.role)}
                <label class="mpSectionLabel" padding="16 20 4" text={credit.role.toUpperCase()} />
                {#each credit.contributors as contributor (contributor.name)}
                    <label class={contributor.artistId ? 'mpBody mpCreditLink' : 'mpBody'} accessible={true} lineBreak="end" maxLines={1} ontap={contributor.artistId ? () => openArtist(contributor.name, contributor.artistId ?? '') : undefined} padding="6 20" text={contributor.name} />
                {/each}
            {/each}
        </stacklayout>
    </scrollview>
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={load} text={error} title="Could not load the credits" />
    {:else if !credits}
        <Skeleton rows={4} verticalAlignment="top" />
    {:else if !credits.length}
        <EmptyState icon="ph-list-bullets" text="Tidal lists no credits for this one." title="No credits" />
    {/if}
    <gridlayout paddingBottom={$pageBottom?.miniPlayer ?? 0} verticalAlignment="bottom"><MiniPlayer /></gridlayout>
</AppScreen>
