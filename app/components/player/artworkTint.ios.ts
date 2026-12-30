import type { View } from '@nativescript/core';
import { averageColor } from '~/core/ui/color';

const SAMPLE_SIZE = 16;

export function dominantColor(view: View): string | undefined {
    const image: UIImage | undefined = view.nativeViewProtected?.image;
    if (!image?.CGImage) {
        return undefined;
    }
    const bytes = new Uint8Array(SAMPLE_SIZE * SAMPLE_SIZE * 4);
    const space = CGColorSpaceCreateDeviceRGB();
    // premultiplied RGBA, drawn small: the mean of the pixels is the cover colour
    const context = CGBitmapContextCreate(bytes, SAMPLE_SIZE, SAMPLE_SIZE, 8, SAMPLE_SIZE * 4, space, CGImageAlphaInfo.kCGImageAlphaPremultipliedLast);
    if (!context) {
        return undefined;
    }
    CGContextDrawImage(context, CGRectMake(0, 0, SAMPLE_SIZE, SAMPLE_SIZE), image.CGImage);
    return averageColor(bytes);
}
