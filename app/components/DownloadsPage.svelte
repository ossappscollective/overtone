<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { showMenu } from '@nativescript-community/ui-menu';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { DownloadItem } from '~/core/download/DownloadManager';
    import { confirm } from '@nativescript-community/ui-dialogs';
    import type { OfflinePlaylist } from '~/core/download/offlinePlaylists';
    import { staleDownloads } from '~/core/download/stale';
    import { CODEC_FAMILY_LABEL, type StorageSlice, codecLabel, formatBytes, groupDownloads, percentText, redownloadText, storageBreakdown, storageSummary, syncedText } from '~/core/download/view';
    import { TRACK_SORTS, type TrackSort, queryTracks, trackSortLabel } from '~/core/library/query';
    import { SOURCE_NAMES, optionOf } from '~/core/settings/audio';
    import { downloads, playTracks } from '~/services/app';
    import { downloadTidalTier, downloadYoutubeTier, downloadsPaused } from '~/services/download/downloadSettings';
    import { freeStorageBytes } from '~/services/download/files';
    import { offlinePlaylists, stopKeepingPlaylistOffline, syncOfflinePlaylists } from '~/services/download/offlinePlaylists';
    import { cappedTier } from '~/services/tidal/tidalSettings';
    import AppScreen from './common/AppScreen.svelte';
    import Artwork from './common/Artwork.svelte';
    import EmptyState from './common/EmptyState.svelte';
    import FindField from './detail/FindField.svelte';
    import Icon from './common/Icon.svelte';
    import { stableId } from './common/listKeys';
    import { pageBottom } from './common/pageInsets';
    import QualityPill from './common/QualityPill.svelte';
    import { type Segment, segmentClass, segmentOf } from './common/segment';
    import { showToast } from './common/toast';
    import ProgressLine from './library/ProgressLine.svelte';
    import { pickOption } from './settings/pickOption';
    import { ARTWORK_RADIUS } from '~/utils/platform';

    type Row =
        | { type: 'storage'; key: string }
        | { type: 'head'; key: string; title: string; action?: { text: string; onTap: () => void } }
        | { type: 'find'; key: string }
        | { type: 'nomatch'; key: string }
        | { type: 'kept'; key: string; playlist: OfflinePlaylist; segment: Segment }
        | { type: 'active'; key: string; item: DownloadItem; segment: Segment }
        | { type: 'done'; key: string; item: DownloadItem; segment: Segment };

    let items = $state.raw<DownloadItem[]>([]);
    let freeBytes = $state(0);
    let kept = $state.raw<OfflinePlaylist[]>([]);
    let sort = $state<TrackSort>('added');
    // what the filter field holds: typed here, not kept between visits
    let findText = $state('');
    let refreshing = $state(false);
    const stale = $derived(staleDownloads(items, (source) => (source === 'tidal' ? cappedTier($downloadTidalTier) : $downloadYoutubeTier)));
    const sections = $derived(groupDownloads(items));
    const storage = $derived(storageBreakdown(items));
    const waiting = $derived([...sections.downloading, ...sections.queued, ...sections.failed]);
    // the manager lists downloads in the order they were made
    const addedIndex = $derived(new Map(items.map((item, index) => [item.key, index])));
    const completed = $derived(queryTracks(sections.completed, { sort, text: findText }, (item) => ({ track: item.track, addedAt: addedIndex.get(item.key) })));
    const completedTracks = $derived(completed.map((item) => item.track));
    const SORTS: readonly TrackSort[] = ['added', 'title', 'artist', 'album'];

    const rows = $derived.by<Row[]>(() => {
        const list: Row[] = [{ type: 'storage', key: 'storage' }];
        if (stale.length) {
            list.push({ type: 'head', key: 'head:stale', title: redownloadText(stale.length), action: { text: 'Re-download', onTap: () => void redownloadStale() } });
        }
        if (kept.length) {
            list.push({ type: 'head', key: 'head:kept', title: `Playlists kept offline · ${kept.length}`, action: { text: 'Sync now', onTap: () => void syncKept() } });
            kept.forEach((playlist, index) => list.push({ type: 'kept', key: `kept:${playlist.key}`, playlist, segment: segmentOf(index, kept.length) }));
        }
        if (waiting.length) {
            list.push({ type: 'head', key: 'head:active', title: `Downloading · ${waiting.length}`, action: { text: $downloadsPaused ? 'Resume all' : 'Pause all', onTap: () => downloadsPaused.update((paused) => !paused) } });
            waiting.forEach((item, index) => list.push({ type: 'active', key: `active:${item.key}`, item, segment: segmentOf(index, waiting.length) }));
        }
        if (sections.completed.length) {
            list.push({ type: 'head', key: 'head:done', title: 'Completed', action: { text: trackSortLabel(sort), onTap: () => void pickSort() } });
            list.push({ type: 'find', key: 'find' });
            if (!completed.length) {
                list.push({ type: 'nomatch', key: 'nomatch' });
            }
            completed.forEach((item, index) => list.push({ type: 'done', key: `done:${item.key}`, item, segment: segmentOf(index, completed.length) }));
        }
        return list;
    });

    const tierLabel = (item: DownloadItem) => (item.quality ? (codecLabel(item.quality) ?? '') : optionOf(item.source, item.source === 'tidal' ? $downloadTidalTier : $downloadYoutubeTier).detail);
    const subtitleOf = (item: DownloadItem) => {
        if (item.status === 'failed') {
            return `${SOURCE_NAMES[item.source]} · ${tierLabel(item)} · Failed`;
        }
        return [item.track.album?.title, tierLabel(item)].filter(Boolean).join(' · ');
    };

    async function openMenu(view: unknown, item: DownloadItem) {
        const done = item.status === 'done';
        const chosen = await showMenu({ anchor: view as never, items: [{ id: 'remove', title: done ? 'Remove download' : 'Cancel download', destructive: true }] });
        if (chosen?.id === 'remove') {
            await (done ? downloads.remove(item.key) : Promise.resolve(downloads.cancel(item.key)));
            await showToast(done ? 'Download removed' : 'Download cancelled');
        }
    }

    async function retryOrOpen(item: DownloadItem) {
        if (item.status === 'failed') {
            downloads.retry(item.key);
        }
    }

    async function pickSort() {
        const next = await pickOption('Sort by', TRACK_SORTS.filter((entry) => SORTS.includes(entry.id)).map((entry) => ({ value: entry.id, label: entry.label })), sort);
        if (next) {
            sort = next;
        }
    }

    async function refresh() {
        refreshing = true;
        try {
            if (kept.length) {
                await syncOfflinePlaylists(true);
            }
            await loadKept();
            items = downloads.list();
            freeBytes = freeStorageBytes();
        } catch (caught) {
            console.error('refresh downloads', caught);
            void showToast('Could not refresh');
        } finally {
            refreshing = false;
        }
    }

    async function loadKept() {
        kept = await offlinePlaylists.list();
    }

    async function redownloadStale() {
        const count = stale.length;
        if (await confirm({ title: `Download ${count} ${count === 1 ? 'song' : 'songs'} again?`, message: 'Their files are replaced by the quality you download at now. A song Tidal only has in a lower quality comes back the same.', okButtonText: 'Re-download', cancelButtonText: 'Cancel' })) {
            await downloads.redownload(stale.map((item) => item.key));
            await showToast(`Downloading ${count} ${count === 1 ? 'song' : 'songs'} again`);
        }
    }

    async function syncKept() {
        const changed = await syncOfflinePlaylists(true);
        await loadKept();
        await showToast(changed ? `${changed} ${changed === 1 ? 'playlist' : 'playlists'} updated` : 'Nothing to sync');
    }

    async function stopKept(playlist: OfflinePlaylist) {
        const removed = await stopKeepingPlaylistOffline(playlist.remoteId);
        await loadKept();
        await showToast(removed ? `Stopped. ${removed} ${removed === 1 ? 'song' : 'songs'} removed` : 'Stopped keeping it offline');
    }

    onMount(() => {
        void loadKept();
        return downloads.subscribe((list) => {
            items = [...list];
            freeBytes = freeStorageBytes();
        });
    });

    // not `common/safeArea`: it imports services/app, and this page is part of an import cycle with it
    const drawUnderPadding = (event: { object?: unknown }) => (event.object as { nativeViewProtected?: { setClipToPadding?(value: boolean): void } }).nativeViewProtected?.setClipToPadding?.(false);
    const selectTemplate = (row: Row) => row.type;
    const SLICE_CLASS = { flac: 'mpStorageFlac', opus: 'mpStorageOpus', aac: 'mpStorageAac' } as const;
    const visibleSlices = (slices: StorageSlice[]) => slices.filter((slice) => slice.bytes > 0);
    const columnsOf = (slices: StorageSlice[]) => visibleSlices(slices).map((slice) => `${Math.max(1, Math.round(slice.fraction * 1000))}*`).join(',') || '*';
