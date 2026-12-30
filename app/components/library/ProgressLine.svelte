<script lang="ts">
    import { type Canvas, CanvasView } from '@nativescript-community/ui-canvas';
    import { tokenColors } from '~/helpers/tokens';
    import { isIOS } from '~/utils/platform';
    import { drawProgressWave } from './progressWave';

    interface Props {
        /** 0 to 1. */
        value: number;
        [key: string]: any;
    }
    const { value, ...rest }: Props = $props();

    let canvasView = $state.raw<CanvasView | undefined>();
    $effect(() => {
        void [value, $tokenColors];
        canvasView?.redraw();
    });
    const onDraw = (event: { canvas: Canvas }) => drawProgressWave(event.canvas, { fraction: value, primary: $tokenColors.primary, track: $tokenColors.seekTrack });
</script>

<!-- iOS: a flat 3 high line. Android: the wave of the seek bar, drawn on a canvas -->
{#if isIOS}
    <gridlayout class="mpProgressTrack" accessibilityHidden={true} {...rest}>
        <stacklayout class="mpProgressFill" horizontalAlignment="left" width={`${Math.round(value * 100)}%`} />
    </gridlayout>
{:else}
    <canvasview accessibilityHidden={true} height={10} ondraw={onDraw} onloaded={(event) => event.object instanceof CanvasView && (canvasView = event.object)} {...rest} />
{/if}
