<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import type { NativeViewElementNode } from '@nativescript-community/svelte-native/dom';
    import type { CollectionView as CollectionViewNative, CollectionViewReorderEventData } from '@nativescript-community/ui-collectionview';
    import { action, confirm } from '@nativescript-community/ui-dialogs';
    import { navigate } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import { formatBytes } from '~/core/download/view';
    import type { SourceId } from '~/core/model/types';
    import { optionOf } from '~/core/settings/audio';
    import { sourceDrag, sourceStatus } from '~/core/settings/sources';
    import type { ExistingFilePolicy } from '~/core/download/DownloadManager';
    import { NAMING_LAYOUTS, previewOf } from '~/core/download/naming';
    import { downloads } from '~/services/app';
    import { canMoveDownloads, downloadFolderLabel, downloadFreeBytes, pickDownloadFolder, setDownloadFolder } from '~/services/download/downloadFolder';
    import { downloadNaming, downloadOnExisting, downloadRoot, downloadTidalTier, downloadWifiOnly, downloadWriteCover, downloadYoutubeTier } from '~/services/download/downloadSettings';
    import { moveSource, setSourceEnabled, syncTidalNow } from '~/services/library';
    import { addLocalFolder, audioPermission, folderLabel, localFolders, refreshAudioPermission, removeLocalFolder, requestAudioPermission, scanLocalLibrary, scanState } from '~/services/local/scan';
    import { localStore } from '~/services/local/store';
    import { listenBrainzEnabled, listenBrainzUser, scrobbleStatus } from '~/services/scrobble';
    import { disabledSources, offlineFirst, sourceOrder, streamQuality } from '~/services/settings';
    import { loginWithFeedback, logoutWithFeedback, tidalLoginBusy, tidalSession } from '~/services/tidal/TidalLoginService';
    import { windowInset } from '~/variables';
    import Button from './common/Button.svelte';
    import Icon from './common/Icon.svelte';
    import IconButton from './common/IconButton.svelte';
    import LargeHeader from './common/LargeHeader.svelte';
    import ListRow from './common/ListRow.svelte';
    import { drawUnderPadding } from './common/safeArea';
    import { type Segment, segmentOf } from './common/segment';
    import SectionHeader from './common/SectionHeader.svelte';
    import ShapedIcon from './common/ShapedIcon.svelte';
    import SwitchRow from './common/SwitchRow.svelte';
    import { stableId } from './common/listKeys';
    import { showToast } from './common/toast';
    import SourceRow from './settings/SourceRow.svelte';
    import { pickOption } from './settings/pickOption';
    import { pickQuality } from './settings/pickQuality';
    import { openWelcome } from './settings/welcome';

    interface RowAction {
        text?: string;
        icon?: string;
        label: string;
        onTap: () => void;
    }
    interface RowDef {
        type: 'row';
        key: string;
        title: string;
        icon?: string;
        subtitle?: string;
        value?: string;
        chevron?: boolean;
        danger?: boolean;
        onTap?: () => void;
        action?: RowAction;
    }
    interface SwitchDef {
        type: 'switch';
        key: string;
        title: string;
        subtitle?: string;
        icon: string;
        checked: boolean;
        onChange: (value: boolean) => void;
    }
    type Placed<Def> = Def & { segment: Segment };
    type Item =
        | { type: 'header'; key: string }
        | { type: 'account'; key: string }
        | { type: 'label'; key: string; title: string }
        | { type: 'source'; key: string; source: SourceId; index: number; segment: Segment }
        | { type: 'note'; key: string; text: string }
        | Placed<SwitchDef>
        | Placed<RowDef>;

    let localSongs = $state(0);
    let downloadedCount = $state(0);
    let downloadedBytes = $state(0);
    let freeBytes = $state(0);
    let listView = $state.raw<NativeViewElementNode<CollectionViewNative> | undefined>();

    void refreshAudioPermission();
    const refreshFree = () => (freeBytes = downloadFreeBytes());
    refreshFree();
    onMount(() =>
        downloads.subscribe((list) => {
            const done = list.filter((item) => item.status === 'done');
            downloadedCount = done.length;
            downloadedBytes = done.reduce((total, item) => total + item.bytes, 0);
        })
    );
    // the number of songs on the device changes with each scan
    $effect(() => {
        void [$scanState.status, $scanState.added, $scanState.removed];
        void localStore.count().then((count) => (localSongs = count));
    });

    const scanSummary = $derived(
        $scanState.status === 'scanning'
            ? `Scanning ${$scanState.label ?? ''}: ${$scanState.visited} files, ${$scanState.added + $scanState.updated} saved`
            : $scanState.status === 'done'
              ? `Done: ${$scanState.added} new, ${$scanState.updated} updated, ${$scanState.removed} removed`
              : ($scanState.error ?? '')
    );
    const permissionText = $derived($audioPermission === 'granted' ? 'Access to the music on this device is allowed' : $audioPermission === 'blocked' ? 'Access is blocked: allow it in the system settings' : 'Allow access to scan the music on this device');
    const streamingValue = $derived(`Wi-Fi: ${optionOf('tidal', $streamQuality.tidal.wifi).label} · Mobile: ${optionOf('tidal', $streamQuality.tidal.mobile).label}`);
    const enabledFirst = $derived($sourceOrder.find((source) => !$disabledSources.includes(source)));
    const tidalSignedIn = $derived($tidalSession.loggedIn);
    const namingSummary = $derived(`${NAMING_LAYOUTS.find((entry) => entry.value === $downloadNaming.layout)?.label}: ${previewOf($downloadNaming.templates[$downloadNaming.layout].single, 'flac') ?? ''}`);

    // a group of rows: Android draws it as tonal segments, so each row learns its place
    function group(defs: (RowDef | SwitchDef)[]): Item[] {
        return defs.map((def, index) => ({ ...def, segment: segmentOf(index, defs.length) }));
    }

    async function pickDownloadQuality(source: 'tidal' | 'youtube') {
        const tier = await pickQuality(source, 'Download quality', source === 'tidal' ? $downloadTidalTier : $downloadYoutubeTier);
        if (tier) {
            (source === 'tidal' ? downloadTidalTier : downloadYoutubeTier).set(tier);
        }
    }
    const EXISTING_OPTIONS: { value: ExistingFilePolicy; label: string; detail: string }[] = [
        { value: 'rename', label: 'Keep both', detail: 'The new file gets the id of its song in its name' },
        { value: 'overwrite', label: 'Replace', detail: 'The file that is there is replaced' },
        { value: 'skip', label: 'Skip', detail: 'Keep the file that is there and download nothing' }
    ];
    async function pickExisting() {
        const policy = await pickOption('If a file exists', EXISTING_OPTIONS, $downloadOnExisting);
        if (policy) {
            downloadOnExisting.set(policy);
        }
    }
    async function openFileNames() {
        const FileNamesPage = (await import('./settings/FileNamesPage.svelte')).default;
        navigate({ page: FileNamesPage });
    }
    async function chooseFolder() {
        const useApp = 'Use the app folder';
        const choose = 'Choose a folder';
        const choice = await action({ title: 'Download folder', message: downloadFolderLabel($downloadRoot), actions: $downloadRoot ? [choose, useApp] : [choose], cancelButtonText: 'Cancel' });
        const next = choice === choose ? await pickDownloadFolder() : choice === useApp ? undefined : null;
        if (next === null || next === $downloadRoot) {
            return;
        }
        let move = false;
        if (downloadedCount && canMoveDownloads()) {
            const answer = await action({ title: `Move ${downloadedCount} downloaded ${downloadedCount === 1 ? 'song' : 'songs'}?`, message: 'They are in the current folder.', actions: ['Move them', 'Leave them'], cancelButtonText: 'Cancel' });
            if (answer !== 'Move them' && answer !== 'Leave them') {
                return;
            }
            move = answer === 'Move them';
        }
        try {
            const result = await setDownloadFolder(next, move);
            await downloads.reloadPaths();
            void showToast(result ? (result.failed ? `Moved ${result.moved}, ${result.failed} could not be moved` : `Moved ${result.moved} ${result.moved === 1 ? 'song' : 'songs'}`) : 'Download folder changed');
        } catch (error) {
            console.error('download folder change failed', error);
            void showToast('Could not change the download folder');
        }
        refreshFree();
    }
    async function dropFolder(folder: string) {
        const label = folderLabel(folder);
        if (await confirm({ title: 'Remove from library?', message: `The songs of ${label} leave the library. The files stay on the device and the folder can be added again.`, okButtonText: 'Remove', cancelButtonText: 'Cancel' })) {
            await removeLocalFolder(folder);
        }
    }
    async function openAudio() {
        const AudioSettingsPage = (await import('./settings/AudioSettingsPage.svelte')).default;
        navigate({ page: AudioSettingsPage });
    }
    async function openScrobbling() {
        const ScrobblingPage = (await import('./settings/ScrobblingPage.svelte')).default;
        navigate({ page: ScrobblingPage });
    }
    async function openDownloads() {
        const DownloadsPage = (await import('./DownloadsPage.svelte')).default;
        navigate({ page: DownloadsPage });
    }
    const signIn = (source: SourceId) => source === 'tidal' && !tidalSignedIn && !$tidalLoginBusy && void loginWithFeedback();

    const rows = $derived.by<Item[]>(() => [
        { type: 'header', key: 'header' },
        { type: 'account', key: 'account' },
        { type: 'label', key: 'label:sources', title: 'Sources and order' },
        ...$sourceOrder.map((source, index): Item => ({ type: 'source', key: `source:${source}`, source, index, segment: segmentOf(index, $sourceOrder.length) })),
        { type: 'note', key: 'note:sources', text: 'Playback tries sources from top to bottom and moves on when a track is unavailable. Drag to reorder.' },
        ...group([{ type: 'switch', key: 'offlineFirst', icon: 'ph-cloud-check', title: 'Play offline copies first', subtitle: 'Use a downloaded or local file of the same song instead of streaming it', checked: $offlineFirst, onChange: (value) => offlineFirst.set(value) }]),
        { type: 'label', key: 'label:playback', title: 'Playback' },
        ...group([{ type: 'row', key: 'quality', icon: 'ph-waveform', title: 'Streaming quality', subtitle: streamingValue, chevron: true, onTap: openAudio }]),
        { type: 'label', key: 'label:downloads', title: 'Downloads' },
        ...group([
            { type: 'row', key: 'dl:tidal', icon: 'ph-download-simple', title: 'Tidal download quality', value: optionOf('tidal', $downloadTidalTier).label, chevron: true, onTap: () => pickDownloadQuality('tidal') },
            { type: 'row', key: 'dl:youtube', icon: 'ph-download-simple', title: 'YouTube Music download quality', value: optionOf('youtube', $downloadYoutubeTier).label, chevron: true, onTap: () => pickDownloadQuality('youtube') },
            { type: 'switch', key: 'dl:wifi', icon: 'ph-wifi-high', title: 'Download on Wi-Fi only', checked: $downloadWifiOnly, onChange: (value) => (downloadWifiOnly.set(value), downloads.kick()) },
            { type: 'row', key: 'dl:names', icon: 'ph-text-aa', title: 'File names', subtitle: namingSummary, chevron: true, onTap: openFileNames },
            { type: 'row', key: 'dl:folder', icon: 'ph-folder-simple', title: 'Download folder', subtitle: `${downloadFolderLabel($downloadRoot)}${freeBytes ? ` · ${formatBytes(freeBytes)} free` : ''}`, chevron: true, onTap: chooseFolder },
            { type: 'row', key: 'dl:existing', icon: 'ph-files', title: 'If a file exists', value: EXISTING_OPTIONS.find((option) => option.value === $downloadOnExisting)?.label, chevron: true, onTap: pickExisting },
            { type: 'switch', key: 'dl:cover', icon: 'ph-image', title: 'Save cover.jpg', subtitle: 'Next to the songs of each folder', checked: $downloadWriteCover, onChange: (value) => downloadWriteCover.set(value) },
            { type: 'row', key: 'dl:manage', icon: 'ph-check-circle', title: 'Manage downloads', subtitle: `${downloadedCount} ${downloadedCount === 1 ? 'song' : 'songs'} · ${formatBytes(downloadedBytes)}`, chevron: true, onTap: openDownloads },
            { type: 'row', key: 'dl:removeAll', icon: 'ph-trash', title: 'Remove all downloads', danger: downloadedCount > 0, onTap: downloadedCount ? () => void downloads.removeAll() : undefined }
        ]),
        { type: 'label', key: 'label:library', title: 'Library' },
        ...group([
            { type: 'row', key: 'lib:permission', icon: 'ph-folder-open', title: 'Music on this device', subtitle: permissionText, action: $audioPermission === 'granted' ? undefined : { text: 'Allow', label: 'Allow access', onTap: () => void requestAudioPermission() } },
            { type: 'row', key: 'lib:scan', icon: 'ph-arrows-clockwise', title: $scanState.status === 'scanning' ? 'Scanning…' : 'Rescan library', subtitle: scanSummary || undefined, onTap: () => $scanState.status !== 'scanning' && void scanLocalLibrary() },
            ...$localFolders.map((folder): RowDef => ({ type: 'row', key: `lib:folder:${folder}`, icon: 'ph-folder', title: folderLabel(folder), subtitle: 'Songs found in this folder', action: { icon: 'ph-x', label: 'Remove folder from library', onTap: () => void dropFolder(folder) } })),
            { type: 'row', key: 'lib:add', icon: 'ph-folder-plus', title: 'Add a music folder', onTap: () => void addLocalFolder() }
        ]),
        { type: 'label', key: 'label:accounts', title: 'Accounts' },
        ...group([
            tidalSignedIn
                ? { type: 'row', key: 'acc:tidal', icon: 'ph-user', title: 'Tidal', subtitle: `Signed in${$tidalSession.countryCode ? ` · ${$tidalSession.countryCode}` : ''}`, action: { text: 'Sign out', label: 'Sign out of Tidal', onTap: () => void logoutWithFeedback() } }
                : { type: 'row', key: 'acc:tidal', icon: 'ph-user', title: 'Tidal', subtitle: 'Not signed in', action: { text: 'Sign in', label: 'Sign in to Tidal', onTap: () => !$tidalLoginBusy && void loginWithFeedback() } },
            ...(tidalSignedIn ? [{ type: 'row' as const, key: 'acc:sync', icon: 'ph-arrows-clockwise', title: 'Sync favourites now', subtitle: 'Likes are mirrored to Tidal; this also imports yours', onTap: () => void syncTidalNow().then((message) => showToast(message)) }] : []),
            ...(__ANDROID__ && !tidalSignedIn ? [{ type: 'row' as const, key: 'acc:browser', icon: 'ph-globe', title: 'Sign in with the browser', subtitle: 'If the sign in above fails', onTap: () => !$tidalLoginBusy && void loginWithFeedback('browser') }] : [])
        ]),
        { type: 'label', key: 'label:scrobbling', title: 'Scrobbling' },
        ...group([{ type: 'row', key: 'scrobbling', icon: 'ph-broadcast', title: 'ListenBrainz', subtitle: $listenBrainzUser ? `${$listenBrainzEnabled ? 'On' : 'Off'} · ${$listenBrainzUser}${$scrobbleStatus.pending ? ` · ${$scrobbleStatus.pending} waiting` : ''}` : 'Submit what you play', chevron: true, onTap: openScrobbling }]),
        { type: 'label', key: 'label:about', title: 'About' },
        ...group([{ type: 'row', key: 'about:version', icon: 'ph-info', title: 'Version', value: __APP_VERSION__ }])
    ]);
    const firstSource = $derived(rows.findIndex((row) => row.type === 'source'));

    function onReorderStarting(event: CollectionViewReorderEventData) {
        event.returnValue = rows[event.index ?? -1]?.type === 'source';
    }
    function onReorderCheck(event: CollectionViewReorderEventData) {
        event.returnValue = !!sourceDrag(firstSource, $sourceOrder.length, event.index ?? -1, event.data?.targetIndex ?? -1);
    }
    function onReordered(event: CollectionViewReorderEventData) {
        const drag = sourceDrag(firstSource, $sourceOrder.length, event.index ?? -1, event.data?.targetIndex ?? -1);
        if (drag) {
            moveSource(drag.from, drag.to);
        }
    }
    const selectTemplate = (item: Item) => item.type;
    const grab = (item: Item) => listView?.nativeView?.startDragging(rows.indexOf(item));
