<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { View } from '@nativescript/core';
    import { CollectionView as NativeCollectionView } from '@nativescript-community/ui-collectionview';
    import { onMount, untrack } from 'svelte';
    import { type LibraryCategory, OFFLINE_DISABLED_SOURCES, countText, effectiveFilter, effectiveSort, mixItems, playlistItems, remotePlaylistItems, sortLabel, withFollows } from '~/core/library/libraryView';
    import type { FollowEntry } from '~/core/library/CollectionFollows';
    import type { PlaylistInfo } from '~/core/library/PlaylistStore';
    import { type LibraryFilter, type LibraryItem, queryLibrary } from '~/core/library/query';
    import type { Entity, Playlist, Track } from '~/core/model/types';
    import { formatBytes } from '~/core/download/view';
    import { downloads, playTracks } from '~/services/app';
    import { collectionFollows, collectionVersion, createTidalPlaylist, favourites, loadAlbumItems, loadArtistItems, loadTrackItems, playlistLinks, playlists, syncTidalNow, tidalFavouritesVersion, tidalPlaylists, tidalPlaylistsVersion } from '~/services/library';
    import { scanState } from '~/services/local/scan';
    import { offline } from '~/services/offline';
    import { browseMode } from '~/services/settings';
    import { selectedTab, TAB } from '~/services/tabs';
    import { tidalSession } from '~/services/tidal/TidalLoginService';
    import { windowInset } from '~/variables';
    import EmptyState from './common/EmptyState.svelte';
    import Chip from './common/Chip.svelte';
    import Icon from './common/Icon.svelte';
    import LargeHeader from './common/LargeHeader.svelte';
    import ListRow from './common/ListRow.svelte';
    import { rowKey, stableId } from './common/listKeys';
    import { drawUnderPadding } from './common/pageInsets';
    import { type Segment, segmentOf } from './common/segment';
    import ScopeControl from './common/ScopeControl.svelte';
    import ShapedIcon from './common/ShapedIcon.svelte';
    import { showToast } from './common/toast';
    import { openRecentlyPlayed } from './home/homeActions';
    import { openFavouriteVideos } from './video/openVideo';
    import { openDownloads, openLibraryEntity, openLikedSongs, openPlaylist, openSourcePlaylist } from './library/navigation';
    import LibraryRow from './library/LibraryRow.svelte';
    import LibraryTabs from './library/LibraryTabs.svelte';
    import { openPlaylistEdit } from './library/openPlaylistEdit';
    import { libraryFilter } from './library/state';
    import { releaseSearchFocus } from './search/focus';

    type Shortcut = 'liked' | 'downloads' | 'recent' | 'videos';
    type Row =
        | { type: 'header'; key: string }
        | { type: 'tabs'; key: string }
        | { type: 'scope'; key: string }
        | { type: 'find'; key: string }
        | { type: 'filters'; key: string }
        | { type: 'shortcut'; key: string; id: Shortcut; segment: Segment }
        | { type: 'gap'; key: string }
        | { type: 'empty'; key: string }
        | { type: 'entry'; key: string; entity: Entity; segment: Segment; playlist?: PlaylistInfo; index: number };

    let category = $state<LibraryCategory>('playlists');
    let songs = $state.raw<LibraryItem<Track>[]>([]);
    let albums = $state.raw<LibraryItem[]>([]);
    let artists = $state.raw<LibraryItem[]>([]);
    let mixes = $state.raw<LibraryItem[]>([]);
    let playlistInfos = $state.raw<PlaylistInfo[]>([]);
    // what the Library filter field holds: typed here, not kept between launches
    let findText = $state('');
    // own playlists that mirror a Tidal one
    let linkedIds = $state.raw(new Set<string>());
    // the playlists of the Tidal account: they open the source's playlist page and are not edited from here
    let tidalLists = $state.raw<Playlist[]>([]);
    // per category: the empty state of a tab must not flash while that tab is still loading
    let loadedCategories = $state.raw<LibraryCategory[]>([]);
    const loaded = $derived(loadedCategories.includes(category));
    let likedCount = $state(0);
    let downloadedBytes = $state(0);
    let downloadedCount = $state(0);
    let reloads = $state(0);
    let refreshing = $state(false);
    let lastLoad = 0;
    let latestLoad = 0;

    const sort = $derived(effectiveSort(category, $libraryFilter.sort));
    const filter = $derived({ ...effectiveFilter($libraryFilter, $browseMode, $offline), sort, text: findText });
    const items = $derived.by<LibraryItem[]>(() => {
        switch (category) {
            case 'songs':
                return songs;
            case 'albums':
                return albums;
            case 'artists':
                return artists;
            case 'mixes':
                return mixes;
            default:
                return [...playlistItems(playlistInfos), ...remotePlaylistItems(tidalLists)];
        }
    });
    const shown = $derived(queryLibrary(items, filter));
    const playlistById = $derived(new Map(playlistInfos.map((info) => [info.id, info])));
    // badges only show in All mode: a single-source scope shows none
    const showBadges = $derived($browseMode === 'unified' && !$offline);

    // Tidal videos only exist for a signed in account
    const shortcuts = $derived<Shortcut[]>($tidalSession.loggedIn ? ['liked', 'downloads', 'recent', 'videos'] : ['liked', 'downloads', 'recent']);
    const rows = $derived.by<Row[]>(() => {
        const list: Row[] = [
            { type: 'header', key: 'header' },
            { type: 'tabs', key: 'tabs' },
            { type: 'scope', key: 'scope' },
            { type: 'find', key: 'find' },
            { type: 'filters', key: 'filters' },
            ...shortcuts.map((id, index): Row => ({ type: 'shortcut', key: `shortcut:${id}`, id, segment: segmentOf(index, shortcuts.length) })),
            { type: 'gap', key: 'gap' }
        ];
        if (loaded && !shown.length) {
            list.push({ type: 'empty', key: 'empty' });
        }
        shown.forEach((item, index) => list.push({ type: 'entry', key: `${rowKey(category, item.entity)}:${index}`, entity: item.entity, segment: segmentOf(index, shown.length), playlist: item.entity.kind === 'playlist' ? playlistById.get(item.entity.key ?? '') : undefined, index }));
        return list;
    });
    let listView: NativeCollectionView | undefined;
    // inside the refresh layout the list keeps drawing the rows of the previous tab after a switch
    $effect(() => {
        void rows;
        untrack(() => listView?.refreshVisibleItems());
    });
    const tracks = $derived(shown.flatMap((item) => (item.entity.kind === 'track' ? [item.entity] : [])));

    async function load(which: LibraryCategory) {
        const current = ++latestLoad;
        lastLoad = Date.now();
        const result = await (which === 'songs' ? loadTrackItems() : which === 'albums' ? loadAlbumItems() : which === 'artists' ? loadArtistItems() : which === 'mixes' ? collectionFollows.list('mix') : playlists.list());
        const liked = await favourites.count('track');
        const remote = which === 'playlists' ? withFollows(await tidalPlaylists(), await collectionFollows.list('playlist'), await collectionFollows.pending('playlist')) : undefined;
        const linked = which === 'playlists' ? await playlistLinks.list() : [];
        if (current !== latestLoad) {
            return;
        }
        if (which === 'songs') {
            songs = result as LibraryItem<Track>[];
        } else if (which === 'albums') {
            albums = result as LibraryItem[];
        } else if (which === 'artists') {
            artists = result as LibraryItem[];
        } else if (which === 'mixes') {
            mixes = mixItems((result as FollowEntry[]).map((entry) => ({ playlist: entry.entity, savedAt: entry.followedAt })));
        } else {
            playlistInfos = result as PlaylistInfo[];
            tidalLists = remote ?? [];
            linkedIds = new Set(linked.map((link) => link.playlistId));
        }
        likedCount = liked;
        loadedCategories = loadedCategories.includes(which) ? loadedCategories : [...loadedCategories, which];
    }

    onMount(() =>
        downloads.subscribe((list) => {
            const done = list.filter((item) => item.status === 'done');
            const bytes = done.reduce((total, item) => total + item.bytes, 0);
            // a finished or removed download changes the Downloaded only lists
            if (done.length !== downloadedCount) {
                reloads++;
            }
            downloadedCount = done.length;
            downloadedBytes = bytes;
        })
    );

    // reload when the category changes, a scan saved something or a download finished
    $effect(() => {
        void [$scanState.added, $scanState.removed, $scanState.status, reloads, $tidalFavouritesVersion, $tidalPlaylistsVersion, $collectionVersion];
        void load(category).catch((error) => console.error('library load failed', error));
    });

    // no store tells when a playlist or a like changed elsewhere: coming back to the tab reloads a list older than a few seconds
    $effect(() => {
        if ($selectedTab === TAB.library && untrack(() => loaded && Date.now() - lastLoad > 3000)) {
            untrack(() => reloads++);
        }
    });

    // pull to refresh: the "Sync favourites now" of the Tidal source settings, then the list again
    async function refresh() {
        refreshing = true;
        try {
            const summary = await syncTidalNow();
            await load(category);
            if ($tidalSession.loggedIn) {
                await showToast(summary);
            }
        } catch (error) {
            console.error('library refresh', error);
        } finally {
            refreshing = false;
        }
    }

    async function newPlaylist() {
        const result = await openPlaylistEdit({ chooseDestination: $tidalSession.loggedIn });
        if (!result) {
            return;
        }
        try {
            await (result.onTidal ? createTidalPlaylist(result.title, result.description) : playlists.create({ name: result.title, description: result.description }));
            category = 'playlists';
            reloads++;
            await showToast(`Created ${result.title}`);
        } catch (error) {
            console.error('create playlist', error);
            await showToast('Could not create the playlist');
        }
    }

    async function openSort() {
        const SortSheet = (await import('./library/SortSheet.svelte')).default;
        const next = await showBottomSheet<LibraryFilter | undefined>({ view: SortSheet, props: { category, items, filter: { ...$libraryFilter, sort }, text: findText }, detents: [{ fraction: 0.74 }], dismissOnDraggingDownSheet: true });
        if (next) {
            libraryFilter.set(next);
        }
    }

    async function openEntry(row: Extract<Row, { type: 'entry' }>) {
        if (row.entity.kind === 'track') {
            await playTracks(tracks, Math.max(0, tracks.indexOf(row.entity)), { kind: 'library', title: 'Songs' });
        } else if (row.entity.kind === 'playlist') {
            await (row.playlist ? openPlaylist(row.entity.key ?? '') : openSourcePlaylist(row.entity));
        } else {
            await openLibraryEntity(row.entity);
        }
    }

    const SHORTCUT = {
        liked: { icon: 'ph-fill-heart', title: 'Liked songs', strong: true },
        downloads: { icon: 'ph-check-circle', title: 'Downloads', strong: false },
        recent: { icon: 'ph-clock', title: 'Recently played', strong: false },
        videos: { icon: 'ph-video', title: 'Videos', strong: false }
    } as const;
    const shortcutSubtitle = (id: Shortcut) => (id === 'videos' ? 'Favourites on Tidal' : id === 'liked' ? `Playlist · ${countText(likedCount, 'song')}` : id === 'downloads' ? `${formatBytes(downloadedBytes)} · ${countText(downloadedCount, 'song')}` : 'Last 30 days');
    const openShortcut = (id: Shortcut) => (id === 'videos' ? openFavouriteVideos() : id === 'liked' ? openLikedSongs() : id === 'downloads' ? openDownloads() : openRecentlyPlayed());
    // the Android search view takes the focus (and the keyboard) when it is created, and a recycled row creates it again: give it back, a tap brings the keyboard
    function keepOffFind(bar: unknown) {
        if (bar instanceof View) {
            releaseSearchFocus(bar);
            [50, 300].forEach((delay) => setTimeout(() => releaseSearchFocus(bar), delay));
        }
    }
    const selectTemplate = (row: Row) => row.type;
    const EMPTY = {
        playlists: { icon: 'ph-playlist', title: 'No playlists yet', text: 'Create one with the + button.' },
        albums: { icon: 'ph-vinyl-record', title: 'No albums yet', text: 'Like an album, download one or scan this device.' },
        artists: { icon: 'ph-microphone-stage', title: 'No artists yet', text: 'Like an artist or scan this device.' },
        songs: { icon: 'ph-music-notes', title: 'No songs yet', text: 'Like a song, download one or scan this device.' },
        mixes: { icon: 'ph-sparkle', title: 'No saved mixes', text: 'Open a mix on Tidal and tap the heart to keep it here.' }
    } as const;
    const FIND_HINT = { playlists: 'Filter playlists', albums: 'Filter albums', artists: 'Filter artists', songs: 'Filter songs', mixes: 'Filter mixes' } as const;