</script>

<AppScreen bottom={false} large={true} onBack={() => goBack()} miniPlayer={true} title="Downloads">
    <uirefreshlayout {refreshing} onrefresh={refresh}>
        <CollectionView clipChildren={false} items={rows} itemIdGenerator={(item) => stableId(item.key)} itemTemplateSelector={selectTemplate} onloaded={drawUnderPadding} paddingBottom={$pageBottom.list}>
            {#snippet template_storage({ item })}
                {#if item.type === 'storage'}
                    <stacklayout class="mpStorageCard" accessibilityLabel={`${formatBytes(storage.totalBytes)} used, ${formatBytes(freeBytes)} free`} accessible={true}>
                        <gridlayout rows="auto" columns="*,auto">
                            <stacklayout>
                                <label class="mpStorageTotal" text={formatBytes(storage.totalBytes)} />
                                <label class="mpStorageLegend" text={storageSummary(items)} />
                            </stacklayout>
                            <label class="mpStorageFree" col={1} text={`${formatBytes(freeBytes)} free`} verticalAlignment="bottom" />
                        </gridlayout>
                        <gridlayout rows="auto" class="mpStorageBar" columns={columnsOf(storage.slices)} height={6} marginTop={10}>
                            {#each visibleSlices(storage.slices) as slice, index (slice.family)}
                                <stacklayout class={SLICE_CLASS[slice.family]} col={index} />
                            {/each}
                        </gridlayout>
                        <stacklayout marginTop={10} orientation="horizontal">
                            {#each storage.slices as slice (slice.family)}
                                <label class="mpStorageLegend" marginRight={16} text={`${CODEC_FAMILY_LABEL[slice.family]} ${formatBytes(slice.bytes)}`} />
                            {/each}
                        </stacklayout>
                    </stacklayout>
                {/if}
            {/snippet}
            {#snippet template_head({ item })}
                {#if item.type === 'head'}
                    <gridlayout rows="auto" class="mpSectionHead" columns="*,auto">
                        <label class="mpSectionTitle" text={item.title} verticalAlignment="middle" />
                        {#if item.action}
                            <label class="mpSectionAction" accessibilityLabel={item.action.text} col={1} ontap={item.action.onTap} text={item.action.text} verticalAlignment="middle" />
                        {/if}
                    </gridlayout>
                {/if}
            {/snippet}
            {#snippet template_find({ item })}
                {#if item.type === 'find'}
                    <FindField hint="Filter downloads" onChange={(text) => (findText = text)} text={findText} />
                {/if}
            {/snippet}
            {#snippet template_nomatch({ item })}
                {#if item.type === 'nomatch'}
                    <label class="mpDetailNote" horizontalAlignment="center" margin="24 0" text="Nothing matches the filter." />
                {/if}
            {/snippet}
            {#snippet template_kept({ item })}
                {#if item.type === 'kept'}
                    {@const playlist = item.playlist}
                    <gridlayout rows="auto" class={`mpTrackRow ${segmentClass(item.segment)}`} columns="*,auto" onlongPress={() => stopKept(playlist)}>
                        <stacklayout verticalAlignment="middle">
                            <label class="mpTrackTitle" lineBreak="end" maxLines={1} text={playlist.title} />
                            <label class="mpTrackSub" lineBreak="end" maxLines={1} text={syncedText(playlist.syncedAt, Date.now())} />
                        </stacklayout>
                        <label class="mpSectionAction" accessibilityLabel={`Stop keeping ${playlist.title} offline`} col={1} marginLeft={12} ontap={() => stopKept(playlist)} text="Stop" verticalAlignment="middle" />
                    </gridlayout>
                {/if}
            {/snippet}
            {#snippet template_active({ item })}
                {#if item.type === 'active'}
                    {@const download = item.item}
                    <gridlayout rows="auto" class={`mpTrackRow ${segmentClass(item.segment)}`} columns="auto,*,auto" onlongPress={(event) => openMenu(event.object, download)}>
                        <Artwork artwork={download.track.artwork} radius={ARTWORK_RADIUS.track} size={48} />
                        <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                            <label class="mpTrackTitle" lineBreak="end" maxLines={1} text={download.track.title} />
                            <label class={download.status === 'failed' ? 'mpTrackSub mpDanger' : 'mpTrackSub'} lineBreak="end" maxLines={1} text={subtitleOf(download)} />
                            {#if download.status === 'running'}
                                <ProgressLine marginTop={6} value={download.progress} />
                            {/if}
                        </stacklayout>
                        {#if download.status === 'failed'}
                            <label class="mpSectionAction" accessibilityLabel="Retry" col={2} marginLeft={12} ontap={() => retryOrOpen(download)} text="Retry" verticalAlignment="middle" />
                        {:else}
                            <label class="mpDownloadState" col={2} marginLeft={12} text={download.status === 'running' ? percentText(download.progress) : 'Queued'} verticalAlignment="middle" />
                        {/if}
                    </gridlayout>
                {/if}
            {/snippet}
            {#snippet template_done({ item })}
                {#if item.type === 'done'}
                    {@const download = item.item}
                    <gridlayout rows="auto" class={`mpTrackRow ${segmentClass(item.segment)}`} columns="auto,*,auto,auto" onlongPress={(event) => openMenu(event.object, download)} ontap={() => playTracks(completedTracks, Math.max(0, completedTracks.indexOf(download.track)))}>
                        <Artwork artwork={download.track.artwork} radius={ARTWORK_RADIUS.track} size={48} />
                        <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                            <label class="mpTrackTitle" lineBreak="end" maxLines={1} text={download.track.title} />
                            <stacklayout orientation="horizontal">
                                {#if download.quality}
                                    <QualityPill marginRight={6} text={codecLabel(download.quality) ?? ''} />
                                {/if}
                                <label class="mpTrackSub" text={formatBytes(download.bytes)} verticalAlignment="middle" />
                            </stacklayout>
                        </stacklayout>
                        <Icon class="mpDownloadDone" col={2} marginLeft={8} name="ph-check-circle" size={22} verticalAlignment="middle" />
                        <Icon accessibilityLabel="More" class="mpTrackMore" col={3} decorative={false} marginLeft={6} name="ph-dots-three-vertical" ontap={(event) => openMenu(event.object, download)} size={20} verticalAlignment="middle" />
                    </gridlayout>
                {/if}
            {/snippet}
        </CollectionView>
    </uirefreshlayout>
    {#if !items.length}
        <EmptyState icon="ph-cloud-arrow-down" marginTop={200} text="Long press a track, album or playlist to download it." title="Nothing downloaded yet" verticalAlignment="top" />
    {/if}
</AppScreen>
