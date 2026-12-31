<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { onMount } from 'svelte';
    import { type AddTarget, addTargets } from '~/core/library/availability';
    import { countText } from '~/core/library/libraryView';
    import type { Track, Video } from '~/core/model/types';
    import { hub } from '~/services/app';
    import { addToTidalPlaylist, playlists, removeFromTidalPlaylist, writableTidalPlaylists } from '~/services/library';
    import { windowInset } from '~/variables';
    import Artwork from '../common/Artwork.svelte';
    import Icon from '../common/Icon.svelte';
    import { stableId } from '../common/listKeys';
    import SourceBadge from '../common/SourceBadge.svelte';
    import { textPrompt } from '../common/textPrompt';
    import { showToast } from '../common/toast';
    import PlaylistCollage from '../detail/PlaylistCollage.svelte';
    import { positionsOf, splitForTidal, videoTargets } from './addToPlaylist';
    import { ARTWORK_RADIUS } from '~/utils/platform';

    const { tracks, video }: { tracks: Track[]; video?: Video } = $props();
    const first = $derived(tracks[0]);
    const shown = $derived(video ?? first);
    let targets = $state.raw<AddTarget[]>([]);
    let busy = false;

    const shownTargets = (list: AddTarget[]) => (video ? videoTargets(list) : list);

    async function load() {
        const local = first && tracks.length === 1 ? await playlists.listFor(first) : (await playlists.list()).map((playlist) => ({ playlist, contains: false }));
        targets = shownTargets(addTargets(local, []));
        // the playlists of Tidal / YouTube arrive later; only the ones the user created at Tidal can be written, the others are listed disabled
        const remote = await hub.accountPlaylists().catch(() => []);
        const owned = await writableTidalPlaylists(tracks.length === 1 ? first : undefined).catch(() => []);
        targets = shownTargets(addTargets(local, remote, { writable: new Map(owned.map(({ playlist, contains }): [string, boolean] => [`tidal:${playlist.refs[0].id}`, contains])) }));
    }

    async function tapRemote(target: AddTarget) {
        const id = target.id.slice(target.origin.length + 1);
        try {
            if (target.contains && tracks.length === 1) {
                await removeFromTidalPlaylist(id, first);
                void showToast(`Removed from ${target.name}`);
            } else {
                const { addable, skipped } = video ? splitForTidal([video]) : target.origin === 'tidal' ? splitForTidal(tracks) : { addable: tracks, skipped: 0 };
                if (!addable.length) {
                    void showToast(video ? 'This video is not on Tidal' : tracks.length > 1 ? 'None of these songs are on Tidal' : 'This song is not on Tidal');
                    return;
                }
                await addToTidalPlaylist(id, addable);
                void showToast(skipped ? `Added ${addable.length} to ${target.name}, ${skipped} not on Tidal` : `Added to ${target.name}`);
            }
        } catch (error) {
            console.error('tidal playlist write failed', error);
            // Tidal refuses a duplicate; a video is not found by the "contains" check, so its second tap lands here
            const duplicate = error instanceof Error && /already exists/i.test(error.message);
            void showToast(duplicate ? `Already in ${target.name}` : target.contains ? `Could not remove from ${target.name}` : `Could not add to ${target.name}`);
        }
        await load();
    }

    onMount(() => void load());

    async function add(target: AddTarget) {
        const before = (await playlists.entries(target.id)).length;
        const { added } = await playlists.add(target.id, tracks);
        await load();
        if (!added.length) {
            void showToast(`Already in ${target.name}`);
            return;
        }
        void showToast(`Added to ${target.name}`, { action: 'Undo', onAction: () => void undoAdd(target, before, added.length) });
    }

    async function undoAdd(target: AddTarget, before: number, count: number) {
        await playlists.remove(target.id, Array.from({ length: count }, (_, offset) => before + offset));
        await load();
    }

    async function remove(target: AddTarget) {
        const positions = positionsOf(await playlists.entries(target.id), first);
        await playlists.remove(target.id, positions);
        await load();
        void showToast(`Removed from ${target.name}`, { action: 'Undo', onAction: () => void playlists.add(target.id, tracks, { allowDuplicates: true }).then(load) });
    }

    async function tap(target: AddTarget) {
        if (busy || target.readOnly) {
            return;
        }
        busy = true;
        try {
            await (target.origin !== 'local' ? tapRemote(target) : target.contains && tracks.length === 1 ? remove(target) : add(target));
        } finally {
            busy = false;
        }
    }

    async function create() {
        const name = await textPrompt({ title: 'New playlist', label: 'Playlist name', action: 'Create' });
        if (!name) {
            return;
        }
        const playlist = await playlists.create({ name });
        const { added } = await playlists.add(playlist.id, tracks);
        await load();
        void showToast(added.length ? `Added to ${name}` : `Created ${name}`);
    }

    const sub = (target: AddTarget) => [countText(target.trackCount, 'song'), target.contains ? 'already added' : ''].filter(Boolean).join(' · ');