</script>

<CollectionView
    bind:element={listView}
    items={rows}
    itemIdGenerator={(item) => stableId(item.key)}
    itemTemplateSelector={selectTemplate}
    onitemReorderCheck={onReorderCheck}
    onitemReorderStarting={onReorderStarting}
    onitemReordered={onReordered}
    onloaded={drawUnderPadding}
    paddingBottom={$windowInset.bottom}
    reorderEnabled={true}
    reorderLongPressEnabled={true}>
    {#snippet template_header({ item })}
        {#if item.type === 'header'}
            <LargeHeader title="Settings" />
        {/if}
    {/snippet}
    {#snippet template_account({ item })}
        {#if item.type === 'account'}
            <gridlayout rows="auto" class="mpCard mpAccountCard" accessibilityLabel={tidalSignedIn ? 'Account, Tidal, signed in' : 'Account, sign in'} accessible={true} columns="auto,*,auto" ontap={openWelcome}>
                <gridlayout class="mpShaped mpShapedStrong mpAvatar" height={56} width={56}>
                    <label class="mpAvatarLetter" horizontalAlignment="center" text={tidalSignedIn ? 'T' : '?'} verticalAlignment="middle" />
                </gridlayout>
                <stacklayout col={1} marginLeft={16} verticalAlignment="middle">
                    <label class="mpHead mpAccountName" lineBreak="end" maxLines={1} text={tidalSignedIn ? 'Tidal' : 'Sign in'} />
                    <label class="mpRowSubtitle" lineBreak="end" maxLines={1} text={tidalSignedIn ? `Signed in${$tidalSession.countryCode ? ` · ${$tidalSession.countryCode}` : ''}` : 'Tidal, YouTube Music, local files'} />
                </stacklayout>
                <Icon class="mpRowChevron" col={2} name="ph-caret-right" size={20} />
            </gridlayout>
        {/if}
    {/snippet}
    {#snippet template_label({ item })}
        {#if item.type === 'label'}
            <SectionHeader title={item.title} variant="label" />
        {/if}
    {/snippet}
    {#snippet template_source({ item })}
        {#if item.type === 'source'}
            {@const source = item.source}
            <SourceRow
                enabled={!$disabledSources.includes(source)}
                onGrab={() => grab(item)}
                onTap={() => signIn(source)}
                onToggle={(enabled) => setSourceEnabled(source, enabled)}
                position={item.index + 1}
                segment={item.segment}
                {source}
                status={sourceStatus(source, { localSongs, tidalSignedIn, firstEnabled: enabledFirst })} />
        {/if}
    {/snippet}
    {#snippet template_note({ item })}
        {#if item.type === 'note'}
            <label class="mpNote" text={item.text} textWrap={true} />
        {/if}
    {/snippet}
    {#snippet template_switch({ item })}
        {#if item.type === 'switch'}
            <SwitchRow checked={item.checked} icon={item.icon} onChange={item.onChange} segment={item.segment} subtitle={item.subtitle} title={item.title} />
        {/if}
    {/snippet}
    {#snippet template_row({ item })}
        {#if item.type === 'row'}
            <ListRow chevron={item.chevron} danger={item.danger} icon={item.icon} onTap={item.onTap} segment={item.segment} subtitle={item.subtitle} title={item.title} value={item.value}>
                {#snippet trailing()}
                    {#if item.action?.text}
                        <Button compact={true} onTap={item.action.onTap} text={item.action.text} variant="outlined" />
                    {:else if item.action?.icon}
                        <IconButton icon={item.action.icon} label={item.action.label} onTap={item.action.onTap} />
                    {:else if item.value}
                        <label class="mpRowValue" text={item.value} />
                    {/if}
                {/snippet}
            </ListRow>
        {/if}
    {/snippet}
</CollectionView>
