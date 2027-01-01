<script lang="ts">
    import { type EventData, View } from '@nativescript/core';
    import { onDestroy, onMount } from 'svelte';
    import type { RecentSearch } from '~/core/library/RecentSearchStore';
    import type { Entity, SourceId } from '~/core/model/types';
    import { findTidalLink } from '~/core/tidal/links';
    import type { UnifiedSearchResults } from '~/core/unify/fusion';
    import { hub } from '~/services/app';
    import { recentSearches } from '~/services/library';
    import { browseMode } from '~/services/settings';
    import { selectedTab, TAB } from '~/services/tabs';
    import { loginWithFeedback, tidalLoginBusy, tidalSession } from '~/services/tidal/TidalLoginService';
    import { openPastedLink } from '~/services/tidal/tidalLinks';
    import { isIOS } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import { tabBottom } from './common/pageInsets';
    import Callout from './common/Callout.svelte';
    import EmptyState from './common/EmptyState.svelte';
    import ScopeControl from './common/ScopeControl.svelte';
    import { hideKeyboardOnDrag } from './common/pageInsets';
    import Skeleton from './common/Skeleton.svelte';
    import FindField from './detail/FindField.svelte';
    import { openEntity, openTrackList } from './home/openEntity';
    import { keepFocusOffField, releaseSearchFocus } from './search/focus';
    import SearchResults from './search/SearchResults.svelte';
    import { playTop } from './search/searchActions';
    import { browseGenres, searchNotice, STATIC_GENRES } from './search/searchModel';
    import SearchStart from './search/SearchStart.svelte';

    // a source that has not answered after this long is "slow": the others are already on screen
    const SLOW_AFTER_MS = 2500;
    const DEBOUNCE_MS = 350;

    let query = $state('');
    let results = $state.raw<UnifiedSearchResults | undefined>();
    let answered = $state.raw<SourceId[]>([]);
    let failed = $state.raw<SourceId[]>([]);
    let done = $state(true);
    let slow = $state(false);
    let recents = $state.raw<RecentSearch[]>([]);
    let genres = $state.raw<string[]>(STATIC_GENRES);
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    let runId = 0;
    let controller: AbortController | undefined;

    const term = $derived(query.trim());
    const searching = $derived(!!term);
    const notice = $derived(searching ? searchNotice({ enabled: hub.enabledSources().map((source) => source.id), answered, failed, done, slow, tidalSignedIn: $tidalSession.loggedIn }) : undefined);
    const hasResults = $derived(!!results && (!!results.top || results.tracks.length > 0 || results.albums.length > 0 || results.artists.length > 0 || results.playlists.length > 0));

    // A source can answer while Svelte is still tearing down the screen that was tapped (the genre grid): state set then throws `state_unsafe_mutation`, so answers are applied one task later
    const later = (apply: () => void) => void setTimeout(apply, 0);

    async function loadRecents() {
        recents = await recentSearches.list().catch(() => []);
    }

    async function search() {
        const id = ++runId;
        controller?.abort();
        clearTimeout(slowTimer);
        if (!term) {
            results = undefined;
            done = true;
            return;
        }
        done = false;
        slow = false;
        answered = [];
        failed = [];
        controller = new AbortController();
        slowTimer = setTimeout(() => id === runId && (slow = true), SLOW_AFTER_MS);
        const final = await hub.search(
            term,
            (progress) =>
                later(() => {
                    if (id === runId) {
                        results = progress.results;
                        answered = progress.answered;
                        failed = progress.failed;
                    }
                }),
            controller.signal
        );
        later(() => {
            if (id === runId) {
                clearTimeout(slowTimer);
                results = final.results;
                answered = final.answered;
                failed = final.failed;
                done = true;
            }
        });
    }

    const runSearch = () => search().catch((error) => (console.error('search failed', error), later(() => (done = true))));

    function onTextChange(event: { value?: string; text?: string }) {
        const next = event.value ?? event.text ?? '';
        if (next === query) {
            return;
        }
        // a Tidal link that lands in one go is a paste: typing one character at a time must not open `/track/1`
        const pasted = next.length - query.length > 1;
        query = next;
        if (pasted && findTidalLink(next)) {
            void openPastedLink(next);
            return;
        }
        clearTimeout(debounce);
        debounce = setTimeout(runSearch, DEBOUNCE_MS);
    }

    async function submit(text = query) {
        query = text;
        if (findTidalLink(text) && (await openPastedLink(text))) {
            return;
        }
        clearTimeout(debounce);
        void recentSearches.addQuery(text).then(loadRecents, () => undefined);
        await runSearch();
    }

    async function open(entity: Entity) {
        if (entity.kind !== 'track' || results) {
            void recentSearches.addEntity(entity).then(loadRecents, () => undefined);
        }
        await openEntity(entity, results?.tracks);
    }

    async function openRecent(entry: RecentSearch) {
        if (entry.kind === 'query') {
            await submit(entry.query);
        } else {
            await recentSearches.addEntity(entry.entity).then(loadRecents, () => undefined);
            await openEntity(entry.entity);
        }
    }

    async function removeRecent(entry: RecentSearch) {
        await recentSearches.remove(entry.id);
        await loadRecents();
    }

    async function clearRecents() {
        await recentSearches.clear();
        await loadRecents();
    }

    async function loadGenres() {
        const lists = await Promise.all(hub.enabledSources().map((source) => source.genres?.().catch(() => []) ?? []));
        genres = browseGenres(lists);
    }

    let searchBar = $state.raw<View | undefined>();
    // the keyboard is queued when the field is created and the focus is given again when the tab shows: both are cancelled right after, a tap on the field brings the keyboard back
    $effect(() => {
        if ($selectedTab !== TAB.search) {
            return;
        }
        releaseSearchFocus(searchBar);
        const timers = [50, 300].map((delay) => setTimeout(() => releaseSearchFocus(searchBar), delay));
        return () => timers.forEach(clearTimeout);
    });
    onMount(() => {
        void loadRecents();
        void loadGenres().catch(() => undefined);
    });
    onDestroy(() => {
        clearTimeout(debounce);
        clearTimeout(slowTimer);
        controller?.abort();
    });
    // the scope changes what is asked: search again, and the genres of another source
    let scopeSeen = false;
    browseMode.subscribe(() => {
        if (scopeSeen) {
            void loadGenres().catch(() => undefined);
            if (term) {
                void runSearch();
            }
        }
        scopeSeen = true;
    });

    function onScrollLoaded(event: EventData) {
        keepFocusOffField(event);
        hideKeyboardOnDrag(event);
    }