</script>

<uirefreshlayout {refreshing} onrefresh={refresh}>
    <CollectionView items={rows} itemIdGenerator={(item) => stableId(item.key)} itemTemplateSelector={selectTemplate} onloaded={(event) => {
            drawUnderPadding(event);
            if (event.object instanceof NativeCollectionView) {
                listView = event.object;
            }
        }} paddingBottom={$windowInset.bottom}>
        {#snippet template_header({ item })}
            {#if item.type === 'header'}
                <LargeHeader
                    actions={[
                        { icon: 'ph-plus', label: 'New playlist', onTap: newPlaylist },
                        { icon: 'ph-arrows-down-up', label: 'Sort and filter', onTap: openSort }
                    ]}
                    title="Library" />
            {/if}
        {/snippet}
        {#snippet template_tabs({ item })}
            {#if item.type === 'tabs'}
                <LibraryTabs margin="12 20 0" onSelect={(next) => (category = next)} value={category} />
            {/if}
        {/snippet}
        {#snippet template_scope({ item })}
            {#if item.type === 'scope'}
                <ScopeControl disabled={$offline ? [...OFFLINE_DISABLED_SOURCES] : []} />
            {/if}
        {/snippet}
        {#snippet template_find({ item })}
            {#if item.type === 'find'}
                <uisearchbar class="mpSearchField" hint={FIND_HINT[category]} margin="4 16 0" onloaded={(event) => keepOffFind(event.object)} onclear={() => (findText = '')} ontextChange={(event) => (findText = event.value ?? '')} text={findText} />
            {/if}
        {/snippet}
        {#snippet template_filters({ item })}
            {#if item.type === 'filters'}
                <gridlayout rows="auto" columns="auto,*,auto" margin="6 16 4 16">
                    <Chip icon="ph-check-circle" onTap={() => libraryFilter.update((current) => ({ ...current, downloadedOnly: !current.downloadedOnly }))} selected={$libraryFilter.downloadedOnly} text="Downloaded only" />
                    <gridlayout rows="auto" accessibilityLabel={`Sort: ${sortLabel(sort)}`} class="mpSortLabel" col={2} columns="auto,auto" ontap={openSort} verticalAlignment="middle">
                        <label class="mpSortLabelText" text={sortLabel(sort)} verticalAlignment="middle" />
                        <Icon class="mpSortLabelIcon" col={1} marginLeft={4} name="ph-caret-down" size={16} verticalAlignment="middle" />
                    </gridlayout>
                </gridlayout>
            {/if}
        {/snippet}
        {#snippet template_shortcut({ item })}
            {#if item.type === 'shortcut'}
                {@const shortcut = SHORTCUT[item.id]}
                <ListRow onTap={() => openShortcut(item.id)} segment={item.segment} subtitle={shortcutSubtitle(item.id)} title={shortcut.title}>
                    {#snippet leading()}
                        <ShapedIcon fill={shortcut.strong} icon={shortcut.icon} size={48} tone={shortcut.strong ? 'strong' : 'soft'} />
                    {/snippet}
                </ListRow>
            {/if}
        {/snippet}
        {#snippet template_gap({ item })}
            {#if item.type === 'gap'}
                <stacklayout height={12} />
            {/if}
        {/snippet}
        {#snippet template_empty({ item })}
            {#if item.type === 'empty'}
                <EmptyState icon={EMPTY[category].icon} text={$libraryFilter.downloadedOnly || filter.sources.length || findText.trim() ? 'Nothing matches the filter.' : EMPTY[category].text} title={EMPTY[category].title} />
            {/if}
        {/snippet}
        {#snippet template_entry({ item })}
            {#if item.type === 'entry'}
                <LibraryRow badges={showBadges} entity={item.entity} onTap={() => openEntry(item)} linked={item.entity.kind === 'playlist' && linkedIds.has(item.entity.key ?? '')} playlist={item.playlist} segment={item.segment} />
            {/if}
        {/snippet}
    </CollectionView>
</uirefreshlayout>
