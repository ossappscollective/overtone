<script lang="ts">
    import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { AccessibilityRole, View } from '@nativescript/core';
    import { onDestroy, onMount } from 'svelte';
    import type { LikeState } from '~/core/library/LikeSync';
    import type { DownloadItem } from '~/core/download/DownloadManager';
    import { artistOfTrack } from '~/core/library/PlayHistoryStore';
    import { SOURCE_LABEL } from '~/core/library/availability';
    import { offlineCaption } from '~/core/player/localCopy';
    import { backupSource, fallbackCaption, trackDownloadState } from '~/core/ui/nowPlayingInfo';
    import { qualityLabel } from '~/core/ui/quality';
    import { edgeBlur } from '~/helpers/edgeBlur';
    import { DESIGN, raise, unraise } from '~/helpers/raise';
    import { tokenColors } from '~/helpers/tokens';
    import { currentLike, downloads, player, playerState } from '~/services/app';
    import { likeStateOf, likeSyncVersion } from '~/services/library/tidalSync';
    import { showOutputPicker } from '~/services/player/OutputPicker';
    import { enabledSources } from '~/services/library/sources';
    import { browseMode } from '~/services/settings';
    import { ARTWORK_RADIUS, isAndroid, isIOS, pick } from '~/utils/platform';
    import { windowInset, windowSize } from '~/variables';
    import Artwork from '../common/Artwork.svelte';
    import { showMenu } from '@nativescript-community/ui-menu';
    import { albumOf, artistOf, entityMenuItems, goTo } from '../common/entityMenu';
    import { pickQuickQuality } from '../settings/pickQuality';
    import GlassButton from '../common/GlassButton.svelte';
    import Icon from '../common/Icon.svelte';
    import { lyricsFooterState } from './lyricsFooter';
    import { closePlayer } from './playerSheet';
    import IconButton from '../common/IconButton.svelte';
    import QualityPill from '../common/QualityPill.svelte';
    import SeekBar from '../common/SeekBar.svelte';
    import SourceBadge from '../common/SourceBadge.svelte';
    import SyncMark from '../common/SyncMark.svelte';
    import { artworkUrl } from '~/core/model/artwork';
    import { blendHex, withAlpha } from '~/core/ui/color';
    import { playerBackground } from '~/services/tidal/tidalSettings';
    import { tintSheetBackground } from '../common/sheetBackground';
    import { tintAlpha, tintGradient } from './coverTint';
    import Lyrics from './Lyrics.svelte';

    const current = $derived($playerState);
    const track = $derived($playerState.track);
    let position = $state(0);
    let dragging = $state(false);
    let coverColor = $state<string | undefined>();
    // 0 = artwork, 1 = lyrics: a fresh sheet always opens on the artwork
    let page = $state(0);
    let lyricsSeen = $state(false);
    let queueOpen = false;
    const liked = $derived($currentLike);

    function openMore(anchor: View) {
        if (!track) {
            return;
        }
        const items = entityMenuItems(track, { liked });
        const quality = { id: 'quality', title: 'Streaming quality', icon: isIOS ? 'sys://waveform' : undefined, onSelect: () => void pickQuickQuality() };
        void showMenu({ anchor, items: [...items, { separator: true }, quality] });
    }
    let downloadItems = $state.raw<readonly DownloadItem[]>([]);
    let ticker: ReturnType<typeof setInterval> | undefined;
    let unsubscribeDownloads: (() => void) | undefined;

    onMount(() => {
        ticker = setInterval(() => {
            if (!dragging) {
                position = player.current.positionMs;
            }
        }, 500);
        unsubscribeDownloads = downloads.subscribe((items) => (downloadItems = items));
    });
    onDestroy(() => {
        clearInterval(ticker);
        unsubscribeDownloads?.();
    });

    // the cover colour belongs to one cover: the track object is rebuilt when its details change, and an image that did not reload gives no colour again
    const coverUrl = $derived(track?.artwork?.url);
    $effect(() => {
        void coverUrl;
        coverColor = undefined;
    });
    $effect(() => {
        if (page === 1) {
            lyricsSeen = true;
        }
    });
    let syncState = $state<LikeState | undefined>();
    $effect(() => {
        const liking = track;
        void [liked, $likeSyncVersion];
        if (!liking || !liked) {
            syncState = undefined;
            return;
        }
        let stale = false;
        likeStateOf(liking)
            .then((state) => !stale && (syncState = state))
            .catch(() => undefined);
        return () => (stale = true);
    });

    let root = $state.raw<View | undefined>();
    // the native sheet around this view is not restyled by the css: it follows the theme when it changes under an open sheet
    // its top band (grabber) takes the colour the cover gradient starts with, so the tint reaches the screen edge
    $effect(() => tintSheetBackground(root, coverColor ? blendHex($tokenColors.background, coverColor, $tintAlpha) : $tokenColors.background));
    // Settings > Tidal > Player background: the cover colour fading in from the top, or the cover itself, blurred
    const blurSource = $derived($playerBackground === 'blur' ? artworkUrl(track?.artwork, 160) : undefined);
    const backgroundImage = $derived(coverColor && !blurSource ? tintGradient($tokenColors.background, coverColor, $tintAlpha) : undefined);
    const duration = $derived(Math.max(current.durationMs, 1));
    // the room the pages get (dp): the sheet is shorter than the screen on iOS, the cover must fit it
    const EDGE_BLUR = 72;
    /** The footer of the lyrics page (the source line and the two buttons). */
    const LYRICS_FOOTER = 68;
    let stageHeight = $state(0);
    // iOS: the pages (cover, lyrics) run from the top of the sheet to the bottom of the title, under the header and the title: the cover and the lyrics buttons stay where the stage is, the lyrics blur under the two.
    let stageTop = $state(0);
    let titleBottom = $state(0);
    const gridTop = $derived($windowInset.top + 8);
    const stageBelow = $derived(Math.max(0, titleBottom - stageTop - stageHeight));
    const artworkSize = $derived(Math.max(120, Math.min($windowSize.width - 48, $windowSize.height * 0.38, 342, stageHeight > 0 ? stageHeight - 16 : Number.POSITIVE_INFINITY)));
    const playing = $derived(current.playing);
    const unified = $derived($browseMode === 'unified');
    const quality = $derived(playing ? (qualityLabel(playing.stream.quality) ?? '') : '');
    const backup = $derived(track && playing && unified ? backupSource(track, playing.ref.source, enabledSources()) : undefined);
    const caption = $derived(playing ? (offlineCaption(playing.copy) ?? fallbackCaption(playing.skipped)) : undefined);
    const download = $derived(track ? trackDownloadState(downloadItems, track) : { state: 'none' as const, progress: 0 });
    // a song Autoplay added does not come from the album or playlist the queue was started from
    const origin = $derived(track && player.queue.isAutoplay(track) ? { kind: 'autoplay', title: 'Similar songs' } : (current.context ?? (track?.album ? { kind: 'album', title: track.album.title } : undefined)));
    // album and artist queues know where they come from: the header opens that page
    const originTarget = $derived(track && origin?.kind === 'album' ? albumOf(track) : track && origin?.kind === 'artist' ? artistOf(track) : undefined);
    const names = $derived(track?.artists.map((artist) => artist.name).join(', ') ?? '');

    const toggleLike = () => currentLike.toggle();

    const openArtist = () => goTo(track && artistOfTrack(track));
    const openOrigin = () => goTo(originTarget);

    // the queue is a sheet of its own over the player: back and a swipe down close it alone
    async function openQueue() {
        if (queueOpen) {
            return;
        }
        queueOpen = true;
        try {
            const view = (await import('./QueueSheet.svelte')).default;
            await showBottomSheet({ view, detents: [{ fraction: 0.9 }], dismissOnDraggingDownSheet: true });
        } finally {
            queueOpen = false;
        }
    }

    function onDownloadTap() {
        if (track && (download.state === 'none' || download.state === 'failed')) {
            void downloads.enqueue([track]);
        }
    }