</script>

<scrollview onloaded={onScrollLoaded}>
    <stacklayout paddingBottom={24 + $tabBottom} paddingTop={$windowInset.top + 8}>
        {#if isIOS}
            <FindField hint="Songs, albums, artists" margin="8 16 0" onChange={(text) => onTextChange({ text })} onSubmit={submit} text={query} />
        {:else}
        <uisearchbar class="mpSearchField" onloaded={(event) => event.object instanceof View && (searchBar = event.object)} hint="Songs, albums, artists" onclear={() => onTextChange({ text: '' })} onsubmit={() => submit()} ontextChange={onTextChange} text={query} />
        {/if}
        <ScopeControl />
        {#if notice}
            <Callout
                action={notice.action}
                icon="ph-cloud-slash"
                onAction={() => (notice.action === 'Retry' ? runSearch() : !$tidalLoginBusy && loginWithFeedback())}
                text={notice.text} />
        {/if}
        {#if !searching}
            <SearchStart {genres} onClearRecents={clearRecents} onGenre={(name) => submit(name)} onOpenRecent={openRecent} onRemoveRecent={removeRecent} {recents} />
        {:else if results && hasResults}
            <SearchResults onOpen={open} onPlayTop={playTop} onShowAllSongs={() => openTrackList(`Songs for “${term}”`, async () => results?.tracks ?? [])} {results} {term} />
        {:else if !done}
            <Skeleton rows={5} />
        {:else}
            <EmptyState icon="ph-magnifying-glass" text="Try another spelling, or search in another source." title="No results" />
        {/if}
    </stacklayout>
</scrollview>
