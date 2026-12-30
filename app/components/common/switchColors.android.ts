import { Color, type View } from '@nativescript/core';
import type { SwitchColors } from './switchColors';

export function tintSwitch(view: View | undefined, colors: SwitchColors) {
    const native = view?.nativeViewProtected;
    // the android typings have no materialswitch package
    if (typeof native?.setTrackDecorationTintList !== 'function') {
        return;
    }
    const tint = (color: string) => android.content.res.ColorStateList.valueOf(new Color(color).android);
    native.setTrackTintList(tint(colors.track));
    native.setThumbTintList(tint(colors.thumb));
    native.setTrackDecorationTintList(tint(colors.ring));
}
