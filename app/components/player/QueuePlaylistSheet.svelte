<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { onMount } from 'svelte';
    import { type AddTarget, addTargets } from '~/core/library/availability';
    import type { Track } from '~/core/model/types';
    import { hub } from '~/services/app';
    import { addQueueMessage, addQueueToPlaylist, playlists, writableTidalPlaylists } from '~/services/library';
    import { windowInset } from '~/variables';
    import Icon from '../common/Icon.svelte';
    import { stableId } from '../common/listKeys';
    import SourceBadge from '../common/SourceBadge.svelte';
    import { textPrompt } from '../common/textPrompt';
    import { showToast } from '../common/toast';
    import PlaylistCollage from '../detail/PlaylistCollage.svelte';

    const { tracks }: { tracks: Track[] } = $props();
    let targets = $state.raw<AddTarget[]>([]);
    let busy = false;

    async function load() {
        const local = (await playlists.list()).map((playlist) => ({ playlist, contains: false }));
        targets = addTargets(local, []);
        // the playlists the user created at Tidal arrive later; the others cannot be written
        const remote = await hub.accountPlaylists().catch(() => []);
        const owned = await writableTidalPlaylists().catch(() => []);
        const writable = new Map(owned.map(({ playlist, contains }): [string, boolean] => [`tidal:${playlist.refs[0].id}`, contains]));
        targets = addTargets(local, remote, { writable }).filter((target) => !target.readOnly);
    }

    onMount(() => void load());

    async function addTo(name: string, target: { kind: 'local' | 'tidal'; id: string }) {
        try {
            void showToast(addQueueMessage(await addQueueToPlaylist(tracks, target), name));
            closeBottomSheet();
        } catch (error) {
            console.error('add queue to playlist', error);
            void showToast(`Could not add to ${name}`);
        }
    }

    async function tap(target: AddTarget) {
        if (busy) {
            return;
        }
        busy = true;
        try {
            await addTo(target.name, target.origin === 'local' ? { kind: 'local', id: target.id } : { kind: 'tidal', id: target.id.slice(target.origin.length + 1) });
        } finally {
            busy = false;
        }
    }

    async function create() {
        const name = await textPrompt({ title: 'New playlist', label: 'Playlist name', action: 'Create' });
        if (!name || busy) {
            return;
        }
        busy = true;
        try {
            const playlist = await playlists.create({ name });
            await addTo(name, { kind: 'local', id: playlist.id });
        } finally {
            busy = false;
        }
    }
</script>

<gesturerootview>
    <gridlayout class="mpSheet" padding={`8 16 ${$windowInset.bottom}`} rows="auto,auto,*">
        <gridlayout columns="*,auto" height={48} marginTop={8}>
            <label class="mpSheetTitle" text="Add queue to playlist" verticalAlignment="middle" />
            <label class="mpSheetAction" accessibilityLabel="Done" col={1} ontap={() => closeBottomSheet()} padding="12" text="Done" verticalAlignment="middle" />
        </gridlayout>
        <gridlayout class="mpSheetRow" columns="auto,*" marginTop={8} ontap={create} row={1}>
            <gridlayout class="mpPlusCircle" height={44} width={44}>
                <Icon horizontalAlignment="center" name="ph-plus" size={24} verticalAlignment="middle" />
            </gridlayout>
            <label class="mpSheetAction" col={1} marginLeft={12} text="New playlist" verticalAlignment="middle" />
        </gridlayout>
        <CollectionView items={targets} itemIdGenerator={(item) => stableId(`target:${item.id}`)} row={2}>
            {#snippet children({ item })}
                <gridlayout class="mpSheetRow" accessibilityLabel={`${item.name}, ${item.trackCount} songs`} accessible={true} columns="auto,*" ontap={() => tap(item)}>
                    <PlaylistCollage covers={item.cover} size={44} radius={0.14} verticalAlignment="middle" />
                    <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                        <label class="mpSheetRowTitle" lineBreak="end" maxLines={1} text={item.name} />
                        <stacklayout orientation="horizontal">
                            {#if item.origin !== 'local'}
                                <SourceBadge marginRight={6} size={15} source={item.origin} />
                            {/if}
                            <label class="mpSheetRowSub" lineBreak="end" maxLines={1} text={`${item.trackCount} songs`} />
                        </stacklayout>
                    </stacklayout>
                </gridlayout>
            {/snippet}
        </CollectionView>
    </gridlayout>
</gesturerootview>
