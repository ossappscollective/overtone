<script lang="ts">
    import type { SourceId } from '~/core/model/types';

    interface Props {
        source: SourceId;
        /** Filled: this is the source that plays. Outlined: a fallback. */
        active?: boolean;
        /** 15 in rows, 16 in headers, 18 on cards and in Now playing, 28 in settings and Play from. */
        size?: number;
        [key: string]: any;
    }
    const { active = false, size = 15, source, ...rest }: Props = $props();
    const LETTER: Record<SourceId, string> = { tidal: 'T', youtube: 'Y', local: 'L' };
    const NAME: Record<SourceId, string> = { tidal: 'Tidal', youtube: 'YouTube Music', local: 'Local files' };
    const COLOUR_CLASS: Record<SourceId, string> = { tidal: 'mpBadgeTidal', youtube: 'mpBadgeYouTube', local: 'mpBadgeLocal' };
</script>

<gridlayout class={active ? `mpSourceBadge mpSourceBadgeActive ${COLOUR_CLASS[source]}` : `mpSourceBadge ${COLOUR_CLASS[source]}`} accessibilityLabel={NAME[source]} accessible={true} borderRadius={size * 0.32} height={size} verticalAlignment="middle" width={size} {...rest}>
    <label class="mpSourceBadgeLetter" fontSize={size * 0.62} horizontalAlignment="center" text={LETTER[source]} verticalAlignment="middle" />
</gridlayout>
