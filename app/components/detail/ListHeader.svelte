<script lang="ts">
    import type { ComponentProps, Snippet } from 'svelte';
    import type { Artwork, SourceId } from '~/core/model/types';
    import { ARTWORK_RADIUS } from '~/utils/platform';
    import Icon from '../common/Icon.svelte';
    import SourceBadges from '../common/SourceBadges.svelte';
    import { heroBarHeight } from '../common/heroOffset';
    import ActionRow from './ActionRow.svelte';
    import PlaylistCollage from './PlaylistCollage.svelte';

    // The header of a page of songs under the hero bar (Playlist, Liked songs, Recently played...): cover, title, owner, the meta line, the sources and the action row.
    interface Props {
        title: string;
        meta: string;
        covers: readonly Artwork[];
        owner?: string;
        sources?: SourceId[];
        actions: ComponentProps<typeof ActionRow>['actions'];
        disabled?: boolean;
        onPlay: () => void;
        onShuffle: () => void;
        /** A gradient tile with this glyph instead of the collage (the heart of Liked songs). Written as a literal `ph-name`. */
        icon?: string;
        /** Before the round buttons of the action row: the "Add songs" pill of a playlist. */
        lead?: Snippet;
        /** Lines under the meta: a description, the dates. */
        notes?: string[];
    }
    const { actions, covers, disabled = false, icon = undefined, lead = undefined, meta, notes = [], onPlay, onShuffle, owner = '', sources = [], title }: Props = $props();
    const COVER_SIZE = 208;
    const sourceCode = $derived(sources.map((source) => source.charAt(0).toUpperCase()).join(''));
</script>

<stacklayout>
    {#if icon}
        <gridlayout class="mpTileGradient" borderRadius={COVER_SIZE * ARTWORK_RADIUS.cover} height={COVER_SIZE} horizontalAlignment="center" marginTop={$heroBarHeight + 8} width={COVER_SIZE}>
            <Icon class="mpTileGlyph" fill={true} horizontalAlignment="center" name={icon} size={88} verticalAlignment="middle" />
        </gridlayout>
    {:else}
        <PlaylistCollage {covers} horizontalAlignment="center" marginTop={$heroBarHeight + 8} size={COVER_SIZE} />
    {/if}
    <label class="mpDetailTitle" horizontalAlignment="center" marginTop={20} padding="0 24" text={title} textWrap={true} />
    {#if owner}
        <label class="mpDetailLink" horizontalAlignment="center" marginTop={4} text={owner} />
    {/if}
    <label class="mpDetailMeta" horizontalAlignment="center" marginTop={4} text={meta} />
    {#each notes as note, index (index)}
        <label class="mpDetailNote" horizontalAlignment="center" lineBreak="end" marginTop={index ? 2 : 6} maxLines={3} padding="0 24" text={note} textAlignment="center" textWrap={true} />
    {/each}
    {#if sources.length}
        <stacklayout horizontalAlignment="center" marginTop={10} orientation="horizontal">
            <SourceBadges code={sourceCode} size={18} />
            {#if sources.length > 1}
                <label class="mpDetailNote" marginLeft={8} text={`${sources.length} sources · mixed quality`} verticalAlignment="middle" />
            {/if}
        </stacklayout>
    {/if}
    <ActionRow {actions} {disabled} {lead} margin="20 20 8" {onPlay} {onShuffle} />
</stacklayout>
