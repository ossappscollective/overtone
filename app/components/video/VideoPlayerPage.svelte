<script lang="ts">
    import { Application, View } from '@nativescript/core';
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import type { Artist, Video } from '~/core/model/types';
    import { formatDuration } from '~/core/ui/quality';
    import { tokenColors } from '~/helpers/tokens';
    import { player } from '~/services/app';
    import { ensureFavouriteVideos, favouriteVideoIds, resolveVideoStream, setVideoFavourite } from '~/services/video/videos';
    import { windowInset } from '~/variables';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import Icon from '../common/Icon.svelte';
    import IconButton from '../common/IconButton.svelte';
    import SeekBar from '../common/SeekBar.svelte';
    import { showToast } from '../common/toast';
    import { openEntity } from '../home/openEntity';
    import './register';
    import { VideoView } from './VideoView';
    import type { VideoState } from './videoTypes';
    import { videoArtists } from './videoText';

    interface Props {
        video: Video;
    }
    const { video }: Props = $props();

    // 16:9 stage; the width is the page's, measured once it is laid out
    const SKIP_MS = 10_000;
    const POLL_MS = 250;
    let stageWidth = $state(0);
    const stageHeight = $derived(Math.round((stageWidth * 9) / 16));

    let view = $state.raw<VideoView | undefined>();
    let streamUrl = $state<string | undefined>();
    let loadedUrl: string | undefined;
    let status = $state<VideoState>('idle');
    let position = $state(0);
    let duration = $state(0);
    let dragging = $state(false);
    let failure = $state<string | undefined>();
    let attempt = $state(0);

    const favourite = $derived($favouriteVideoIds.has(video.refs[0].id));
    const playing = $derived(status === 'playing');
    const busy = $derived(!failure && (status === 'idle' || status === 'loading' || status === 'buffering'));
    const showPlay = $derived(!failure && (status === 'paused' || status === 'ended'));
    const names = $derived(videoArtists(video));

    // The music pauses while a video is open. It resumes on the way out only when this screen paused it and nothing took the player since (a track chosen meanwhile stays).
    let pausedMusic = false;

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
            view.load(streamUrl);
        }
    });

    function poll() {
        if (!view) {
            return;
        }
        status = view.state;
        if (!dragging) {
            position = view.positionMs;
        }
        duration = view.durationMs || video.durationMs;
        if (status === 'error' && !failure) {
            failure = view.errorMessage ?? 'The video could not be played';
        }
    }

    const toggle = () => (playing ? view?.pause() : view?.play());
    const skip = (deltaMs: number) => view?.seekTo(Math.min(Math.max(0, (view?.positionMs ?? 0) + deltaMs), duration));
    const retry = () => {
        attempt++;
    };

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
        const onSuspend = () => view?.pause();
        Application.on(Application.suspendEvent, onSuspend);
        return () => {
            clearInterval(timer);
            Application.off(Application.suspendEvent, onSuspend);
            view?.release();
            if (pausedMusic && player.current.status === 'paused') {
                void player.play();
            }
        };
    });
</script>

<AppScreen backgroundColor={$tokenColors.background} onBack={() => goBack()} subtitle={names} title={video.title}>
    <scrollview>
        <stacklayout>
            <gridlayout class="mpVideoStage" height={stageHeight} onlayoutChanged={(event) => event.object instanceof View && (stageWidth = event.object.getActualSize().width)}>
                <uivideo onloaded={(event) => event.object instanceof VideoView && (view = event.object)} />
                <gridlayout ontap={toggle} />
                {#if busy}
                    <uiactivityindicator busy={true} horizontalAlignment="center" verticalAlignment="middle" />
                {/if}
                {#if showPlay}
                    <gridlayout class="mpVideoShade" accessibilityLabel="Play" accessible={true} height={64} horizontalAlignment="center" ontap={toggle} verticalAlignment="middle" width={64}>
                        <Icon class="mpVideoGlyph" fill={true} horizontalAlignment="center" name="ph-fill-play" size={32} verticalAlignment="middle" />
                    </gridlayout>
                {/if}
                {#if failure}
                    <stacklayout horizontalAlignment="center" padding="16" verticalAlignment="middle">
                        <label class="mpBody mpVideoGlyph" horizontalAlignment="center" lineBreak="end" maxLines={3} text={failure} textAlignment="center" textWrap={true} />
                        {#if video.available}
                            <Button horizontalAlignment="center" marginTop={12} onTap={retry} text="Retry" variant="tonal" />
                        {/if}
                    </stacklayout>
                {/if}
            </gridlayout>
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
</AppScreen>
