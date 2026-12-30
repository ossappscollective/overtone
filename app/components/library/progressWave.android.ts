import { Canvas, Cap, Paint, Path, Style } from '@nativescript-community/ui-canvas';
import { Color } from '@nativescript/core';
import type { ProgressWaveState } from './progressWave';

const STROKE = 3;
const AMPLITUDE = 2.2;
const WAVELENGTH = 20;

const linePaint = new Paint();
linePaint.setAntiAlias(true);
linePaint.setStyle(Style.STROKE);
linePaint.setStrokeCap(Cap.ROUND);

export function drawProgressWave(canvas: Canvas, { fraction, primary, track }: ProgressWaveState) {
    const [width, height] = [canvas.getWidth(), canvas.getHeight()];
    const middle = height / 2;
    const cap = STROKE / 2;
    const end = Math.max(cap, fraction * (width - cap));

    linePaint.setStrokeWidth(STROKE);
    if (end < width - cap) {
        linePaint.setColor(new Color(track));
        canvas.drawLine(end, middle, width - cap, middle, linePaint);
    }
    if (end > cap) {
        linePaint.setColor(new Color(primary));
        const path = new Path();
        path.moveTo(cap, middle);
        for (let x = cap; x <= end; x += 1) {
            path.lineTo(x, middle + AMPLITUDE * Math.sin((2 * Math.PI * x) / WAVELENGTH));
        }
        canvas.drawPath(path, linePaint);
    }
}
