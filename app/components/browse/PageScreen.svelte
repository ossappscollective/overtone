<script lang="ts">
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { BrowseModule } from '~/sources/tidal/pages';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import EmptyState from '../common/EmptyState.svelte';
    import { drawUnderPadding, pageBottom } from '../common/pageInsets';
    import Skeleton from '../common/Skeleton.svelte';
    import ModuleView from './ModuleView.svelte';
    import type { PageLoader } from './navigation';

    // A Tidal page (explore, a genre, the home feed...) as its modules. `load` is asked again with the cursor of the last answer while it gives one.
    interface Props {
        title: string;
        load: PageLoader;
    }
    const { load, title }: Props = $props();

    let modules = $state.raw<BrowseModule[] | undefined>();
    let cursor = $state<string | undefined>();
    let heading = $state<string | undefined>();
    let error = $state<string | undefined>();
    let loadingMore = $state(false);
    let refreshing = $state(false);

    async function run(more = false) {
        error = undefined;
        loadingMore = more;
        try {
            const page = await load(more ? cursor : undefined);
            const known = new Set((more ? (modules ?? []) : []).map((module) => module.id));
            modules = [...(more ? (modules ?? []) : []), ...page.modules.filter((module) => !known.has(module.id))];
            cursor = page.cursor;
            heading = page.title ?? heading;
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        } finally {
            loadingMore = false;
            refreshing = false;
        }
    }
    function refresh() {
        refreshing = true;
        return run();
    }
    onMount(() => void run());
</script>

<AppScreen bottom={false} large={true} onBack={() => goBack()} miniPlayer={true} title={title || heading || ''}>
    <uirefreshlayout {refreshing} onrefresh={refresh}>
        <scrollview onloaded={drawUnderPadding} paddingBottom={$pageBottom?.list ?? 0}>
            <stacklayout paddingBottom={24}>
                {#each modules ?? [] as module (module.id)}
                    <ModuleView {module} trackLimit={10} />
                {/each}
                {#if cursor && modules}
                    <Button compact={true} disabled={loadingMore} horizontalAlignment="center" margin="16 0 0" onTap={() => run(true)} text={loadingMore ? 'Loading…' : 'Load more'} variant="tonal" />
                {/if}
            </stacklayout>
        </scrollview>
    </uirefreshlayout>
    {#if error && !modules}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={() => run()} text={error} title="Could not load this page" />
    {:else if !modules}
        <Skeleton rows={6} verticalAlignment="top" />
    {:else if !modules.length}
        <EmptyState icon="ph-music-notes-simple" title="Nothing here" />
    {/if}
</AppScreen>
