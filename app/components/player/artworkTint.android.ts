import { Color, type View } from '@nativescript/core';

const SAMPLE_SIZE = 48;

export function dominantColor(view: View): string | undefined {
    const drawable = view.nativeViewProtected?.getDrawable?.();
    if (!drawable) {
        return undefined;
    }
    const bitmap = android.graphics.Bitmap.createBitmap(SAMPLE_SIZE, SAMPLE_SIZE, android.graphics.Bitmap.Config.ARGB_8888);
    // the drawable is the one on screen: its bounds are put back after the sample is drawn
    const saved = new android.graphics.Rect(drawable.getBounds());
    drawable.setBounds(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    drawable.draw(new android.graphics.Canvas(bitmap));
    drawable.setBounds(saved);
    const palette = androidx.palette.graphics.Palette.from(bitmap).generate();
    const argb = palette.getVibrantColor(palette.getMutedColor(palette.getDominantColor(0)));
    bitmap.recycle();
    return argb ? new Color(argb).hex.slice(0, 7) : undefined;
}
