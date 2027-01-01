<script lang="ts">
    import type { CollectionViewReorderEventData } from '@nativescript-community/ui-collectionview';
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { goBack } from '@shared/utils/svelte/ui';
    import { showMenu } from '@nativescript-community/ui-menu';
    import { confirm } from '@nativescript-community/ui-dialogs';
    import type { View } from '@nativescript/core';
    import { onDestroy, onMount } from 'svelte';
    import { availabilityOf, type TrackAvailability } from '~/core/library/availability';
    import type { PlaylistInfo } from '~/core/library/PlaylistStore';
    import type { PlaylistLink } from '~/core/library/playlistLink';
    import { exportReport } from '~/core/library/playlistLinkSync';
    import { TRACK_SORTS, type TrackListEntry, type TrackSort, queryTracks, trackSortLabel } from '~/core/library/query';
    import type { Artwork, Playlist, Track } from '~/core/model/types';
    import { TOKEN_NUMBERS } from '~/tokens';
    import { currentRealTheme } from '~/helpers/theme';
    import { tokenColors } from '~/helpers/tokens';
    import { downloads, hub, playerState, playTracks, player } from '~/services/app';
    import { collectionVersion, deleteTidalPlaylist, enabledSources, exportToTidal, followKindOf, isFollowed, isOwnTidalPlaylist, moveInTidalPlaylist, playlistLinks, playlists, removeTidalPlaylistItem, renameTidalPlaylist, saveSourcePlaylistLocally, setFollowed, syncWithTidal, tidalLinkOf } from '~/services/library';
    import { canKeepOffline, keepPlaylistOffline } from '~/services/download/offlinePlaylists';
    import { isIOS } from '~/utils/platform';
    import { isSameTrack } from './albumRows';
    import AppScreen from './common/AppScreen.svelte';
    import EmptyState from './common/EmptyState.svelte';
    import Icon from './common/Icon.svelte';
    import { openEntityMenu } from './common/entityMenu';
    import { stableId } from './common/listKeys';
    import { heroBarHeight, listOffset } from './common/heroOffset';
    import { drawUnderPadding, heroListBottom, pageBottom } from './common/pageInsets';
    import { type Segment, segmentOf } from './common/segment';
    import Skeleton from './common/Skeleton.svelte';
    import { showToast } from './common/toast';
    import TrackRow from './common/TrackRow.svelte';
    import FindField from './detail/FindField.svelte';
    import { firstCovers } from './detail/format';
    import ListHeader from './detail/ListHeader.svelte';
    import { tintGradient } from './detail/tint';
    import { openPlaylist } from './library/navigation';
    import { openPlaylistEdit } from './library/openPlaylistEdit';
    import { datesLine, playlistMeta } from './library/playlistMeta';
    import { openExportResult, openPlayFrom } from './menus/sheets';
    import { pickOption } from './settings/pickOption';
    import MiniPlayer from './player/MiniPlayer.svelte';

    /** `playlistId`: a playlist of the user (the Library). `playlist`: one a source owns (Search, Home). */
    const { playlist = undefined, playlistId = undefined }: { playlist?: Playlist; playlistId?: string } = $props();

    type Row = { type: 'header'; key: string } | { type: 'find'; key: string } | { type: 'sort'; key: string } | { type: 'track'; key: string; position: number; track: Track; availability: TrackAvailability; segment: Segment };

    // `position` is the place in the playlist, whatever the sort: the menu and the drag work on it
    type Entry = TrackListEntry & { position: number; availability: TrackAvailability };

    const SORTS: readonly TrackSort[] = ['custom', 'title', 'artist', 'album', 'added', 'duration'];

    const remote = $derived(playlistId ? undefined : playlist);

    let info = $state.raw<PlaylistInfo | undefined>();
    // what the source answered for the playlist: it names the owner even when the page was opened from a search result
    let fetched = $state.raw<Playlist | undefined>();
    let renamedTitle = $state<string | undefined>();
    let renamedDescription = $state<string | undefined>();
    // the user follows this Tidal playlist (or has saved this mix)
    let followed = $state(false);
    let listed = $state.raw<TrackListEntry[]>([]);
    let sort = $state<TrackSort>('custom');
    // what the filter field holds: typed here, not kept between visits
    let findText = $state('');
    let refreshing = $state(false);
    let loaded = $state(false);
    let error = $state<string | undefined>();
    let editing = $state(false);
    // the Tidal playlist that mirrors this own playlist, once exported or imported with a link
    let tidalLink = $state.raw<PlaylistLink | undefined>();
    let busy = false;
    let scrollOffset = $state(0);
    let controller = new AbortController();

    const tracks = $derived(listed.map((entry) => entry.track));
    // a playlist of a source does not tell when each song was added
    const sorts = $derived(playlistId ? SORTS : SORTS.filter((id) => id !== 'added'));
    const tidalId = $derived(remote && [remote, fetched].some((candidate) => candidate && isOwnTidalPlaylist(candidate)) ? remote.refs.find((ref) => ref.source === 'tidal')?.id : undefined);
    const title = $derived(info?.name ?? renamedTitle ?? remote?.title ?? '');
    const owner = $derived(info?.owner ?? remote?.owner ?? (playlistId ? 'You' : ''));
    const covers = $derived<Artwork[]>(info ? info.cover : remote?.artwork ? [remote.artwork] : firstCovers(tracks));
    const sources = $derived(info?.sources ?? [...new Set(tracks.flatMap((track) => track.refs.map((ref) => ref.source)))]);
    const totalMs = $derived(info?.durationMs ?? tracks.reduce((sum, track) => sum + track.durationMs, 0));
    const description = $derived(renamedDescription ?? info?.description ?? fetched?.description ?? remote?.description ?? '');
    const dates = $derived(info ? [info.createdAt, info.updatedAt] : [fetched?.createdAt ?? remote?.createdAt, fetched?.updatedAt ?? remote?.updatedAt]);
    const visibility = $derived(playlistId ? 'private' : (fetched ?? remote)?.public === undefined ? undefined : (fetched ?? remote)?.public ? 'public' : 'private');
    const meta = $derived(playlistMeta({ songs: tracks.length, durationMs: totalMs, visibility, linked: !!tidalLink }));
    const notes = $derived([description, datesLine(dates[0], dates[1])].filter(Boolean));
    const followKind = $derived(remote && !tidalId && !(fetched && isOwnTidalPlaylist(fetched)) ? followKindOf(remote) : undefined);
    const tintAlpha = $derived(TOKEN_NUMBERS[$currentRealTheme === 'dark' || $currentRealTheme === 'black' ? 'dark' : 'light'].tintAlpha);
    const gradient = $derived(tintGradient($tokenColors.background, $tokenColors.tint, tintAlpha));

    const entries = $derived.by<Entry[]>(() => {
        const enabled = enabledSources();
        return listed.map((entry, position) => ({ ...entry, position, availability: availabilityOf(entry.track, enabled) }));
    });
    // dragging only reorders the real list: the edit mode shows it as it is
    const shown = $derived(queryTracks(entries, editing ? { sort: 'custom' } : { sort, text: findText }, (entry) => entry));
    const trackRows = $derived<Row[]>(shown.map((entry, index) => ({ type: 'track', key: `t:${entry.position}:${entry.track.refs[0]?.id}`, position: entry.position, track: entry.track, availability: entry.availability, segment: segmentOf(index, shown.length) })));
    const rows = $derived<Row[]>(editing ? trackRows : [{ type: 'header', key: 'header' }, ...(tracks.length ? [{ type: 'find' as const, key: 'find' }, { type: 'sort' as const, key: 'sort' }] : []), ...trackRows]);
    // what plays is what the list shows, in its order; a download takes the whole playlist
    const playable = $derived(shown.filter((entry) => entry.availability.playable).map((entry) => entry.track));
    const playableAll = $derived(entries.filter((entry) => entry.availability.playable).map((entry) => entry.track));

    async function load() {
        controller.abort();
        controller = new AbortController();
        const { signal } = controller;
        error = undefined;
        try {
            if (playlistId) {
                info = await playlists.get(playlistId);
                tidalLink = await tidalLinkOf(playlistId);
                listed = (await playlists.entries(playlistId)).map((entry) => ({ track: entry.track, addedAt: entry.addedAt }));
            } else if (remote) {
                const page = await hub.playlist(remote, signal);
                listed = page.tracks.map((track) => ({ track }));
                fetched = page.playlist;
                followed = await isFollowed(remote);
            }
            loaded = true;
        } catch (caught) {
            if (!signal.aborted) {
                error = caught instanceof Error ? caught.message : String(caught);
            }
        } finally {
            refreshing = false;
        }
    }

    function refresh() {
        refreshing = true;
        return load();
    }

    async function pickSort() {
        const next = await pickOption('Sort by', TRACK_SORTS.filter((entry) => sorts.includes(entry.id)).map((entry) => ({ value: entry.id, label: entry.label })), sort);
        if (next) {
            sort = next;
        }
    }

    async function play(shuffle: boolean, from?: Track) {
        if (playable.length) {
            player.setShuffle(shuffle);
            await playTracks(playable, from ? Math.max(0, playable.indexOf(from)) : 0, { kind: 'playlist', title });
        }
    }

    async function download() {
        const remoteId = tidalLink?.remoteId ?? remote?.refs.find((ref) => ref.source === 'tidal')?.id;
        if (canKeepOffline(remoteId)) {
            await keepPlaylistOffline({ remoteId, title, tracks: playableAll });
            void showToast(`Downloading ${playableAll.length} songs, kept in sync with Tidal`);
            return;
        }
        await downloads.enqueue(playableAll, { kind: 'playlist', playlist: title });
        void showToast(`Downloading ${playableAll.length} songs`);
    }

    async function addSongs() {
        if (playlistId) {
            const view = (await import('./menus/AddSongsSheet.svelte')).default;
            const { showBottomSheet } = await import('@nativescript-community/ui-bottomsheet/svelte5');
            await showBottomSheet({ view, props: { playlistId }, detents: ['large'], dismissOnDraggingDownSheet: true });
            await load();
        }
    }

    async function edit() {
        const result = await openPlaylistEdit({ initial: { title, description } });
        if (!result) {
            return;
        }
        if (playlistId) {
            await playlists.update(playlistId, { name: result.title, description: result.description });
            await load();
        } else if (tidalId) {
            try {
                await renameTidalPlaylist(tidalId, result.title, result.description);
                renamedTitle = result.title;
                renamedDescription = result.description;
            } catch (caught) {
                console.error('tidal edit failed', caught);
                void showToast('Could not save the playlist');
            }
        }
    }

    async function toggleFollow() {
        if (!remote || !followKind) {
            return;
        }
        const next = !followed;
        followed = next;
        const source = fetched?.refs.length ? fetched : remote;
        try {
            await setFollowed({ ...source, artwork: source.artwork ?? remote.artwork, trackCount: source.trackCount ?? (tracks.length || undefined) }, next);
            void showToast(followKind === 'mix' ? (next ? `Saved ${title} to your mixes` : `Removed ${title} from your mixes`) : next ? `Following ${title}` : `Unfollowed ${title}`);
        } catch (caught) {
            console.error('follow failed', caught);
            followed = !next;
            void showToast(followKind === 'mix' ? 'Could not save the mix' : 'Could not follow the playlist');
        }
    }

    async function remove() {
        const message = tidalId ? `Delete "${title}" from your Tidal account? This cannot be undone.` : `Delete "${title}"? The songs stay in your library.`;
        if (!(playlistId || tidalId) || !(await confirm({ title: 'Delete playlist', message, okButtonText: 'Delete', cancelButtonText: 'Cancel' }))) {
            return;
        }
        try {
            await (playlistId ? Promise.all([playlists.delete(playlistId), playlistLinks.removeAll(playlistId)]) : deleteTidalPlaylist(tidalId ?? ''));
            goBack();
        } catch (caught) {
            console.error('delete playlist failed', caught);
            void showToast('Could not delete the playlist');
        }
    }

    /** The "Remove from playlist" entry of a row, for a playlist of the user or a Tidal one the account owns. */
    function menuContext(position: number) {
        if (playlistId) {
            return { playlist: { id: playlistId, position, onRemoved: () => void load() } };
        }
        const id = tidalId;
        return id ? { playlist: { id, position, onRemoved: () => void load(), remove: () => removeTidalPlaylistItem(id, position) } } : undefined;
    }

    /** Runs `job` once at a time, with `failure` as the toast when it throws. */
    async function guarded(job: () => Promise<void>, failure: string) {
        if (busy) {
            return;
        }
        busy = true;
        try {
            await job();
        } catch (caught) {
            console.error(failure, caught);
            void showToast(`${failure}: ${caught instanceof Error ? caught.message : String(caught)}`);
        } finally {
            busy = false;
        }
    }

    async function exportToTidalNow(mirror: boolean) {
        const id = playlistId;
        if (!id || (mirror && !(await confirm({ title: 'Mirror to Tidal exactly', message: 'Songs on the Tidal playlist that are not in this playlist are removed from it, and its order follows this one.', okButtonText: 'Mirror', cancelButtonText: 'Cancel' })))) {
            return;
        }
        await guarded(async () => {
            void showToast(`Exporting ${title} to Tidal…`, { duration: 2500 });
            const result = await exportToTidal(id, { mirror });
            tidalLink = await tidalLinkOf(id);
            await openExportResult(exportReport(title, result));
        }, 'Could not export to Tidal');
    }

    async function syncNow() {
        const id = playlistId;
        if (id) {
            await guarded(async () => {
                void showToast('Syncing with Tidal…', { duration: 2000 });
                const line = await syncWithTidal(id);
                await load();
                void showToast(line);
            }, 'Could not sync with Tidal');
        }
    }

    async function saveCopy() {
        if (!remote) {
            return;
        }
        await guarded(async () => {
            const source = { ...remote, title: fetched?.title || remote.title, description: fetched?.description ?? remote.description, owner: fetched?.owner ?? remote.owner };
            const { playlistId: copyId, added } = await saveSourcePlaylistLocally(source, tracks, { link: true });
            void showToast(`Saved ${added} songs to your library`, { action: 'View', onAction: () => void openPlaylist(copyId) });
        }, 'Could not save the playlist');
    }

    function startEditing() {
        sort = 'custom';
        findText = '';
        editing = true;
    }

    function menuItems() {
        const copy = remote?.refs[0] && (remote.refs[0].source === 'tidal' || remote.refs[0].source === 'youtube') ? [{ id: 'copy', title: 'Save to library as a local copy', onSelect: () => void saveCopy() }] : [];
        if (!playlistId && !tidalId) {
            return [{ id: 'download', title: 'Download', onSelect: () => void download() }, ...copy];
        }
        return [
            { id: 'edit', title: 'Edit order', onSelect: startEditing },
            { id: 'edit-details', title: 'Edit details', onSelect: () => void edit() },
            { id: 'download', title: 'Download', onSelect: () => void download() },
            ...copy,
            ...(playlistId ? [{ id: 'export', title: 'Export to Tidal', onSelect: () => void exportToTidalNow(false) }] : []),
            ...(playlistId && tidalLink
                ? [
                      { id: 'sync', title: 'Sync now', onSelect: () => void syncNow() },
                      { id: 'mirror', title: 'Mirror to Tidal exactly', onSelect: () => void exportToTidalNow(true) }
                  ]
                : []),
            { separator: true },
            { id: 'delete', title: 'Delete playlist', destructive: true, onSelect: () => void remove() }
        ];
    }

    async function reordered(event: CollectionViewReorderEventData) {
        const target = event.data?.targetIndex;
        if ((playlistId || tidalId) && event.index !== undefined && target !== undefined && event.index !== target) {
            try {
                await (playlistId ? playlists.move(playlistId, event.index, target) : moveInTidalPlaylist(tidalId ?? '', event.index, target));
            } catch (caught) {
                console.error('move failed', caught);
                void showToast('Could not move the song');
            }
            await load();
        }
    }

    onDestroy(() => controller.abort());
    onMount(load);

    const followLabel = () => (followKind === 'mix' ? (followed ? 'Remove from your mixes' : 'Save mix') : followed ? 'Unfollow playlist' : 'Follow playlist');

    // a follow sent, imported or made from another page changes the heart
    $effect(() => {
        void $collectionVersion;
        const current = remote;
        if (current && loaded) {
            void isFollowed(current).then((value) => (followed = value));
        }
    });

    const selectTemplate = (row: Row) => row.type;
