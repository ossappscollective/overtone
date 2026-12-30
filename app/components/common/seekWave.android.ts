import { Canvas, Cap, Paint, Path, Style } from '@nativescript-community/ui-canvas';
import { Color } from '@nativescript/core';
import type { SeekWaveState } from './seekWave';

const STROKE = 4;
const AMPLITUDE = 3.4;
const WAVELENGTH = 20;
const HANDLE = { width: 4, height: 22, radius: 2 };
// free space between the handle and the lines on both sides of it
const GAP = 4;

const linePaint = new Paint();
linePaint.setAntiAlias(true);
linePaint.setStyle(Style.STROKE);
linePaint.setStrokeCap(Cap.ROUND);
const handlePaint = new Paint();
handlePaint.setAntiAlias(true);
handlePaint.setStyle(Style.FILL);

export function drawSeekWave(canvas: Canvas, { fraction, primary, track, wavy }: SeekWaveState) {
    // the canvas of ui-canvas is scaled by the screen density: its size and all the values here are dip
    const px = (dip: number) => dip;
    const [width, height] = [canvas.getWidth(), canvas.getHeight()];
    const middle = height / 2;
    const handleWidth = px(HANDLE.width);
    const handleX = fraction * (width - handleWidth) + handleWidth / 2;
    const cap = px(STROKE) / 2;

    linePaint.setStrokeWidth(px(STROKE));
    linePaint.setColor(new Color(primary));
    const playedEnd = handleX - handleWidth / 2 - px(GAP);
    if (playedEnd > cap) {
        const path = new Path();
        path.moveTo(cap, middle);
        if (wavy) {
            const [amplitude, wavelength] = [px(AMPLITUDE), px(WAVELENGTH)];
            for (let x = cap; x <= playedEnd; x += 1) {
                path.lineTo(x, middle + amplitude * Math.sin((2 * Math.PI * x) / wavelength));
            }
        } else {
            path.lineTo(playedEnd, middle);
        }
        canvas.drawPath(path, linePaint);
    }

    const remainingStart = handleX + handleWidth / 2 + px(GAP);
    if (remainingStart < width - cap) {
        linePaint.setColor(new Color(track));
        canvas.drawLine(remainingStart, middle, width - cap, middle, linePaint);
    }

    handlePaint.setColor(new Color(primary));
    const [halfHeight, radius] = [px(HANDLE.height) / 2, px(HANDLE.radius)];
    canvas.drawRoundRect(handleX - handleWidth / 2, middle - halfHeight, handleX + handleWidth / 2, middle + halfHeight, radius, radius, handlePaint);
}
