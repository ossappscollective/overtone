<script lang="ts">
    import type { LikeState } from '~/core/library/LikeSync';
    import type { Track } from '~/core/model/types';
    import { formatDuration, qualityLabel } from '~/core/ui/quality';
    import { downloads } from '~/services/app';
    import { ARTWORK_RADIUS } from '~/utils/platform';
    import Artwork from './Artwork.svelte';
    import Icon from './Icon.svelte';
    import QualityPill from './QualityPill.svelte';
    import { type Segment, segmentClass } from './segment';
    import SourceBadges from './SourceBadges.svelte';
    import SyncMark from './SyncMark.svelte';

    interface Props {
        track: Track;
        subtitle?: string;
        /** Album and artist rows: a track number in a mono column instead of the artwork. */
        number?: number;
        /** The row of the current track: equaliser glyph in `primary`, title in `primary`. */
        playing?: boolean;
        /** Queue: a drag handle at the right instead of the "..." button. */
        handle?: boolean;
        /** Not available (offline, signed out): dimmed, does not react to a tap. */
        unavailable?: boolean;
        /** Position in its group (Android draws a group as tonal segments). */
        segment?: Segment;
        /** Badges as a string where UPPERCASE plays (`tY`), when the source that plays is not the first ref (a fallback). */
        sourceCode?: string;
        /** Liked songs: where the like stands against the Tidal account; a small mark shows when it is not there. */
        syncState?: LikeState;
        onTap?: () => void;
        /** The "..." button. The long press opens the same menu by default. */
        onMore?: (event: { object: unknown }) => void;
        onLongPress?: (event: { object: unknown }) => void;
        [key: string]: any;
    }
    const { handle = false, number = undefined, onLongPress = undefined, onMore = undefined, onTap = undefined, playing = false, segment = undefined, sourceCode = undefined, subtitle = undefined, syncState = undefined, track, unavailable = false, ...rest }: Props = $props();
    const line = $derived(subtitle ?? [track.artists.map((artist) => artist.name).join(', '), track.album?.title].filter(Boolean).join(' · '));
    const quality = $derived(qualityLabel(track.refs.find((ref) => ref.quality)?.quality));
    const downloaded = $derived(downloads.isDownloaded(track));
    const rowClass = $derived(['mpTrackRow', segmentClass(segment), playing ? 'mpTrackPlaying' : '', unavailable ? 'mpTrackUnavailable' : ''].filter(Boolean).join(' '));
    const showMore = $derived(!handle && (onMore !== undefined || onLongPress !== undefined));
</script>

<gridlayout class={rowClass} accessibilityLabel={`${track.title}, ${line}`} accessible={true} columns="auto,*,auto" onlongPress={unavailable ? undefined : onLongPress} ontap={unavailable ? undefined : onTap} {...rest}>
    {#if number !== undefined}
        <gridlayout verticalAlignment="middle" width={28}>
            {#if playing}
                <Icon class="mpTrackPlayingGlyph" fill={true} horizontalAlignment="center" name="ph-fill-chart-bar" size={18} verticalAlignment="middle" />
            {:else}
                <label class="mpTrackNumber" horizontalAlignment="center" text={String(number)} verticalAlignment="middle" />
            {/if}
        </gridlayout>
    {:else}
        <gridlayout>
            <Artwork artwork={track.artwork} radius={ARTWORK_RADIUS.track} size={48} />
            {#if playing}
                <Icon class="mpTrackPlayingGlyph" fill={true} horizontalAlignment="center" name="ph-fill-chart-bar" size={22} verticalAlignment="middle" />
            {/if}
        </gridlayout>
    {/if}
    <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
        <label class="mpTrackTitle" lineBreak="end" maxLines={1} text={track.title} />
        <stacklayout orientation="horizontal">
            <SourceBadges code={sourceCode} refs={track.refs} />
            {#if quality}
                <QualityPill marginRight={6} text={quality} />
            {/if}
            <label class="mpTrackSub" lineBreak="end" maxLines={1} text={line} verticalAlignment="middle" />
        </stacklayout>
    </stacklayout>
    <stacklayout col={2} marginLeft={8} orientation="horizontal" verticalAlignment="middle">
        {#if downloaded}
            <Icon class="mpTrackMore" marginRight={6} name="ph-cloud-check" size={18} verticalAlignment="middle" />
        {/if}
        <SyncMark marginRight={6} state={syncState} verticalAlignment="middle" />
        {#if track.durationMs > 0}
            <label class="mpTrackDuration" text={formatDuration(track.durationMs)} verticalAlignment="middle" />
        {/if}
        {#if handle}
            <Icon class="mpTrackHandle" marginLeft={10} name="ph-dots-six-vertical" size={22} verticalAlignment="middle" />
        {:else if showMore}
            <Icon class="mpTrackMore" accessibilityLabel="More" decorative={false} marginLeft={6} name="ph-dots-three-vertical" ontap={(event) => (onMore ? onMore(event) : onLongPress?.(event))} size={20} verticalAlignment="middle" />
        {/if}
    </stacklayout>
</gridlayout>