</script>

<AppScreen bottom={false} hero={true} heroHeight={editing ? 0 : 300} menu={editing ? undefined : menuItems} onBack={() => (editing ? (editing = false) : goBack())} rows="*,auto" {scrollOffset} title={editing ? 'Edit order' : title}>
    {#if !editing}
        <gridlayout height={520} isUserInteractionEnabled={false} verticalAlignment="top" backgroundImage={gradient} />
    {/if}
    <uirefreshlayout iosOverflowSafeArea={true} {refreshing} onrefresh={refresh} topEnabled={!editing}>
        <CollectionView clipChildren={false}
            onscroll={(event) => (scrollOffset = listOffset(event, 300))}
            iosOverflowSafeArea={true}
            paddingBottom={$heroListBottom}
            paddingTop={editing ? $heroBarHeight : 0}
            onloaded={drawUnderPadding}
            items={rows}
            itemIdGenerator={(item) => stableId(`playlist:${item.key}`)}
            itemTemplateSelector={selectTemplate}
            onitemReordered={reordered}
            reorderEnabled={editing}
            reorderLongPressEnabled={editing}>
            {#snippet template_header()}
                <ListHeader
                    actions={[
                        ...(followKind ? [{ icon: 'ph-heart', activeIcon: 'ph-fill-heart', active: followed, label: followLabel(), onTap: toggleFollow }] : []),
                        { icon: 'ph-download-simple', label: 'Download', onTap: download },
                        ...(isIOS ? [{ icon: 'ph-dots-three', label: 'More', onTap: (event: { object: unknown }) => void showMenu({ anchor: event.object as View, items: menuItems() }) }] : [])
                    ]}
                    {covers}
                    disabled={!playable.length}
                    {meta}
                    {notes}
                    onPlay={() => play(false)}
                    onShuffle={() => play(true)}
                    {owner}
                    {sources}
                    {title}>
                    {#snippet lead()}
                        {#if playlistId}
                            <gridlayout class="mpActionPill" accessibilityLabel="Add songs" columns="auto,auto" height={isIOS ? 46 : 48} marginRight={10} ontap={addSongs} padding="0 18">
                                <Icon marginRight={8} name="ph-plus" size={20} verticalAlignment="middle" />
                                <label class="mpBtnLabel" col={1} text="Add songs" verticalAlignment="middle" />
                            </gridlayout>
                        {/if}
                    {/snippet}
                </ListHeader>
            {/snippet}
            {#snippet template_find({ item })}
                {#if item.type === 'find'}
                    <FindField hint="Filter songs" onChange={(text) => (findText = text)} text={findText} />
                {/if}
            {/snippet}
            {#snippet template_sort({ item })}
                {#if item.type === 'sort'}
                    <gridlayout rows="auto" columns="*,auto" margin="6 16 4 16">
                        <gridlayout rows="auto" accessibilityLabel={`Sort: ${trackSortLabel(sort)}`} class="mpSortLabel" col={1} columns="auto,auto" ontap={pickSort} verticalAlignment="middle">
                            <label class="mpSortLabelText" text={trackSortLabel(sort)} verticalAlignment="middle" />
                            <Icon class="mpSortLabelIcon" col={1} marginLeft={4} name="ph-caret-down" size={16} verticalAlignment="middle" />
                        </gridlayout>
                    </gridlayout>
                {/if}
            {/snippet}
            {#snippet template_track({ item })}
                {#if item.type === 'track'}
                    <TrackRow
                        handle={editing}
                        onLongPress={(event) => void openEntityMenu(event.object as never, item.track, menuContext(item.position))}
                        onMore={(event) => void openEntityMenu(event.object as never, item.track, menuContext(item.position))}
                        onTap={() => play(false, item.track)}
                        playing={isSameTrack(item.track, $playerState.track)}
                        segment={item.segment}
                        subtitle={item.availability.playable ? undefined : item.availability.message}
                        track={item.track}
                        unavailable={!item.availability.playable}
                        {...item.availability.playable ? {} : { ontap: () => openPlayFrom(item.track) }} />
                {/if}
            {/snippet}
        </CollectionView>
    </uirefreshlayout>
    {#if editing}
        <label class="mpSheetAction" horizontalAlignment="right" marginRight={8} marginTop={$heroBarHeight - 48} ontap={() => (editing = false)} padding="12 16" text="Done" verticalAlignment="top" />
    {/if}
    {#if error}
        <EmptyState action="Retry" icon="ph-warning-circle" onAction={load} text={error} title="Could not load this playlist" />
    {:else if !loaded}
        <Skeleton marginTop={420} rows={3} verticalAlignment="top" />
    {:else if !tracks.length && !editing}
        <EmptyState icon="ph-music-notes-simple" marginTop={540} text="Add songs from the menu of any song." title="No songs yet" verticalAlignment="top" />
    {:else if !shown.length && !editing}
        <EmptyState icon="ph-magnifying-glass" marginTop={640} text="Try other words." title="Nothing matches the filter" verticalAlignment="top" />
    {/if}
    <gridlayout paddingBottom={$pageBottom?.miniPlayer ?? 0} verticalAlignment="bottom"><MiniPlayer /></gridlayout>
</AppScreen>
