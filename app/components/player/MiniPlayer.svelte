<script lang="ts">
    import { SwipeDirection, type SwipeGestureEventData } from '@nativescript/core';
    import { player, playerState } from '~/services/app';
    import { fillFraction } from '../common/seekMath';
    import { isAndroid, isIOS, pick } from '~/utils/platform';
    import Artwork from '../common/Artwork.svelte';
    import Icon from '../common/Icon.svelte';
    import { miniPlayerHidden } from './miniPlayerState';
    import { openPlayer } from './playerSheet';

    interface Props {
        /** iOS: the capsule itself, shown once over the navigation (MiniPlayerOverlay); on a page it draws nothing (its lists scroll under the capsule, see pageInsets). */
        overlay?: boolean;
    }
    const { overlay = false }: Props = $props();

    const current = $derived($playerState);
    const subtitle = $derived(current.track?.artists.map((artist) => artist.name).join(', ') ?? '');
    const playing = $derived(current.status === 'playing');

    // the thin progress line of the Android pill; the player state does not carry the position, so it is read while playing
    let position = $state(0);
    $effect(() => {
        position = player.current.positionMs;
        if (!playing) {
            return;
        }
        const ticker = setInterval(() => (position = player.current.positionMs), 500);
        return () => clearInterval(ticker);
    });
    const progress = $derived(fillFraction(position, current.durationMs));

    // a new track (or pressing play) brings a hidden mini player back
    let shownFor = '';
    $effect(() => {
        const key = `${current.track?.refs[0]?.source}/${current.track?.refs[0]?.id}/${playing}`;
        if (key !== shownFor) {
            shownFor = key;
            miniPlayerHidden.set(false);
        }
    });

    function onSwipe(event: SwipeGestureEventData) {
        if (event.direction === SwipeDirection.left && current.canNext) {
            void player.next();
        } else if (event.direction === SwipeDirection.right && current.canPrevious) {
            void player.previous();
        } else if (event.direction === SwipeDirection.down) {
            miniPlayerHidden.set(true);
        }
    }

</script>

{#if current.track && !$miniPlayerHidden && (overlay || !isIOS)}
    <!-- iOS: the content of the glass bottom accessory (a capsule 58 high). Android: a tonal pill 64 high above the navigation bar, with a progress line near its bottom edge -->
    <gridlayout class="mpMiniPlayer" accessibilityLabel={`Now playing: ${current.track.title}`} height={pick(58, 64)} onswipe={onSwipe} ontap={openPlayer}>
        <gridlayout class="mpMiniContent" columns="auto,*,auto,auto">
            {#if isAndroid}
                <!-- a cookie clip does not apply to an <image>: the cover is a rounded square of 12 -->
                <Artwork artwork={current.track.artwork} radius={12 / 46} size={46} verticalAlignment="middle" />
            {:else}
                <Artwork artwork={current.track.artwork} radius={12 / 42} size={42} verticalAlignment="middle" />
            {/if}
            <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                <label class="mpMiniTitle" lineBreak="end" maxLines={1} text={current.track.title} />
                <label class="mpMiniArtist" lineBreak="end" maxLines={1} text={subtitle} />
            </stacklayout>
            <gridlayout class={isAndroid ? 'mpMiniPlay mpCookie8' : 'mpMiniPlay'} accessibilityLabel={playing ? 'Pause' : 'Play'} col={2} height={44} ontap={() => player.toggle()} verticalAlignment="middle" width={44}>
                <Icon fill={true} horizontalAlignment="center" name={playing ? 'ph-fill-pause' : 'ph-fill-play'} size={isAndroid ? 22 : 26} verticalAlignment="middle" />
            </gridlayout>
            <gridlayout accessibilityLabel="Next" col={3} height={44} isEnabled={current.canNext} ontap={() => player.next()} opacity={current.canNext ? 1 : 0.38} verticalAlignment="middle" width={44}>
                <Icon fill={true} horizontalAlignment="center" name="ph-fill-skip-forward" size={26} verticalAlignment="middle" />
            </gridlayout>
        </gridlayout>
        {#if isAndroid}
            <gridlayout class="mpMiniTrack" accessibilityHidden={true} margin="0 16 5 16" verticalAlignment="bottom">
                <stacklayout class="mpMiniFill" horizontalAlignment="left" width={`${progress * 100}%`} />
            </gridlayout>
        {/if}
    </gridlayout>
{/if}
