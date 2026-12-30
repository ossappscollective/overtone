<script lang="ts">
    import type { PlaylistInfo } from '~/core/library/PlaylistStore';
    import type { Entity, SourceRef } from '~/core/model/types';
    import { countText } from '~/core/library/libraryView';
    import { MIX_REF_PREFIX } from '~/sources/tidal/mixes';
    import { ARTWORK_RADIUS } from '~/utils/platform';
    import Artwork from '../common/Artwork.svelte';
    import Icon from '../common/Icon.svelte';
    import { openEntityMenu } from '../common/entityMenu';
    import { type Segment, segmentClass } from '../common/segment';
    import SourceBadge from '../common/SourceBadge.svelte';
    import SourceBadges from '../common/SourceBadges.svelte';
    import TrackRow from '../common/TrackRow.svelte';
    import PlaylistCollage from './PlaylistCollage.svelte';

    interface Props {
        entity: Entity;
        /** Set for an own playlist: its collage and counts. */
        playlist?: PlaylistInfo;
        /** An own playlist that mirrors a Tidal playlist. */
        linked?: boolean;
        segment?: Segment;
        /** Badges only show in All mode: a single-source scope shows none. */
        badges?: boolean;
        onTap: () => void;
    }
    const { badges = true, entity, linked = false, onTap, playlist = undefined, segment = undefined }: Props = $props();

    const title = $derived(entity.kind === 'artist' ? entity.name : entity.title);
    const subtitle = $derived.by(() => {
        switch (entity.kind) {
            case 'album':
                return [entity.artists[0]?.name, entity.releaseDate?.slice(0, 4), entity.type].filter(Boolean).join(' · ');
            case 'artist':
                return 'Artist';
            case 'playlist':
                return playlist ? countText(playlist.trackCount, 'song') : [entity.trackCount ? countText(entity.trackCount, 'song') : '', entity.owner ?? (entity.refs[0]?.id.startsWith(MIX_REF_PREFIX) ? entity.description : undefined)].filter(Boolean).join(' · ');
            default:
                return '';
        }
    });
    // a playlist of an account always shows where it lives: it is read only here and a single-source scope would otherwise hide it
    const refs = $derived<SourceRef[]>(badges || (entity.kind === 'playlist' && !playlist) ? entity.refs : []);
    // a single-source scope shows no badge: the row gets the refs of that scope only
    const trackForRow = $derived(entity.kind === 'track' && !badges ? { ...entity, refs: entity.refs.slice(0, 1) } : entity);
    const onLongPress = (event: { object: unknown }) => void openEntityMenu(event.object as never, entity);
</script>

{#if entity.kind === 'track' && trackForRow.kind === 'track'}
    <TrackRow {onLongPress} {onTap} {segment} track={trackForRow} />
{:else}
    <gridlayout rows="auto" class={`mpTrackRow ${segmentClass(segment)}`} accessibilityLabel={`${title}, ${subtitle}`} accessible={true} columns="auto,*" onlongPress={onLongPress} ontap={onTap}>
        {#if playlist}
            <PlaylistCollage cover={playlist.cover} />
        {:else}
            <Artwork album={entity.kind !== 'artist'} artwork={entity.artwork} radius={entity.kind === 'album' ? ARTWORK_RADIUS.track : undefined} round={entity.kind === 'artist'} size={56} />
        {/if}
        <stacklayout col={1} marginLeft={14} verticalAlignment="middle">
            <label class="mpTrackTitle" lineBreak="end" maxLines={1} text={title} />
            <stacklayout orientation="horizontal">
                {#if !playlist && entity.kind === 'playlist' && entity.refs[0]}
                    <SourceBadge marginRight={6} size={15} source={entity.refs[0].source} />
                {:else}
                    <SourceBadges {refs} />
                {/if}
                {#if linked}
                    <Icon accessibilityLabel="Linked to Tidal" decorative={false} marginRight={4} name="ph-link-simple" size={14} verticalAlignment="middle" />
                {/if}
                <label class="mpTrackSub" lineBreak="end" maxLines={1} text={subtitle} verticalAlignment="middle" />
            </stacklayout>
        </stacklayout>
    </gridlayout>
{/if}
