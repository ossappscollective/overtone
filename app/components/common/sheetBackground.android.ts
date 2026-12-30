import { Color, type View } from '@nativescript/core';

export function tintSheetBackground(content: View | undefined, color: string) {
    let parent = content?.nativeViewProtected?.getParent();
    while (parent) {
        const background = typeof parent.getBackground === 'function' ? parent.getBackground() : undefined;
        if (background instanceof com.google.android.material.shape.MaterialShapeDrawable) {
            background.setFillColor(android.content.res.ColorStateList.valueOf(new Color(color).android));
            return;
        }
        parent = parent.getParent();
    }
}
