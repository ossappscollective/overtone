import { formatDuration } from '~/core/ui/quality';

/** Position in ms of a touch at `x` on a bar `width` wide. */
export function seekPosition(x: number, width: number, durationMs: number) {
    if (width <= 0 || durationMs <= 0) {
        return 0;
    }
    return Math.round(Math.min(1, Math.max(0, x / width)) * durationMs);
}

export function fillFraction(positionMs: number, durationMs: number) {
    return durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;
}

export function formatRemaining(positionMs: number, durationMs: number) {
    return `-${formatDuration(Math.max(0, durationMs - positionMs))}`;
}
