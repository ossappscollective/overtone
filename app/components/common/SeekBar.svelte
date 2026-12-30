<script lang="ts">
    import { type Canvas, CanvasView } from '@nativescript-community/ui-canvas';
    import type { TouchGestureEventData, View } from '@nativescript/core';
    import { tokenColors } from '~/helpers/tokens';
    import { formatDuration } from '~/core/ui/quality';
    import { isIOS } from '~/utils/platform';
    import { drawSeekWave } from './seekWave';
    import { fillFraction, formatRemaining, seekPosition } from './seekMath';

    interface Props {
        /** Position and length in ms. */
        value: number;
        duration: number;
        /** Android draws a wave while playing and a flat line when paused (and in e-ink / reduced motion). iOS is always flat. */
        playing?: boolean;
        /** Called once, when the finger is lifted, with the position to seek to. */
        onSeek: (positionMs: number) => void;
        /** True while the finger is down: the parent stops updating `value` from the player. */
        onDragChange?: (dragging: boolean) => void;
        times?: boolean;
        [key: string]: any;
    }
    const { duration, onDragChange = undefined, onSeek, playing = false, times = true, value, ...rest }: Props = $props();

    let width = $state(0);
    let dragging = $state(false);
    // the position the finger left at, shown until the player reports a position close to it (else the bar jumps back for a poll)
    let dragPosition = $state(0);
    let settled = $state<number | undefined>();
    const shown = $derived(dragging ? dragPosition : (settled ?? value));
    const fraction = $derived(fillFraction(shown, duration));

    $effect(() => {
        if (!dragging && settled !== undefined && Math.abs(value - settled) < 1500) {
            settled = undefined;
        }
    });

    function onTouch(event: TouchGestureEventData) {
        const position = seekPosition(event.getX(), width, duration);
        if (event.action === 'down' || event.action === 'move') {
            if (!dragging) {
                dragging = true;
                onDragChange?.(true);
            }
            dragPosition = position;
        } else if (dragging) {
            dragging = false;
            onDragChange?.(false);
            if (event.action === 'up') {
                settled = position;
                onSeek(position);
            }
        }
    }
    // Android: the wave, the handle and the track are drawn on a canvas (seekWave.android.ts); it is drawn again when one of its inputs changes
    let canvasView = $state.raw<CanvasView | undefined>();
    $effect(() => {
        void [fraction, playing, dragging, width, $tokenColors];
        canvasView?.redraw();
    });
    const onDraw = (event: { canvas: Canvas }) => drawSeekWave(event.canvas, { fraction, primary: $tokenColors.primary, track: $tokenColors.seekTrack, wavy: playing && !dragging });
    const onLayout = (event: { object: View }) => (width = event.object.getActualSize().width);
</script>

<stacklayout {...rest}>
    <!-- 32 high: the finger needs more than the 4 to 6 of the drawn bar -->
    <gridlayout accessibilityLabel="Seek" accessible={true} height={32} onlayoutChanged={onLayout} ontouch={onTouch}>
        {#if isIOS}
            <gridlayout class="mpSeekTrack" verticalAlignment="middle">
                <stacklayout class="mpSeekFill" horizontalAlignment="left" width={`${fraction * 100}%`} />
            </gridlayout>
        {:else}
            <canvasview height={22} ondraw={onDraw} onloaded={(event) => event.object instanceof CanvasView && (canvasView = event.object)} verticalAlignment="middle" />
        {/if}
    </gridlayout>
    {#if times}
        <gridlayout columns="*,auto" marginTop={2}>
            <label class="mpSeekTime" text={formatDuration(shown)} />
            <label class="mpSeekTime" col={1} text={formatRemaining(shown, duration)} />
        </gridlayout>
    {/if}
</stacklayout>
