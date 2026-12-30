<script lang="ts">
    import { Application, type AndroidActivityBackPressedEventData, type EventData, Page, View } from '@nativescript/core';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { Artist, Video } from '~/core/model/types';
    import { formatDuration } from '~/core/ui/quality';
    import { videoQualityLabel } from '~/core/video/quality';
    import { tokenColors } from '~/helpers/tokens';
    import { player } from '~/services/app';
    import { armAutoPictureInPicture, enterPictureInPicture, hideSystemBars, isInPictureInPicture, lockLandscape } from '~/services/video/screen';
    import { videoQuality } from '~/services/video/videoSettings';
    import { ensureFavouriteVideos, favouriteVideoIds, resolveVideoStream, setVideoFavourite } from '~/services/video/videos';
    import { windowInset } from '~/variables';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import Icon from '../common/Icon.svelte';
    import IconButton from '../common/IconButton.svelte';
    import SeekBar from '../common/SeekBar.svelte';
    import { showToast } from '../common/toast';
    import { openEntity } from '../home/openEntity';
    import { pickVideoQuality } from './pickVideoQuality';
    import { STAGE_BLACK } from './stageColor';
    import './register';
    import { VideoView } from './VideoView';
    import type { VideoState } from './videoTypes';
    import { videoArtists } from './videoText';

    interface Props {
        video: Video;
    }
    const { video }: Props = $props();

    const SKIP_MS = 10_000;
    const POLL_MS = 250;
    const OVERLAY_MS = 3000;
    // the activity is paused a moment before the system shows its picture in picture window
    const PIP_GRACE_MS = 600;
    // 16:9 stage; the width is the page's, measured once it is laid out
    let pageWidth = $state(0);
    let pageHeight = $state(0);
    const stageHeight = $derived(Math.round((pageWidth * 9) / 16));

    let page = $state.raw<Page | undefined>();
    let view = $state.raw<VideoView | undefined>();
    let streamUrl = $state<string | undefined>();
    let loadedUrl: string | undefined;
    let status = $state<VideoState>('idle');
    let position = $state(0);
    let duration = $state(0);
    let dragging = $state(false);
    let failure = $state<string | undefined>();
    let attempt = $state(0);
    // where and how the stream of a quality switch continues
    let resume = { startAtMs: 0, autoPlay: true };

    let fullscreenChosen = $state(false);
    let pip = $state(false);
    let overlay = $state(true);
    // landscape is full screen by itself; picture in picture shows the stage alone
    // measured, not the `isLandscape` store: it stays on landscape after the picture in picture window
    const fullscreen = $derived(!pip && (fullscreenChosen || pageWidth > pageHeight));
    const immersive = $derived(fullscreen || pip);

    const favourite = $derived($favouriteVideoIds.has(video.refs[0].id));
    const playing = $derived(status === 'playing');
    const busy = $derived(!failure && (status === 'idle' || status === 'loading' || status === 'buffering'));
    const names = $derived(videoArtists(video));
    const controlsShown = $derived(!pip && (overlay || !playing || !!failure));

    // The music pauses while a video is open. It resumes on the way out only when this screen paused it and nothing took the player since (a track chosen meanwhile stays).
    let pausedMusic = false;
    let appActive = true;
    let wasInPip = false;

    async function resolve() {
        failure = undefined;
        streamUrl = undefined;
        loadedUrl = undefined;
        if (!video.available) {
            failure = 'This video is not available in your country or is not ready to stream.';
            return;
        }
        try {
            streamUrl = await resolveVideoStream(video);
        } catch (error) {
            failure = error instanceof Error ? error.message : String(error);
        }
    }

    $effect(() => {
        void attempt;
        void resolve();
    });

    $effect(() => {
        if (view && streamUrl && streamUrl !== loadedUrl) {
            loadedUrl = streamUrl;
            view.load(streamUrl, resume);
            resume = { startAtMs: 0, autoPlay: true };
        }
    });

    $effect(() => {
        hideSystemBars(fullscreen);
        if (page) {
            page.actionBarHidden = fullscreen;
        }
    });

    // `actionBarHidden` is for the full screen only: dropping the bar while the picture in picture window is closed loses its status bar padding
    $effect(() => {
        if (page?.actionBar) {
            page.actionBar.visibility = pip ? 'collapse' : 'visible';
        }
    });

    $effect(() => armAutoPictureInPicture(playing));

    // the controls leave the picture a few seconds after the last touch while it plays
    $effect(() => {
        if (!overlay || !playing || dragging) {
            return;
        }
        const timer = setTimeout(() => (overlay = false), OVERLAY_MS);
        return () => clearTimeout(timer);
    });

    function poll() {
        if (!view) {
            return;
        }
        status = view.state;
        const inPip = isInPictureInPicture();
        // the window was closed (the activity is not back) rather than expanded
        if (wasInPip && !inPip) {
            setTimeout(() => !appActive && view?.pause(), PIP_GRACE_MS);
        }
        wasInPip = inPip;
        // the bar of the page comes back once the activity is shown again: restoring it in the background loses its status bar padding
        if (inPip || appActive) {
            pip = inPip;
        }
        if (!dragging) {
            position = view.positionMs;
        }
        duration = view.durationMs || video.durationMs;
        if (status === 'error' && !failure) {
            failure = view.errorMessage ?? 'The video could not be played';
        }
    }

    function onPageLayout(event: EventData) {
        if (event.object instanceof View) {
            ({ width: pageWidth, height: pageHeight } = event.object.getActualSize());
        }
    }

    const toggle = () => (playing ? view?.pause() : view?.play());
    const skip = (deltaMs: number) => view?.seekTo(Math.min(Math.max(0, (view?.positionMs ?? 0) + deltaMs), duration));
    const retry = () => {
        attempt++;
    };

    function toggleFullscreen() {
        fullscreenChosen = !fullscreenChosen;
        lockLandscape(fullscreenChosen);
    }

    function leave() {
        if (fullscreenChosen) {
            toggleFullscreen();
        } else {
            goBack();
        }
    }

    async function chooseQuality() {
        const current = $videoQuality;
        const chosen = await pickVideoQuality(current);
        if (!chosen || chosen === current) {
            return;
        }
        resume = { startAtMs: view?.positionMs ?? 0, autoPlay: playing };
        videoQuality.set(chosen);
        attempt++;
    }

    async function toggleFavourite() {
        try {
            await setVideoFavourite(video, !favourite);
        } catch (error) {
            console.error('video favourite', error);
            await showToast('Could not change the favourite');
        }
    }

    async function openArtist() {
        const first = video.artists.find((artist) => artist.refs.length);
        if (first) {
            const artist: Artist = { kind: 'artist', name: first.name, refs: first.refs };
            await openEntity(artist);
        }
    }

    onMount(() => {
        if (player.current.status === 'playing') {
            pausedMusic = true;
            void player.pause();
        }
        void ensureFavouriteVideos().catch(() => undefined);
        const timer = setInterval(poll, POLL_MS);
        // leaving the app pauses the video, unless the system shrinks it into the picture in picture window
        const onSuspend = () => {
            appActive = false;
            setTimeout(() => !isInPictureInPicture() && view?.pause(), PIP_GRACE_MS);
        };
        const onResume = () => {
            appActive = true;
            pip = isInPictureInPicture();
            // the system hides the bars while the window is a picture in picture one and does not bring them back
            hideSystemBars(fullscreen);
        };
        // closing that window stops the activity
        const onStopped = () => view?.pause();
        // back leaves the full screen the button chose before it leaves the page
        const onBackPressed = (event: AndroidActivityBackPressedEventData) => {
            if (fullscreenChosen) {
                event.cancel = true;
                toggleFullscreen();
            }
        };
        Application.on(Application.suspendEvent, onSuspend);
        Application.on(Application.resumeEvent, onResume);
        Application.android?.on(Application.android.activityStoppedEvent, onStopped);
        Application.android?.on(Application.android.activityBackPressedEvent, onBackPressed);
        return () => {
            clearInterval(timer);
            Application.off(Application.suspendEvent, onSuspend);
            Application.off(Application.resumeEvent, onResume);
            Application.android?.off(Application.android.activityStoppedEvent, onStopped);
            Application.android?.off(Application.android.activityBackPressedEvent, onBackPressed);
            hideSystemBars(false);
            lockLandscape(false);
            armAutoPictureInPicture(false);
            view?.release();
            if (pausedMusic && player.current.status === 'paused') {
                void player.play();
            }
        };
    });
