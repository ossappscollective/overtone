<script lang="ts">
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { onMount } from 'svelte';
    import type { Track } from '~/core/model/types';
    import { downloads, playTracks } from '~/services/app';
    import { favourites } from '~/services/library';
    import { currentPriority } from '~/services/settings';
    import { windowInset } from '~/variables';
    import Artwork from '../common/Artwork.svelte';
    import { runEntityAction } from '../common/entityMenu';
    import Icon from '../common/Icon.svelte';
    import SourceBadge from '../common/SourceBadge.svelte';
    import { showToast } from '../common/toast';
    import { onlyFrom, type PlayFromOption, playFromOptions } from './playFrom';
    import { ARTWORK_RADIUS } from '~/utils/platform';

    const { track }: { track: Track } = $props();
    let liked = $state(false);
    const options = $derived(playFromOptions(track, currentPriority(), track.refs.some((ref) => ref.source !== 'local')));
    const line = $derived([track.artists.map((artist) => artist.name).join(', '), track.album?.title].filter(Boolean).join(' · '));

    const ACTIONS = [
        { id: 'playNext', icon: 'ph-queue', label: 'Play next' },
        { id: 'addToPlaylist', icon: 'ph-list-plus', label: 'Add to playlist' },
        { id: 'download', icon: 'ph-download-simple', label: 'Download' },
        { id: 'goArtist', icon: 'ph-user', label: 'Go to artist' },
        { id: 'radio', icon: 'ph-radio', label: 'Start radio' }
    ];

    onMount(async () => {
        liked = await favourites.isLiked(track);
    });

    async function choose(option: PlayFromOption) {
        if (option.state === 'missing') {
            if (option.action === 'download') {
                closeBottomSheet();
                await downloads.enqueue([track]);
                void showToast('Downloading');
            }
            return;
        }
        closeBottomSheet();
        await playTracks([onlyFrom(track, option.source)], 0);
    }

    async function act(id: string) {
        closeBottomSheet();
        await runEntityAction(id, track);
    }

    const stateLabel = (option: PlayFromOption) => (option.state === 'preferred' ? 'Preferred' : option.state === 'fallback' ? 'Fallback' : '');
</script>

<!-- a bottom sheet is not inside a page: taps need a gesture root -->
<gesturerootview>
    <stacklayout class="mpSheet" padding={`8 16 ${$windowInset.bottom + 16}`}>
        <gridlayout columns="auto,*,auto" height={64} marginTop={8}>
            <Artwork artwork={track.artwork} radius={ARTWORK_RADIUS.track} size={52} verticalAlignment="middle" />
            <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                <label class="mpHead" lineBreak="end" maxLines={1} text={track.title} />
                <label class="mpDetailNote" lineBreak="end" maxLines={1} text={line} />
            </stacklayout>
            <Icon accessibilityLabel={liked ? 'Remove from favourites' : 'Add to favourites'} col={2} decorative={false} fill={liked} name={liked ? 'ph-fill-heart' : 'ph-heart'} ontap={async () => (liked = await favourites.toggle(track))} size={26} verticalAlignment="middle" />
        </gridlayout>
        <label class="mpSectionLabel" padding="16 4 8" text="PLAY FROM" />
        {#each options as option (option.source)}
            <gridlayout class={option.state === 'preferred' ? 'mpSheetRow mpSheetRowActive' : 'mpSheetRow'} accessibilityLabel={`${option.name}, ${option.detail}`} accessible={true} columns="auto,*,auto" marginBottom={2} rows="auto" ontap={() => choose(option)}>
                <SourceBadge active={option.state === 'preferred'} size={28} source={option.source} verticalAlignment="middle" />
                <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                    <label class="mpSheetRowTitle" text={option.name} />
                    <label class="mpSheetRowSub" lineBreak="end" maxLines={1} text={option.detail} />
                </stacklayout>
                <stacklayout col={2} orientation="horizontal" verticalAlignment="middle">
                    {#if option.action}
                        <label class="mpSheetRowAction" text="Download" />
                    {:else if stateLabel(option)}
                        <label class="mpSheetRowState" text={stateLabel(option)} verticalAlignment="middle" />
                    {/if}
                    {#if option.state === 'preferred'}
                        <Icon class="mpSheetRowCheck" marginLeft={8} name="ph-check" size={20} verticalAlignment="middle" />
                    {/if}
                </stacklayout>
            </gridlayout>
        {/each}
        <stacklayout marginTop={8}>
            {#each ACTIONS as action (action.id)}
                <gridlayout class="mpSheetActionRow" columns="auto,*" rows="auto" ontap={() => act(action.id)}>
                    <Icon name={action.icon} size={22} verticalAlignment="middle" />
                    <label class="mpSheetActionLabel" col={1} marginLeft={16} text={action.label} verticalAlignment="middle" />
                </gridlayout>
            {/each}
        </stacklayout>
    </stacklayout>
</gesturerootview>
