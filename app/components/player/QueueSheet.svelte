<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { CollectionView as NativeCollectionView, type CollectionViewReorderEventData } from '@nativescript-community/ui-collectionview';
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { AccessibilityRole, SwipeDirection, type SwipeGestureEventData } from '@nativescript/core';
    import { player, playerState } from '~/services/app';
    import { autoplay } from '~/services/tidal/tidalSettings';
    import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { windowInset } from '~/variables';
    
    import Icon from '../common/Icon.svelte';
    import { stableId } from '../common/listKeys';
    import TrackRow from '../common/TrackRow.svelte';
    import { type QueueRow, buildQueueRows, dropTarget } from './queueRows';

    const current = $derived($playerState);
    // the queue is edited in place and the player state is replaced at each edit: it is the signal to build the rows again
    const rows = $derived.by(() => {
        void current;
        const origin = current.context?.title ?? current.track?.album?.title;
        return buildQueueRows(player.queue.tracks, player.queue.index, (item) => player.queue.isAutoplay(item), origin);
    });
    const selectTemplate = (row: QueueRow) => (row.type === 'header' ? 'header' : 'default');

    // the plugin has already moved the row in the array it shows: the queue follows what it shows
    function onReordered(event: CollectionViewReorderEventData) {
        const moved: QueueRow | undefined = event.item;
        const shown = event.object instanceof NativeCollectionView ? event.object.items : undefined;
        if (moved?.type !== 'track' || moved.playing || event.data === undefined || !Array.isArray(shown)) {
            return;
        }
        player.moveInQueue(moved.queueIndex, dropTarget(shown, event.data.targetIndex, player.queue.index));
    }

    function onSwipe(event: SwipeGestureEventData, row: QueueRow) {
        if (event.direction === SwipeDirection.left && row.type === 'track' && !row.playing) {
            void player.removeFromQueue(row.queueIndex);
        }
    }

    async function addQueueToPlaylist() {
        const view = (await import('./QueuePlaylistSheet.svelte')).default;
        await showBottomSheet({ view, props: { tracks: [...player.queue.tracks] }, detents: [{ fraction: 0.78 }], dismissOnDraggingDownSheet: true });
    }

    const queued = $derived.by(() => {
        void current;
        return player.queue.tracks.length;
    });
    const actions = $derived([
        { label: 'Clear', icon: 'ph-trash', on: false, disabled: queued <= 1, toggle: () => player.clearQueue() },
        { label: 'To playlist', icon: 'ph-list-plus', on: false, disabled: queued === 0, toggle: addQueueToPlaylist },
        { label: 'Pause after', icon: 'ph-pause', on: current.pauseAfter, disabled: !current.track, toggle: () => player.setPauseAfterCurrent(!current.pauseAfter) }
    ]);

    const pills = $derived([
        { label: 'Shuffle', on: current.shuffle, toggle: () => player.setShuffle(!current.shuffle) },
        { label: 'Repeat', on: current.repeat !== 'off', toggle: () => player.setRepeat(current.repeat === 'off' ? 'all' : current.repeat === 'all' ? 'one' : 'off') },
        { label: 'Autoplay', on: current.autoplay, toggle: () => autoplay.set(!current.autoplay) }
    ]);
</script>

<!-- its own bottom sheet over the player: the grabber is the plugin's, back and a swipe down close the queue and leave the player -->
<gesturerootview>
<gridlayout class="mpQueueSheet" rows="auto,auto,auto,*">
    <gridlayout columns="*,auto" margin="16 20 0" row={0}>
        <label class="mpTitle" text="Queue" />
        <label class="mpQueueDone" accessibilityRole={AccessibilityRole.Button} col={1} ontap={() => closeBottomSheet()} text="Done" verticalAlignment="middle" />
    </gridlayout>
    <stacklayout margin="14 20 0" orientation="horizontal" row={1}>
        {#each pills as pill (pill.label)}
            <stacklayout class={pill.on ? 'mpQueuePill mpQueuePillOn' : 'mpQueuePill mpQueuePillOff'} accessibilityLabel={`${pill.label}${pill.on ? ', on' : ', off'}`} accessibilityRole={AccessibilityRole.Button} accessible={true} orientation="horizontal" ontap={pill.toggle}>
                {#if pill.label === 'Shuffle'}
                    <Icon marginRight={6} name="ph-shuffle" size={16} verticalAlignment="middle" />
                {:else if pill.label === 'Repeat'}
                    <Icon marginRight={6} name={current.repeat === 'one' ? 'ph-repeat-once' : 'ph-repeat'} size={16} verticalAlignment="middle" />
                {:else}
                    <Icon marginRight={6} name="ph-broadcast" size={16} verticalAlignment="middle" />
                {/if}
                <label class="mpQueuePillText" text={pill.label} verticalAlignment="middle" />
            </stacklayout>
        {/each}
    </stacklayout>
    <stacklayout margin="8 20 0" orientation="horizontal" row={2}>
        {#each actions as action (action.label)}
            <stacklayout class={action.on ? 'mpQueuePill mpQueuePillOn' : 'mpQueuePill mpQueuePillOff'} accessibilityLabel={action.label === 'Pause after' ? `Pause after current track${action.on ? ', on' : ', off'}` : action.label === 'To playlist' ? 'Add queue to playlist' : 'Clear queue'} accessibilityRole={AccessibilityRole.Button} accessible={true} opacity={action.disabled ? 0.4 : 1} orientation="horizontal" ontap={() => !action.disabled && action.toggle()}>
                <Icon marginRight={6} name={action.icon} size={16} verticalAlignment="middle" />
                <label class="mpQueuePillText" text={action.label} verticalAlignment="middle" />
            </stacklayout>
        {/each}
    </stacklayout>
    <CollectionView
        items={rows}
        itemIdGenerator={(row) => stableId(row.key)}
        itemTemplateSelector={selectTemplate}
        onitemReordered={onReordered}
        paddingBottom={$windowInset.bottom}
        reorderEnabled={true}
        reorderLongPressEnabled={true}
        row={3}>
        {#snippet template_header({ item })}
            {#if item.type === 'header'}
                <label class="mpQueueLabel" text={item.label} />
            {/if}
        {/snippet}
        {#snippet children({ item })}
            {#if item.type === 'track'}
                <TrackRow handle={true} onTap={() => player.playAt(item.queueIndex)} onswipe={(event) => onSwipe(event, item)} playing={item.playing} subtitle={item.track.artists.map((artist) => artist.name).join(', ')} track={item.track} />
            {/if}
        {/snippet}
    </CollectionView>
</gridlayout>
</gesturerootview>
