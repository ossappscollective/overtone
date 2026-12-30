<script lang="ts">
    import type { HomeSection as HomeSectionState } from '~/core/home/buildHome';
    import { tidalBrowse } from '~/services/tidal/browse';
    import { tidalSession } from '~/services/tidal/TidalLoginService';
    import { browseMode } from '~/services/settings';
    import type { BrowseModule } from '~/sources/tidal/pages';
    import ModuleView from '../browse/ModuleView.svelte';
    import { openTidalHome } from '../browse/navigation';
    import Chip from '../common/Chip.svelte';
    import HomeSection from './HomeSection.svelte';

    // The shelves of Tidal's own home feed ("For you"), with Staff picks and Uploads as chips below, below the ones the app builds from the library. Only for a signed in account and a scope that includes Tidal.
    interface Props {
        /** Changes when Home reloads: the shelves are asked again. */
        version: number;
    }
    const { version }: Props = $props();
    const SHELVES = 4;

    let section = $state.raw<HomeSectionState<BrowseModule[]>>({ state: 'loading' });
    const shown = $derived($tidalSession.loggedIn && ($browseMode === 'unified' || $browseMode === 'tidal'));

    async function load(signal?: AbortSignal) {
        section = { state: 'loading' };
        try {
            const page = await tidalBrowse.homeFeed('static', undefined, signal);
            const modules = page.modules.filter((module) => module.layout !== 'text' && module.layout !== 'links').slice(0, SHELVES);
            section = modules.length ? { state: 'ready', data: modules, failedSources: [] } : { state: 'empty' };
        } catch (error) {
            if (!signal?.aborted) {
                section = { state: 'failed', message: error instanceof Error ? error.message : String(error) };
            }
        }
    }

    $effect(() => {
        void version;
        if (!shown) {
            return undefined;
        }
        const controller = new AbortController();
        void load(controller.signal);
        return () => controller.abort();
    });
</script>

{#if shown}
    <HomeSection onRetry={() => load()} onTap={() => void openTidalHome()} {section} title="From Tidal">
        {#snippet ready(modules)}
            {#each modules as module (module.id)}
                <ModuleView {module} />
            {/each}
        {/snippet}
    </HomeSection>
    <!-- the other tabs of Tidal's music page: whole feeds of their own -->
    <stacklayout margin="8 16 0" orientation="horizontal">
        <Chip icon="ph-star" onTap={() => void openTidalHome('editorial', 'Staff picks')} text="Staff picks" />
        <Chip icon="ph-upload-simple" onTap={() => void openTidalHome('uploads', 'Uploads')} text="Uploads" />
    </stacklayout>
{/if}