</script>

{#snippet nowBarItems()}
    <gridlayout class={page === 1 ? 'mpNowBarItem mpNowBarFirst mpNowBarOn' : 'mpNowBarItem mpNowBarFirst'} accessibilityLabel={page === 1 ? 'Hide lyrics' : 'Show lyrics'} accessibilityRole={AccessibilityRole.Button} accessible={true} ontap={() => (page = page === 1 ? 0 : 1)}>
        <Icon horizontalAlignment="center" name="ph-quotes" size={22} verticalAlignment="middle" />
    </gridlayout>
    <gridlayout class="mpNowBarItem" accessibilityLabel="Output" accessibilityRole={AccessibilityRole.Button} accessible={true} col={1} ontap={() => showOutputPicker()}>
        <Icon horizontalAlignment="center" name="ph-speaker-high" size={22} verticalAlignment="middle" />
    </gridlayout>
    <gridlayout class={download.state === 'done' || download.state === 'failed' ? 'mpNowBarItem mpNowBarOn' : 'mpNowBarItem'} accessibilityLabel={download.state === 'done' ? 'Downloaded' : download.state === 'none' ? 'Download' : download.state === 'failed' ? 'Retry download' : 'Downloading'} accessibilityRole={AccessibilityRole.Button} accessible={true} col={2} ontap={onDownloadTap}>
        {#if download.state === 'done'}
            <Icon fill={true} horizontalAlignment="center" name="ph-fill-check-circle" size={22} verticalAlignment="middle" />
        {:else if download.state === 'queued' || download.state === 'running'}
            <Icon horizontalAlignment="center" name="ph-circle-notch" size={22} verticalAlignment="middle" />
        {:else if download.state === 'failed'}
            <Icon horizontalAlignment="center" name="ph-warning-circle" size={22} verticalAlignment="middle" />
        {:else}
            <Icon horizontalAlignment="center" name="ph-download-simple" size={22} verticalAlignment="middle" />
        {/if}
    </gridlayout>
    <gridlayout class="mpNowBarItem mpNowBarLast" accessibilityLabel="Queue" accessibilityRole={AccessibilityRole.Button} accessible={true} col={3} ontap={openQueue}>
        <Icon horizontalAlignment="center" name="ph-queue" size={22} verticalAlignment="middle" />
    </gridlayout>
{/snippet}

<!-- a bottom sheet is not inside a page: taps need a gesture root -->
<gesturerootview onloaded={(event) => event.object instanceof View && (root = event.object)}>
    <gridlayout class="mpNowPlaying" {backgroundImage} backgroundColor={$tokenColors.background}>
        {#if blurSource}
            <image blurDownSampling={8} blurRadius={30} decodeWidth={160} src={blurSource} stretch="aspectFill" />
            <gridlayout backgroundColor={withAlpha($tokenColors.background, 0.66)} />
        {/if}
        <gridlayout padding={`${$windowInset.top + 8} 24 ${$windowInset.bottom + 16}`} rows="auto,*,auto,auto,auto,auto,auto,auto">
        {#if track}
            <!-- the room of the cover and the lyrics between the header and the dots; the pages of iOS go from the top of the sheet to the bottom of the title (see stageTop) -->
            <gridlayout isUserInteractionEnabled={false} onlayoutChanged={(event) => event.object instanceof View && ((stageHeight = event.object.getActualSize().height), (stageTop = event.object.getLocationRelativeTo(event.object.parent instanceof View ? event.object.parent : event.object).y))} row={1} />
            <gridlayout marginTop={isIOS ? -gridTop : 0} row={isIOS ? 0 : 1} rowSpan={isIOS ? 4 : 1}>
                <uitabs height={isIOS ? titleBottom : stageHeight > 0 ? stageHeight : undefined} marginLeft={-24} marginRight={-24} onselectedIndexChanged={(event) => (page = event.newIndex ?? 0)} selectedIndex={page} swipeEnabled={true}>
                    <uitabcontentitem>
                        <gridlayout padding={isIOS ? `${stageTop} 0 ${stageBelow} 0` : 0}>
                            <Artwork artwork={track.artwork} horizontalAlignment="center" onTint={(color) => (coverColor = color)} radius={ARTWORK_RADIUS.nowPlaying} size={artworkSize} verticalAlignment="middle" />
                        </gridlayout>
                    </uitabcontentitem>
                    <uitabcontentitem>
                        <gridlayout>
                            {#if lyricsSeen}
                                <Lyrics active={page === 1} insetBottom={isIOS ? stageBelow : 0} insetTop={isIOS ? stageTop : 0} />
                            {/if}
                        </gridlayout>
                    </uitabcontentitem>
                </uitabs>
            </gridlayout>
        {/if}
        {#if isIOS && track}
            <!-- the lines of the lyrics blur as they go under the header and the title, as in the design -->
            <gridlayout height={gridTop + stageTop + EDGE_BLUR} isUserInteractionEnabled={false} marginLeft={-24} marginRight={-24} marginTop={-gridTop} onlayoutChanged={(event) => event.object instanceof View && edgeBlur(event.object, 'top', (gridTop + stageTop) / (gridTop + stageTop + EDGE_BLUR))} opacity={page === 1 ? 1 : 0} row={0} rowSpan={4} verticalAlignment="top" />
            <gridlayout height={stageBelow + LYRICS_FOOTER + EDGE_BLUR} isUserInteractionEnabled={false} marginLeft={-24} marginRight={-24} onlayoutChanged={(event) => event.object instanceof View && edgeBlur(event.object, 'bottom', (stageBelow + LYRICS_FOOTER) / (stageBelow + LYRICS_FOOTER + EDGE_BLUR))} opacity={page === 1 ? 1 : 0} row={0} rowSpan={4} verticalAlignment="bottom" />
        {/if}
        {#if isIOS && track && $lyricsFooterState}
            <!-- the footer of the lyrics page, over the blur -->
            <gridlayout columns="auto,*,auto,auto" height={44} isUserInteractionEnabled={page === 1} margin="0 24 20 24" opacity={page === 1 ? 1 : 0} row={1} verticalAlignment="bottom">
                <Icon marginRight={8} name="ph-quotes" size={16} verticalAlignment="middle" />
                <label class="mpLyricFooter" col={1} lineBreak="end" maxLines={1} text={$lyricsFooterState.text} verticalAlignment="middle" />
                <GlassButton class="mpHeaderButton" label="Share lyrics" col={2} isEnabled={$lyricsFooterState.canShare} ontap={$lyricsFooterState.share}>
                    <Icon horizontalAlignment="center" name="ph-export" size={20} verticalAlignment="middle" />
                </GlassButton>
                <GlassButton class="mpHeaderButton" label="Text size" col={3} ontap={$lyricsFooterState.cycleSize}>
                    <Icon horizontalAlignment="center" name="ph-text-aa" size={20} verticalAlignment="middle" />
                </GlassButton>
            </gridlayout>
        {/if}
        <gridlayout columns="auto,*,auto" row={0}>
            <GlassButton class="mpHeaderButton" label="Close" margin={0} ontap={() => void closePlayer()}>
                <Icon horizontalAlignment="center" name="ph-caret-down" size={22} verticalAlignment="middle" />
            </GlassButton>
            <stacklayout col={1} ontap={openOrigin} verticalAlignment="middle">
                {#if origin}
                    <label class="mpNowFrom" text={`PLAYING FROM ${origin.kind}`} />
                    <label class="mpNowFromTitle" lineBreak="end" maxLines={1} text={origin.title} />
                {:else}
                    <label class="mpNowFrom" text="NOW PLAYING" />
                {/if}
            </stacklayout>
            <GlassButton class="mpHeaderButton" label="More" col={2} margin={0} ontap={(event) => event.object instanceof View && openMore(event.object)}>
                <Icon horizontalAlignment="center" name="ph-dots-three" size={22} verticalAlignment="middle" />
            </GlassButton>
        </gridlayout>
        {#if track}
            <stacklayout class="mpPagerDots" horizontalAlignment="center" marginTop={8} orientation="horizontal" row={2}>
                <gridlayout class={page === 0 ? 'mpPagerDot mpPagerDotOn' : 'mpPagerDot'} />
                <gridlayout class={page === 1 ? 'mpPagerDot mpPagerDotOn' : 'mpPagerDot'} />
            </stacklayout>
            <gridlayout columns="*,auto" marginTop={12} onlayoutChanged={(event) => event.object instanceof View && (titleBottom = event.object.getLocationRelativeTo(event.object.parent instanceof View ? event.object.parent : event.object).y + event.object.getActualSize().height)} row={3}>
                <stacklayout verticalAlignment="middle">
                    <label class="mpNowTitle" lineBreak="end" maxLines={1} text={track.title} />
                    <label class="mpNowArtist" lineBreak="end" maxLines={1} ontap={openArtist} text={names} />
                </stacklayout>
                <IconButton col={1} color={liked ? $tokenColors.primary : $tokenColors.ink} fill={liked} icon={liked ? 'ph-fill-heart' : 'ph-heart'} label={liked ? 'Remove from favourites' : 'Add to favourites'} onTap={toggleLike} size={28} />
                <SyncMark col={1} horizontalAlignment="right" marginRight={2} marginTop={2} size={12} state={syncState} verticalAlignment="top" />
            </gridlayout>
            <stacklayout marginTop={8} row={4}>
                <gridlayout columns="auto,*,auto">
                    <stacklayout orientation="horizontal" verticalAlignment="middle">
                        {#if playing && unified}
                            <SourceBadge active={playing.skipped.length === 0} marginRight={8} size={18} source={playing.ref.source} />
                            <label class="mpNowSource" marginRight={8} text={SOURCE_LABEL[playing.ref.source]} verticalAlignment="middle" />
                        {/if}
                        {#if quality}
                            <QualityPill text={quality} />
                        {/if}
                    </stacklayout>
                    {#if backup}
                        <stacklayout col={2} orientation="horizontal" verticalAlignment="middle">
                            <SourceBadge marginRight={6} size={18} source={backup} />
                            <label class="mpNowBackup" text="ready as backup" verticalAlignment="middle" />
                        </stacklayout>
                    {/if}
                </gridlayout>
                {#if caption}
                    <label class="mpNowCaption" lineBreak="end" marginTop={4} maxLines={1} text={caption} />
                {/if}
                {#if current.pauseAfter}
                    <label class="mpNowCaption" accessibilityLabel="Pauses after this track. Tap to cancel" accessibilityRole={AccessibilityRole.Button} lineBreak="end" marginTop={4} maxLines={1} ontap={() => player.setPauseAfterCurrent(false)} text="Pauses after this track" />
                {/if}
            </stacklayout>
            <SeekBar duration={duration} marginTop={8} onDragChange={(state) => (dragging = state)} onSeek={(target) => player.seek(target)} playing={current.status === 'playing'} row={5} value={Math.min(position, duration)} />
            <gridlayout columns={`*,*,${pick(72, 84)},*,*`} marginTop={8} row={6}>
                <IconButton color={current.shuffle ? $tokenColors.primary : $tokenColors.ink2} horizontalAlignment="center" icon="ph-shuffle" label="Shuffle" onTap={() => player.setShuffle(!current.shuffle)} />
                <IconButton col={1} color={$tokenColors.ink} disabled={!current.canPrevious} fill={true} horizontalAlignment="center" icon="ph-fill-skip-back" label="Previous" onTap={() => player.previous()} size={36} />
                <gridlayout
                    class={isAndroid ? 'mpNowPlay mpCookie8' : 'mpNowPlay'}
                    accessibilityLabel={current.status === 'playing' ? 'Pause' : 'Play'}
                    accessibilityRole={AccessibilityRole.Button}
                    accessible={true}
                    col={2}
                    height={pick(72, 84)}
                    horizontalAlignment="center"
                    ontap={() => player.toggle()}
                    width={pick(72, 84)}>
                    <Icon fill={true} horizontalAlignment="center" name={current.status === 'playing' ? 'ph-fill-pause' : 'ph-fill-play'} size={pick(34, 38)} verticalAlignment="middle" />
                </gridlayout>
                <IconButton col={3} color={$tokenColors.ink} disabled={!current.canNext} fill={true} horizontalAlignment="center" icon="ph-fill-skip-forward" label="Next" onTap={() => player.next()} size={36} />
                <IconButton col={4} color={current.repeat === 'off' ? $tokenColors.ink2 : $tokenColors.primary} horizontalAlignment="center" icon={current.repeat === 'one' ? 'ph-repeat-once' : 'ph-repeat'} label="Repeat" onTap={() => player.setRepeat(current.repeat === 'off' ? 'all' : current.repeat === 'all' ? 'one' : 'off')} />
            </gridlayout>
            {#if isIOS}
                <!-- a glass capsule: the system draws the fill, `raise` the shadow -->
                <uisurface class="mpNowBar" height={56} interactive={true} marginTop={16} onlayoutChanged={(event) => event.object instanceof View && raise(event.object, DESIGN)} onunloaded={(event) => event.object instanceof View && unraise(event.object)} row={7} tint={`${$tokenColors.chrome}99`}>
                    <gridlayout columns="*,*,*,*">
                        {@render nowBarItems()}
                    </gridlayout>
                </uisurface>
            {:else}
                <gridlayout class="mpNowBar" columns="*,*,*,*" height={52} marginTop={16} row={7}>
                    {@render nowBarItems()}
                </gridlayout>
            {/if}
        {/if}
        </gridlayout>
    </gridlayout>
</gesturerootview>
