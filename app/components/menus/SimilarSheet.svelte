<script lang="ts">
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { onDestroy, onMount } from 'svelte';
    import type { Playlist, Track } from '~/core/model/types';
    import { playerState, playTracks } from '~/services/app';
    import { loadSimilar } from '~/services/tidal/details';
    import { windowInset } from '~/variables';
    import { isSameTrack } from '../albumRows';
    import EmptyState from '../common/EmptyState.svelte';
    import { openEntityMenu } from '../common/entityMenu';
    import MixCard from '../common/MixCard.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import Skeleton from '../common/Skeleton.svelte';
    import TrackRow from '../common/TrackRow.svelte';
    import { openPlaylist } from '../home/openEntity';
    import { closePlayer } from '../player/playerSheet';

    const { track }: { track: Track } = $props();
    const SHOWN = 30;

    let mixes = $state.raw<Playlist[]>([]);
    let tracks = $state.raw<Track[] | undefined>();
    let error = $state<string | undefined>();
    const controller = new AbortController();

    async function load() {
        error = undefined;
        try {
            const similar = await loadSimilar(track, controller.signal);
            mixes = similar.mixes;
            tracks = similar.tracks;
        } catch (caught) {
            if (!controller.signal.aborted) {
                error = caught instanceof Error ? caught.message : String(caught);
            }
        }
    }

    async function openMix(mix: Playlist) {
        closeBottomSheet();
        await closePlayer();
        await openPlaylist(mix);
    }

    async function play(index: number) {
        closeBottomSheet();
        await playTracks(tracks ?? [], index, { kind: 'mix', title: `${track.title} radio` });
    }

    onMount(load);
    onDestroy(() => controller.abort());
</script>

<!-- a bottom sheet is not inside a page: taps need a gesture root -->
<gesturerootview>
    <scrollview>
        <stacklayout class="mpSheet" padding={`8 0 ${$windowInset.bottom + 16}`}>
            <label class="mpHead" padding="8 20 0" text="Similar to" />
            <label class="mpDetailNote" lineBreak="end" maxLines={1} padding="0 20 8" text={track.title} />
            {#if error}
                <EmptyState action="Retry" icon="ph-warning-circle" onAction={load} text={error} title="Could not load suggestions" />
            {:else if !tracks}
                <Skeleton rows={4} />
            {:else}
                {#if mixes.length}
                    <SectionHeader title="Mixes and radio" />
                    <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                        <stacklayout orientation="horizontal" padding="0 14">
                            {#each mixes as mix (mix.refs[0].id)}
                                <MixCard artwork={tracks[0]?.artwork} onTap={() => openMix(mix)} subtitle={mix.description} title={mix.title} />
                            {/each}
                        </stacklayout>
                    </scrollview>
                {/if}
                <SectionHeader title="Suggested songs" />
                {#each tracks.slice(0, SHOWN) as suggestion, index (suggestion.refs[0].id)}
                    <TrackRow onLongPress={(event) => void openEntityMenu(event.object as never, suggestion)} onMore={(event) => void openEntityMenu(event.object as never, suggestion)} onTap={() => play(index)} playing={isSameTrack(suggestion, $playerState.track)} track={suggestion} />
                {:else}
                    <EmptyState icon="ph-music-notes" title="No suggestions for this song" />
                {/each}
            {/if}
        </stacklayout>
    </scrollview>
</gesturerootview>
