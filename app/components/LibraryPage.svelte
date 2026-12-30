<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { action, prompt } from '@nativescript-community/ui-dialogs';
    import { onMount, untrack } from 'svelte';
    import { type LibraryCategory, OFFLINE_DISABLED_SOURCES, countText, effectiveFilter, playlistItems, remotePlaylistItems, sortLabel } from '~/core/library/libraryView';
    import type { PlaylistInfo } from '~/core/library/PlaylistStore';
    import { type LibraryFilter, type LibraryItem, queryLibrary } from '~/core/library/query';
    import type { Entity, Playlist, Track } from '~/core/model/types';
    import { formatBytes } from '~/core/download/view';
    import { downloads, playTracks } from '~/services/app';
    import { createTidalPlaylist, favourites, loadAlbumItems, loadArtistItems, loadTrackItems, playlistLinks, playlists, tidalFavouritesVersion, tidalPlaylists, tidalPlaylistsVersion } from '~/services/library';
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
    import { drawUnderPadding } from './common/safeArea';
    import { type Segment, segmentOf } from './common/segment';
    import ScopeControl from './common/ScopeControl.svelte';
    import ShapedIcon from './common/ShapedIcon.svelte';
    import { showToast } from './common/toast';
    import { openRecentlyPlayed } from './home/homeActions';
    import { openDownloads, openLibraryEntity, openLikedSongs, openPlaylist, openSourcePlaylist } from './library/navigation';
    import LibraryRow from './library/LibraryRow.svelte';
    import LibraryTabs from './library/LibraryTabs.svelte';
    import { libraryFilter } from './library/state';

    type Shortcut = 'liked' | 'downloads' | 'recent';
    type Row =
        | { type: 'header'; key: string }
        | { type: 'tabs'; key: string }
        | { type: 'scope'; key: string }
        | { type: 'filters'; key: string }
        | { type: 'shortcut'; key: string; id: Shortcut; segment: Segment }
        | { type: 'gap'; key: string }
        | { type: 'empty'; key: string }
        | { type: 'entry'; key: string; entity: Entity; segment: Segment; playlist?: PlaylistInfo; index: number };

    let category = $state<LibraryCategory>('playlists');
    let songs = $state.raw<LibraryItem<Track>[]>([]);
    let albums = $state.raw<LibraryItem[]>([]);
    let artists = $state.raw<LibraryItem[]>([]);
    let playlistInfos = $state.raw<PlaylistInfo[]>([]);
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
    let lastLoad = 0;
    let latestLoad = 0;

    const filter = $derived(effectiveFilter($libraryFilter, $browseMode, $offline));
    const items = $derived.by<LibraryItem[]>(() => {
        switch (category) {
            case 'songs':
                return songs;
            case 'albums':
                return albums;
            case 'artists':
                return artists;
            default:
                return [...playlistItems(playlistInfos), ...remotePlaylistItems(tidalLists)];
        }
    });
    const shown = $derived(queryLibrary(items, filter));
    const playlistById = $derived(new Map(playlistInfos.map((info) => [info.id, info])));
    // badges only show in All mode: a single-source scope shows none
    const showBadges = $derived($browseMode === 'unified' && !$offline);

    const rows = $derived.by<Row[]>(() => {
        const list: Row[] = [
            { type: 'header', key: 'header' },
            { type: 'tabs', key: 'tabs' },
            { type: 'scope', key: 'scope' },
            { type: 'filters', key: 'filters' },
            ...(['liked', 'downloads', 'recent'] as const).map((id, index): Row => ({ type: 'shortcut', key: `shortcut:${id}`, id, segment: segmentOf(index, 3) })),
            { type: 'gap', key: 'gap' }
        ];
        if (loaded && !shown.length) {
            list.push({ type: 'empty', key: 'empty' });
        }
        shown.forEach((item, index) => list.push({ type: 'entry', key: `${rowKey(category, item.entity)}:${index}`, entity: item.entity, segment: segmentOf(index, shown.length), playlist: item.entity.kind === 'playlist' ? playlistById.get(item.entity.key ?? '') : undefined, index }));
        return list;
    });
    const tracks = $derived(shown.flatMap((item) => (item.entity.kind === 'track' ? [item.entity] : [])));

    async function load(which: LibraryCategory) {
        const current = ++latestLoad;
        lastLoad = Date.now();
        const result = await (which === 'songs' ? loadTrackItems() : which === 'albums' ? loadAlbumItems() : which === 'artists' ? loadArtistItems() : playlists.list());
        const liked = await favourites.count('track');
        const remote = which === 'playlists' ? await tidalPlaylists() : undefined;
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
        void [$scanState.added, $scanState.removed, $scanState.status, reloads, $tidalFavouritesVersion, $tidalPlaylistsVersion];
        void load(category).catch((error) => console.error('library load failed', error));
    });

    // no store tells when a playlist or a like changed elsewhere: coming back to the tab reloads a list older than a few seconds
    $effect(() => {
        if ($selectedTab === TAB.library && untrack(() => loaded && Date.now() - lastLoad > 3000)) {
            untrack(() => reloads++);
        }
    });

    async function newPlaylist() {
        const answer = await prompt({ title: 'New playlist', hintText: 'Name', okButtonText: 'Create', cancelButtonText: 'Cancel', defaultText: '' });
        const name = answer.text?.trim();
        if (!answer.result || !name) {
            return;
        }
        try {
            const onTidal = $tidalSession.loggedIn && (await action({ title: 'Where?', actions: ['On Tidal'], cancelButtonText: 'On this device', cancelable: false })) === 'On Tidal';
            await (onTidal ? createTidalPlaylist(name) : playlists.create({ name }));
            category = 'playlists';
            reloads++;
            await showToast(`Created ${name}`);
        } catch (error) {
            console.error('create playlist', error);
            await showToast('Could not create the playlist');
        }
    }

    async function openSort() {
        const SortSheet = (await import('./library/SortSheet.svelte')).default;
        const next = await showBottomSheet<LibraryFilter | undefined>({ view: SortSheet, props: { category, items, filter: $libraryFilter }, detents: [{ fraction: 0.74 }], dismissOnDraggingDownSheet: true });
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
        recent: { icon: 'ph-clock', title: 'Recently played', strong: false }
    } as const;
    const shortcutSubtitle = (id: Shortcut) => (id === 'liked' ? `Playlist · ${countText(likedCount, 'song')}` : id === 'downloads' ? `${formatBytes(downloadedBytes)} · ${countText(downloadedCount, 'song')}` : 'Last 30 days');
    const openShortcut = (id: Shortcut) => (id === 'liked' ? openLikedSongs() : id === 'downloads' ? openDownloads() : openRecentlyPlayed());
    const selectTemplate = (row: Row) => row.type;
    const EMPTY = {
        playlists: { icon: 'ph-playlist', title: 'No playlists yet', text: 'Create one with the + button.' },
        albums: { icon: 'ph-vinyl-record', title: 'No albums yet', text: 'Like an album, download one or scan this device.' },
        artists: { icon: 'ph-microphone-stage', title: 'No artists yet', text: 'Like an artist or scan this device.' },
        songs: { icon: 'ph-music-notes', title: 'No songs yet', text: 'Like a song, download one or scan this device.' }
    } as const;
