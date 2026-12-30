<script lang="ts">
    import { type TouchGestureEventData, View } from '@nativescript/core';
    import type { SourceId } from '~/core/model/types';
    import { tokenColors } from '~/helpers/tokens';
    import Icon from '../common/Icon.svelte';
    import { type Segment, segmentClass } from '../common/segment';
    import SourceBadge from '../common/SourceBadge.svelte';
    import { tintSwitch } from '../common/switchColors';

    interface Props {
        source: SourceId;
        /** Position in the order, from 1. */
        position: number;
        status: string;
        enabled: boolean;
        segment: Segment;
        onToggle: (enabled: boolean) => void;
        /** The row itself was tapped: a signed out source starts its sign in. */
        onTap?: () => void;
        /** A finger went down on the drag handle. */
        onGrab?: () => void;
    }
    const { enabled, onGrab = undefined, onTap = undefined, onToggle, position, segment, source, status }: Props = $props();
    const NAME: Record<SourceId, string> = { tidal: 'Tidal', youtube: 'YouTube Music', local: 'Local files' };
    const grab = (event: TouchGestureEventData) => event.action === 'down' && onGrab?.();
    // the MaterialSwitch takes its colours from the activity theme, which does not follow the app theme: the tokens are applied by hand
    let switchView = $state.raw<View | undefined>();
    $effect(() => tintSwitch(switchView, enabled ? { track: $tokenColors.primary, thumb: $tokenColors.onPrimary, ring: $tokenColors.primary } : { track: $tokenColors.surface3, thumb: $tokenColors.ink3, ring: $tokenColors.ink3 }));
</script>

<gridlayout rows="auto" class={`mpRow ${segmentClass(segment)}`} accessibilityLabel={`${NAME[source]}, position ${position}, ${status}`} columns="auto,auto,auto,*,auto" ontap={onTap}>
    <Icon accessibilityLabel="Drag to reorder" class="mpTrackHandle" decorative={false} marginRight={10} name="ph-dots-six-vertical" ontouch={grab} size={22} verticalAlignment="middle" />
    <label class="mpSourcePosition" col={1} text={String(position)} verticalAlignment="middle" />
    <SourceBadge active={enabled} col={2} marginRight={12} size={28} {source} />
    <stacklayout col={3} marginRight={12} verticalAlignment="middle">
        <label class="mpRowTitle mpSourceName" lineBreak="end" maxLines={1} text={NAME[source]} />
        <label class="mpRowSubtitle" lineBreak="end" maxLines={1} text={status} />
    </stacklayout>
    <uiswitch class="mpSwitch" onloaded={(event) => event.object instanceof View && (switchView = event.object)} accessibilityLabel={`${NAME[source]} on`} checked={enabled} col={4} oncheckedChange={(event) => event.value !== enabled && onToggle(!!event.value)} verticalAlignment="middle" />
</gridlayout>