</script>

<AppScreen backgroundColor={fullscreen ? STAGE_BLACK : $tokenColors.background} onBack={leave} onloaded={(event) => event.object instanceof Page && (page = event.object)} subtitle={names} title={video.title}>
    <gridlayout class={immersive ? 'mpVideoStage' : ''} rows={immersive ? '*,0' : `${stageHeight},*`} onlayoutChanged={onPageLayout}>
        <gridlayout class="mpVideoStage" rows="auto,*,auto">
            <uivideo rowSpan="3" onloaded={(event) => event.object instanceof VideoView && (view = event.object)} />
            <gridlayout rowSpan="3" ontap={() => (overlay = !overlay)} />
            {#if busy}
                <uiactivityindicator busy={true} horizontalAlignment="center" row="1" verticalAlignment="middle" />
            {/if}
            {#if controlsShown}
                <gridlayout class="mpVideoControlsTop" columns="auto,*,auto,auto,auto" margin="8 12 0 12" row="0">
                    {#if immersive}
                        <IconButton class="mpVideoShade" color={$tokenColors.onImageScrim} height={40} icon="ph-arrow-left" label={fullscreenChosen ? 'Exit full screen' : 'Back'} onTap={leave} size={22} width={40} />
                    {/if}
                    <gridlayout accessibilityLabel={`Video quality, ${videoQualityLabel($videoQuality)}`} accessible={true} class="mpVideoChip" col={2} ontap={chooseQuality}>
                        <gridlayout columns="auto,auto" horizontalAlignment="center" verticalAlignment="middle">
                            <Icon class="mpVideoGlyph" marginTop={3} name="ph-gear-six" size={18} verticalAlignment="middle" />
                            <label class="mpVideoChipText" col={1} text={videoQualityLabel($videoQuality)} verticalAlignment="middle" />
                        </gridlayout>
                    </gridlayout>
                    <IconButton class="mpVideoShade" col={3} color={$tokenColors.onImageScrim} height={40} icon="ph-picture-in-picture" label="Picture in picture" marginLeft={8} onTap={enterPictureInPicture} size={22} width={40} />
                    <IconButton class="mpVideoShade" col={4} color={$tokenColors.onImageScrim} height={40} icon={immersive ? 'ph-corners-in' : 'ph-corners-out'} label={fullscreenChosen ? 'Exit full screen' : 'Full screen'} marginLeft={8} onTap={toggleFullscreen} size={22} width={40} />
                </gridlayout>
                {#if !failure}
                    <gridlayout class="mpVideoShade" accessibilityLabel={playing ? 'Pause' : 'Play'} accessible={true} height={64} horizontalAlignment="center" ontap={toggle} row="1" verticalAlignment="middle" width={64}>
                        <Icon class="mpVideoGlyph" fill={true} horizontalAlignment="center" name={playing ? 'ph-fill-pause' : 'ph-fill-play'} size={32} verticalAlignment="middle" />
                    </gridlayout>
                {/if}
                {#if immersive}
                    <SeekBar duration={duration} margin={`0 0 ${$windowInset.bottom + 8} 0`} onDragChange={(state) => (dragging = state)} onSeek={(target) => ((position = target), view?.seekTo(target))} padding="0 24" {playing} row="2" value={Math.min(position, duration)} />
                {/if}
            {/if}
            {#if failure}
                <stacklayout horizontalAlignment="center" padding="16" row="1" verticalAlignment="middle">
                    <label class="mpBody mpVideoGlyph" horizontalAlignment="center" lineBreak="end" maxLines={3} text={failure} textAlignment="center" textWrap={true} />
                    {#if video.available}
                        <Button horizontalAlignment="center" marginTop={12} onTap={retry} text="Retry" variant="tonal" />
                    {/if}
                </stacklayout>
            {/if}
        </gridlayout>
        <scrollview row="1" visibility={immersive ? 'collapse' : 'visible'}>
            <stacklayout>
                <SeekBar duration={duration} marginTop={12} onDragChange={(state) => (dragging = state)} onSeek={(target) => ((position = target), view?.seekTo(target))} padding="0 16" {playing} value={Math.min(position, duration)} />
                <gridlayout columns="*,auto" margin="20 24 0 24">
                    <stacklayout verticalAlignment="middle">
                        <label class="mpNowTitle" lineBreak="end" maxLines={2} text={video.title} />
                        <label class="mpNowArtist" lineBreak="end" maxLines={1} ontap={openArtist} text={[names, video.releaseDate?.slice(0, 4), formatDuration(video.durationMs)].filter(Boolean).join(' · ')} />
                    </stacklayout>
                    <IconButton col={1} color={favourite ? $tokenColors.primary : $tokenColors.ink} fill={favourite} icon={favourite ? 'ph-fill-heart' : 'ph-heart'} label={favourite ? 'Remove from favourites' : 'Add to favourites'} onTap={toggleFavourite} size={28} />
                </gridlayout>
                <gridlayout class="mpVideoControls" columns="*,auto,auto,auto,*" margin="16 24 0 24" paddingBottom={$windowInset.bottom}>
                    <IconButton col={1} color={$tokenColors.ink} icon="ph-arrow-counter-clockwise" marginRight={16} label="Back 10 seconds" onTap={() => skip(-SKIP_MS)} size={32} />
                    <IconButton col={2} color={$tokenColors.ink} fill={true} horizontalAlignment="center" icon={playing ? 'ph-fill-pause' : 'ph-fill-play'} label={playing ? 'Pause' : 'Play'} onTap={toggle} size={44} />
                    <IconButton col={3} color={$tokenColors.ink} icon="ph-arrow-clockwise" marginLeft={16} label="Forward 10 seconds" onTap={() => skip(SKIP_MS)} size={32} />
                </gridlayout>
            </stacklayout>
        </scrollview>
    </gridlayout>
</AppScreen>