</script>

<gridlayout>
    <CollectionView items={rows} itemIdGenerator={(item) => stableId(item.key)} itemTemplateSelector={selectTemplate} onloaded={drawUnderPadding} paddingBottom={$windowInset.bottom}>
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
        {#snippet template_filters({ item })}
            {#if item.type === 'filters'}
                <gridlayout rows="auto" columns="auto,*,auto" margin="6 16 4 16">
                    <Chip icon="ph-check-circle" onTap={() => libraryFilter.update((current) => ({ ...current, downloadedOnly: !current.downloadedOnly }))} selected={$libraryFilter.downloadedOnly} text="Downloaded only" />
                    <gridlayout rows="auto" accessibilityLabel={`Sort: ${sortLabel($libraryFilter.sort)}`} class="mpSortLabel" col={2} columns="auto,auto" ontap={openSort} verticalAlignment="middle">
                        <label class="mpSortLabelText" text={sortLabel($libraryFilter.sort)} verticalAlignment="middle" />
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
                <EmptyState icon={EMPTY[category].icon} text={$libraryFilter.downloadedOnly || filter.sources.length ? 'Nothing matches the filter.' : EMPTY[category].text} title={EMPTY[category].title} />
            {/if}
        {/snippet}
        {#snippet template_entry({ item })}
            {#if item.type === 'entry'}
                <LibraryRow badges={showBadges} entity={item.entity} onTap={() => openEntry(item)} linked={item.entity.kind === 'playlist' && linkedIds.has(item.entity.key ?? '')} playlist={item.playlist} segment={item.segment} />
            {/if}
        {/snippet}
    </CollectionView>
</gridlayout>