</script>

<gesturerootview>
    <gridlayout class="mpSheet" padding={`8 16 ${$windowInset.bottom}`} rows="auto,auto,auto,*">
        <gridlayout columns="*,auto" height={48} marginTop={8}>
            <label class="mpSheetTitle" text="Add to playlist" verticalAlignment="middle" />
            <label class="mpSheetAction" accessibilityLabel="Done" col={1} ontap={() => closeBottomSheet()} padding="12" text="Done" verticalAlignment="middle" />
        </gridlayout>
        {#if shown}
            <gridlayout class="mpSheetStrip" columns="auto,*" marginTop={4} padding="8 12" row={1}>
                <Artwork artwork={shown.artwork} radius={ARTWORK_RADIUS.track} size={40} verticalAlignment="middle" />
                <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                    <label class="mpSheetRowTitle" lineBreak="end" maxLines={1} text={tracks.length > 1 ? `${tracks.length} songs` : shown.title} />
                    <label class="mpSheetRowSub" lineBreak="end" maxLines={1} text={[shown.artists.map((artist) => artist.name).join(', '), tracks.length === 1 ? first.album?.title : ''].filter(Boolean).join(' · ')} />
                </stacklayout>
            </gridlayout>
        {/if}
        <gridlayout class="mpSheetRow" columns="auto,*" marginTop={8} ontap={create} row={2}>
            <gridlayout class="mpPlusCircle" height={44} width={44}>
                <Icon horizontalAlignment="center" name="ph-plus" size={24} verticalAlignment="middle" />
            </gridlayout>
            <label class="mpSheetAction" col={1} marginLeft={12} text="New playlist" verticalAlignment="middle" />
        </gridlayout>
        <CollectionView items={targets} itemIdGenerator={(item) => stableId(`target:${item.id}`)} row={3}>
            {#snippet children({ item })}
                <gridlayout class="mpSheetRow" accessibilityLabel={`${item.name}, ${sub(item)}`} accessible={true} columns="auto,*,auto" opacity={item.readOnly ? 0.45 : 1} ontap={() => tap(item)}>
                    <PlaylistCollage covers={item.cover} size={44} radius={0.14} verticalAlignment="middle" />
                    <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                        <label class="mpSheetRowTitle" lineBreak="end" maxLines={1} text={item.name} />
                        <stacklayout orientation="horizontal">
                            {#if item.origin !== 'local'}
                                <SourceBadge marginRight={6} size={15} source={item.origin} />
                            {/if}
                            <label class="mpSheetRowSub" lineBreak="end" maxLines={1} text={item.readOnly ? (item.disabledReason ?? '') : sub(item)} />
                        </stacklayout>
                    </stacklayout>
                    {#if !item.readOnly}
                        <gridlayout class={item.contains ? 'mpAddedCircle' : 'mpAddCircle'} col={2} height={30} verticalAlignment="middle" width={30}>
                            <Icon horizontalAlignment="center" name={item.contains ? 'ph-check' : 'ph-plus'} size={18} verticalAlignment="middle" />
                        </gridlayout>
                    {/if}
                </gridlayout>
            {/snippet}
        </CollectionView>
    </gridlayout>
</gesturerootview>
